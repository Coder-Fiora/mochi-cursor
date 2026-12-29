import AppKit
import CoreAudio
import Foundation

final class MockAudio: AudioSource {
    let lock = NSLock()
    var current: VolumeSample? = VolumeSample(device: 1, properties: [10])
    var reads = 0
    var activeListeners = 0
    var systemNotify: (() -> Void)?
    var deviceNotify: (() -> Void)?
    var immediateOnListen = true
    var registeredCount = 1
    var hadFailure = false

    func sample() -> VolumeSample? {
        lock.lock()
        defer { lock.unlock() }
        reads += 1
        return current
    }

    func listenWithStatus(device: UInt32?, queue: DispatchQueue, notify: @escaping () -> Void) -> AudioSubscription {
        lock.lock()
        activeListeners += 1
        let fireImmediate = immediateOnListen
        let reg = registeredCount
        let fail = hadFailure
        if device == nil { systemNotify = notify } else { deviceNotify = notify }
        lock.unlock()

        if fireImmediate { notify() }
        var removed = false
        let cancel: () -> Void = { [weak self] in
            guard let self = self else { return }
            self.lock.lock()
            if !removed {
                removed = true
                self.activeListeners -= 1
                if device == nil { self.systemNotify = nil } else { self.deviceNotify = nil }
            }
            self.lock.unlock()
        }
        return AudioSubscription(registeredCount: reg, hadFailure: fail, cancel: cancel)
    }

    func listen(device: UInt32?, queue: DispatchQueue, notify: @escaping () -> Void) -> () -> Void {
        listenWithStatus(device: device, queue: queue, notify: notify).cancel
    }

    func fireDevice() {
        lock.lock(); let fn = deviceNotify; lock.unlock()
        fn?()
    }
    func fireSystem() {
        lock.lock(); let fn = systemNotify; lock.unlock()
        fn?()
    }
}

func wait(_ seconds: Double) {
    RunLoop.main.run(until: Date().addingTimeInterval(seconds))
}

func assertTrue(_ cond: Bool, _ msg: String) {
    if !cond {
        fputs("FAIL: \(msg)\n", stderr)
        exit(1)
    }
}

@main struct VolumeObserverTestRunner {
static func main() {
// 1. Original baseline tests
do {
    let audio = MockAudio()
    let observer = VolumeObserver(source: audio)
    var events = 0
    observer.watch { events += 1 }
    wait(0.25)
    assertTrue(events == 0, "Immediate registration callback must not fire change")

    for _ in 0..<20_000 { audio.fireDevice() }
    wait(0.25)
    assertTrue(events == 0, "20,000 duplicate notifications must not fire change")

    audio.lock.lock(); audio.current = VolumeSample(device: 1, properties: [20]); audio.lock.unlock()
    audio.fireDevice()
    wait(0.25)
    assertTrue(events == 1, "Single real volume change must fire once, got \(events)")

    audio.lock.lock(); audio.current = VolumeSample(device: 2, properties: [90]); audio.lock.unlock()
    audio.fireSystem()
    wait(0.25)
    assertTrue(events == 1, "Device handoff must not fire change")

    audio.lock.lock(); audio.current = nil; audio.reads = 0; audio.lock.unlock()
    audio.fireSystem()
    wait(1.0)
    audio.lock.lock(); let emptyReads = audio.reads; audio.lock.unlock()
    assertTrue(emptyReads <= 5, "Bounded empty retries expected <= 5, got \(emptyReads)")

    observer.stop()
    wait(0.15)
    audio.lock.lock(); let rem = audio.activeListeners; audio.lock.unlock()
    assertTrue(rem == 0, "All listeners must be removed on stop, got \(rem)")
    print("PASS baseline: immediate callbacks, 20000 duplicates, volume, handoff, bounded retries, shutdown")
}

// 2. R2-P0-01: CoreAudioSubscriptionToken partial removal failure, retry, in-flight & late callbacks (ASan safe)
do {
    let q = DispatchQueue(label: "test.token.p0")
    let reg = CoreAudioTokenRegistry()
    let lock = NSLock()
    var removeAttempts: [UInt32: Int] = [:]
    var delivered = 0
    let entered = DispatchSemaphore(value: 0)
    let releaseCallback = DispatchSemaphore(value: 0)

    let token = CoreAudioSubscriptionToken(
        objectID: 42,
        queue: q,
        registry: reg,
        hasPropFn: { _, _ in true },
        addFn: { _, _, _, _ in noErr },
        removeFn: { _, addr, _, _ in
            let sel = addr.pointee.mSelector
            lock.lock()
            let count = (removeAttempts[sel] ?? 0) + 1
            removeAttempts[sel] = count
            lock.unlock()
            if sel == 1001 {
                // Transient failure on attempt 1, succeeds on attempt 2
                return count < 2 ? OSStatus(-50) : noErr
            }
            if sel == 1002 {
                // Permanent failure (stays failed after 3 retries)
                return OSStatus(-50)
            }
            return noErr
        },
        notify: {
            lock.lock(); delivered += 1; lock.unlock()
            entered.signal()
            _ = releaseCallback.wait(timeout: .now() + 1.0)
        }
    )

    assertTrue(token.add(selector: 1001, scope: kAudioObjectPropertyScopeOutput) == noErr, "add 1001")
    assertTrue(token.add(selector: 1002, scope: kAudioObjectPropertyScopeOutput) == noErr, "add 1002")
    assertTrue(token.add(selector: 1003, scope: kAudioObjectPropertyScopeOutput) == noErr, "add 1003")
    token.finishSetup()
    assertTrue(token.registeredCount == 3, "3 addresses registered")

    let tid = token.idForTesting
    // Trigger an in-flight callback concurrently with cancel()
    reg.dispatch(id: tid)
    assertTrue(entered.wait(timeout: .now() + 1.0) == .success, "in-flight callback started")

    let cancelDone = DispatchSemaphore(value: 0)
    DispatchQueue.global().async {
        token.cancel()
        token.cancel() // idempotent second cancel
        cancelDone.signal()
    }
    Thread.sleep(forTimeInterval: 0.05)
    releaseCallback.signal()
    assertTrue(cancelDone.wait(timeout: .now() + 2.0) == .success, "cancel drained in-flight callback")

    assertTrue(token.removeSuccesses == 2, "Expected 2 successful removals (1001 retried + 1003), got \(token.removeSuccesses)")
    assertTrue(token.removeFailures == 1 && token.failedAddresses.count == 1, "Expected 1 permanent removal failure (1002)")
    assertTrue(reg.activeTokenCount == 0 && reg.totalEntryCount == 0, "Registry must have 0 entries after cancel")

    // Simulate late HAL callbacks arriving after cancel (including via C proc with raw integer ID)
    let rawPtr = UnsafeMutableRawPointer(bitPattern: UInt(truncatingIfNeeded: tid))
    var dummyAddr = AudioObjectPropertyAddress(mSelector: 0, mScope: 0, mElement: 0)
    for _ in 0..<50 {
        reg.dispatch(id: tid)
        _ = coreAudioListenerProc(42, 0, &dummyAddr, rawPtr)
    }
    q.sync {}
    lock.lock(); let finalDelivered = delivered; lock.unlock()
    assertTrue(finalDelivered == 1, "Late callbacks after cancel must not deliver, got \(finalDelivered)")
    print("PASS R2-P0-01: partial removal failure retry, concurrent in-flight drain, late callback safe no-op")
}

// 3. P1-01 100 start/stop/switch cycles
do {
    let audio = MockAudio()
    let observer = VolumeObserver(source: audio)
    var events = 0
    for i in 0..<100 {
        audio.lock.lock()
        audio.current = VolumeSample(device: UInt32(10 + (i % 3)), properties: [UInt32(i)])
        audio.lock.unlock()
        observer.watch { events += 1 }
        if i % 10 == 0 { wait(0.01) }
        observer.stop()
    }
    wait(0.25)
    audio.lock.lock(); let rem = audio.activeListeners; audio.lock.unlock()
    assertTrue(rem == 0, "Expected 0 active listeners after 100 cycles, got \(rem)")
    assertTrue(events == 0, "Stale callbacks must not fire after stop, got \(events)")
    print("PASS P1-01: 100 start/stop/switch cycles baseline=0")
}

// 4. R2-P1-01: Alternating device IDs WITH immediate registration callbacks + async echoes
do {
    final class FlapEchoAudio: AudioSource {
        let lock = NSLock()
        var toggle = false
        var stableDevice: UInt32? = nil
        var stableVal: UInt32 = 50
        var binds = 0
        var removes = 0
        var deviceNotify: (() -> Void)?
        var systemNotify: (() -> Void)?

        func sample() -> VolumeSample? {
            lock.lock()
            defer { lock.unlock() }
            if let dev = stableDevice {
                return VolumeSample(device: dev, properties: [stableVal], slots: [stableVal, nil, nil, nil, nil])
            }
            toggle.toggle()
            let dev: UInt32 = toggle ? 11 : 12
            return VolumeSample(device: dev, properties: [50], slots: [50, nil, nil, nil, nil])
        }

        func listenWithStatus(device: UInt32?, queue: DispatchQueue, notify: @escaping () -> Void) -> AudioSubscription {
            lock.lock()
            if device == nil {
                systemNotify = notify
            } else {
                binds += 1
                deviceNotify = notify
            }
            lock.unlock()
            // Immediate registration callback AND async echo!
            if device != nil {
                notify()
                queue.asyncAfter(deadline: .now() + .milliseconds(10)) { notify() }
            }
            var removed = false
            return AudioSubscription(registeredCount: 1, hadFailure: false, cancel: { [weak self] in
                guard let self = self else { return }
                self.lock.lock()
                if !removed {
                    removed = true
                    if device != nil { self.removes += 1; self.deviceNotify = nil }
                }
                self.lock.unlock()
            })
        }

        func listen(device: UInt32?, queue: DispatchQueue, notify: @escaping () -> Void) -> () -> Void {
            listenWithStatus(device: device, queue: queue, notify: notify).cancel
        }
    }

    let flap = FlapEchoAudio()
    let observer = VolumeObserver(source: flap)
    var events = 0
    observer.watch { events += 1 }
    wait(3.0)
    flap.lock.lock(); let binds3s = flap.binds; flap.lock.unlock()
    assertTrue(binds3s <= 5, "Flapping with immediate+echo callbacks must cap <= 5 binds in 3s, got \(binds3s)")
    assertTrue(events == 0, "Flapping must not emit false meow, got \(events)")

    // Stabilize on device 33 -> must recover within 1s, no meow on switch, meow on 50->60
    flap.lock.lock()
    flap.stableDevice = 33
    let sysFn = flap.systemNotify
    flap.lock.unlock()
    sysFn?()
    wait(0.9)
    assertTrue(events == 0, "Stabilizing on device 33 must not meow")

    flap.lock.lock()
    flap.stableVal = 60
    let devFn = flap.deviceNotify
    flap.lock.unlock()
    devFn?()
    wait(0.25)
    assertTrue(events == 1, "Volume change after stabilization must fire once, got \(events)")
    observer.stop()
    wait(0.15)
    print("PASS R2-P1-01: alternating IDs + immediate/echo callbacks capped at \(binds3s) binds/3s, fast recovery PASS")
}

// 5. R2-P1-02: Partial slot 1->nil->2->3, sibling slot change, and autonomous recovery from 0-registered bind
do {
    final class PartialAudio: AudioSource {
        let lock = NSLock()
        var slots: [UInt32?] = [1, 10, nil, nil, nil]
        var failNextDeviceBinds = 2
        var deviceBinds = 0
        var deviceNotify: (() -> Void)?

        func sample() -> VolumeSample? {
            lock.lock()
            let cur = slots
            lock.unlock()
            return VolumeSample(device: 77, properties: cur.compactMap { $0 }, slots: cur)
        }

        func listenWithStatus(device: UInt32?, queue: DispatchQueue, notify: @escaping () -> Void) -> AudioSubscription {
            lock.lock()
            defer { lock.unlock() }
            if device == nil {
                return AudioSubscription(registeredCount: 1, hadFailure: false, cancel: {})
            }
            deviceBinds += 1
            if failNextDeviceBinds > 0 {
                failNextDeviceBinds -= 1
                return AudioSubscription(registeredCount: 0, hadFailure: true, cancel: {})
            }
            deviceNotify = notify
            return AudioSubscription(registeredCount: 2, hadFailure: false, cancel: { [weak self] in
                self?.lock.lock(); self?.deviceNotify = nil; self?.lock.unlock()
            })
        }

        func listen(device: UInt32?, queue: DispatchQueue, notify: @escaping () -> Void) -> () -> Void {
            listenWithStatus(device: device, queue: queue, notify: notify).cancel
        }
    }

    let partial = PartialAudio()
    let observer = VolumeObserver(source: partial)
    var events = 0
    observer.watch { events += 1 }
    // Wait for autonomous recovery from initial 2 failed device binds (NO external notification!)
    wait(1.2)
    partial.lock.lock()
    let binds = partial.deviceBinds
    let subscribed = partial.deviceNotify != nil
    partial.lock.unlock()
    assertTrue(subscribed && binds >= 3, "Autonomous recovery must succeed without external notification (binds=\(binds), subscribed=\(subscribed))")
    assertTrue(events == 0, "Autonomous recovery must not fire meow")

    // Slot 0 drops to nil (1 -> nil)
    partial.lock.lock(); partial.slots = [nil, 10, nil, nil, nil]; let fn1 = partial.deviceNotify; partial.lock.unlock()
    fn1?()
    wait(0.2)
    assertTrue(events == 0, "Slot 0 dropping to nil must not fire")

    // Slot 0 recovers with a NEW value 2 (nil -> 2): must rebuild baseline ONLY, NOT fire!
    partial.lock.lock(); partial.slots = [2, 10, nil, nil, nil]; let fn2 = partial.deviceNotify; partial.lock.unlock()
    fn2?()
    wait(0.2)
    assertTrue(events == 0, "Slot 0 recovering 1->nil->2 must NOT fire false meow, got \(events)")

    // Slot 0 changes 2 -> 3: must fire exactly once!
    partial.lock.lock(); partial.slots = [3, 10, nil, nil, nil]; let fn3 = partial.deviceNotify; partial.lock.unlock()
    fn3?()
    wait(0.2)
    assertTrue(events == 1, "Slot 0 changing 2->3 must fire once, got \(events)")

    // Slot 0 drops to nil while sibling Slot 1 changes 10 -> 11: sibling change MUST still fire!
    partial.lock.lock(); partial.slots = [nil, 11, nil, nil, nil]; let fn4 = partial.deviceNotify; partial.lock.unlock()
    fn4?()
    wait(0.2)
    assertTrue(events == 2, "Sibling slot change 10->11 must fire even when slot 0 drops to nil, got \(events)")

    observer.stop()
    wait(0.15)
    print("PASS R2-P1-02: autonomous failed-sub recovery, 1->nil->2=0, 2->3=1, sibling slot preserved")
}
}
}
