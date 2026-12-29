import Foundation

// Drive the same serial queue used by the real HAL callbacks, without changing sound settings.
private final class Driver: AudioSource {
    let started = DispatchSemaphore(value: 0)
    var queue: DispatchQueue!
    var device: UInt32? = 42
    var volume: UInt32 = 1
    var systemAdds = 0, deviceAdds = 0, removals = 0, reads = 0
    var system: (() -> Void)?
    var output: (() -> Void)?

    func sample() -> VolumeSample? {
        precondition(!Thread.isMainThread)
        reads += 1
        return device.map { VolumeSample(device: $0, properties: [volume]) }
    }

    func listen(device: UInt32?, queue: DispatchQueue, notify: @escaping () -> Void) -> () -> Void {
        precondition(!Thread.isMainThread)
        self.queue = queue
        if device == nil {
            systemAdds += 1
            system = notify
            started.signal()
        } else {
            deviceAdds += 1
            output = notify
        }
        notify() // the original observer would recursively re-register here
        return {
            self.removals += 1
            self.system?() // simulate notifications from removing a device listener
            notify()
        }
    }
}

@main struct Tests {
    static func main() {
        let d = Driver()
        let observer = VolumeObserver(source: d)
        var calls = 0
        func settle(_ seconds: Double = 0.18) {
            RunLoop.main.run(until: Date(timeIntervalSinceNow: seconds))
        }
        observer.watch { precondition(Thread.isMainThread); calls += 1 }
        precondition(d.started.wait(timeout: .now() + 2) == .success)
        settle()
        let q = d.queue!
        q.sync {
            precondition(d.reads == 2 && d.systemAdds == 1 && d.deviceAdds == 1)
            for _ in 0..<10000 { d.system?(); d.output?() }
        }
        settle()
        q.sync {
            precondition(d.reads == 3 && d.removals == 0)
            d.volume += 1
            for _ in 0..<1000 { d.output?() }
        }
        settle()
        precondition(calls == 1)
        q.sync { d.device = 73; d.system?() }
        settle()
        q.sync {
            precondition(d.systemAdds == 1 && d.deviceAdds == 2 && d.removals == 1)
            d.device = nil; d.system?()
        }
        settle(0.9)
        let reads = q.sync { d.reads }
        settle(0.3)
        q.sync {
            precondition(d.reads == reads)
            d.device = 85; d.system?()
        }
        settle()
        precondition(calls == 1)
        q.sync {
            precondition(d.systemAdds == 1 && d.deviceAdds == 3)
            d.volume += 1; d.output?()
        }
        settle()
        precondition(calls == 2)
        q.sync { d.volume += 1; d.output?() }
        observer.stop()
        observer.stop()
        let last = q.sync { () -> Int in
            precondition(d.removals == 4)
            d.system?(); d.output?()
            return d.reads
        }
        settle()
        precondition(q.sync { d.reads } == last && calls == 2)
        print("PASS immediate registration callbacks, 20000 duplicate events, volume, device handoff, bounded retry and shutdown")

        // P1-01 regression: 100 start/stop and device switch cycles return active listener count to 0.
        final class CycleDriver: AudioSource {
            var activeListeners = 0
            var staleCalls = 0
            var device: UInt32 = 100
            var volume: UInt32 = 1
            var lastDeviceNotify: (() -> Void)?
            func sample() -> VolumeSample? { VolumeSample(device: device, properties: [volume]) }
            func listen(device: UInt32?, queue: DispatchQueue, notify: @escaping () -> Void) -> () -> Void {
                activeListeners += 1
                var cancelled = false
                if device != nil { lastDeviceNotify = notify }
                return { [weak self] in
                    guard !cancelled else { return }
                    cancelled = true
                    self?.activeListeners -= 1
                }
            }
        }
        let cd = CycleDriver()
        let cycleObs = VolumeObserver(source: cd)
        for i in 0..<100 {
            cd.device = UInt32(100 + (i % 5))
            cycleObs.watch { cd.staleCalls += 1 }
            cycleObs.stop()
        }
        settle(0.12)
        precondition(cd.activeListeners == 0)
        cd.lastDeviceNotify?()
        settle(0.08)
        precondition(cd.staleCalls == 0)
        print("PASS P1-01 100 start/stop/switch cycles listener baseline=0 and stale callback ignored")

        // P1-02 regression: alternating device IDs without external notifications are capped (<= 5 binds).
        final class FlapDriver: AudioSource {
            let started = DispatchSemaphore(value: 0)
            var queue: DispatchQueue!
            var system: (() -> Void)?
            var output: (() -> Void)?
            var flapping = true
            var reads = 0, binds = 0, removes = 0
            var stableDevice: UInt32 = 55
            var volume: UInt32 = 10
            func sample() -> VolumeSample? {
                reads += 1
                if flapping {
                    return VolumeSample(device: UInt32(11 + (reads % 2)), properties: [1])
                }
                return VolumeSample(device: stableDevice, properties: [volume])
            }
            func listen(device: UInt32?, queue: DispatchQueue, notify: @escaping () -> Void) -> () -> Void {
                if device == nil { self.queue = queue; self.system = notify; started.signal() }
                else { binds += 1; output = notify }
                return { [weak self] in if device != nil { self?.removes += 1 } }
            }
        }
        let fd = FlapDriver()
        let flapObs = VolumeObserver(source: fd)
        var flapDeliveries = 0
        flapObs.watch { flapDeliveries += 1 }
        precondition(fd.started.wait(timeout: .now() + 2) == .success)
        settle(1.0)
        let bindsAfterFlap = fd.queue.sync { fd.binds }
        precondition(bindsAfterFlap <= 5 && flapDeliveries == 0)
        fd.queue.sync { fd.flapping = false; fd.system?() }
        settle(0.25)
        precondition(flapDeliveries == 0)
        fd.queue.sync { fd.volume = 11; fd.output?() }
        settle(0.20)
        precondition(flapDeliveries == 1)
        flapObs.stop()
        let bindsBeforeStop = fd.queue.sync { fd.binds }
        settle(0.15)
        precondition(fd.queue.sync { fd.binds } == bindsBeforeStop)
        print("PASS P1-02 alternating IDs capped at \(bindsAfterFlap) binds, stable recovery works")

        // P1-03 regression: empty-property initial read -> recovery (0 meow) -> auto-resubscribe -> 1->2 (1 meow),
        // plus transient single-channel read failure (no false meow) and permanent no-volume device (no busy loop).
        final class RecoveryDriver: AudioSource {
            let started = DispatchSemaphore(value: 0)
            var queue: DispatchQueue!
            var system: (() -> Void)?
            var output: (() -> Void)?
            var reads = 0, binds = 0
            var slots: [UInt32?] = [nil, nil, nil, nil, nil]
            var permanentEmpty = false
            func sample() -> VolumeSample? {
                reads += 1
                if permanentEmpty { return VolumeSample(device: 99, properties: [], slots: [nil, nil, nil, nil, nil]) }
                if reads == 1 { return VolumeSample(device: 12, properties: [], slots: [nil, nil, nil, nil, nil]) }
                return VolumeSample(device: 12, properties: slots.compactMap { $0 }, slots: slots)
            }
            func listen(device: UInt32?, queue: DispatchQueue, notify: @escaping () -> Void) -> () -> Void {
                if device == nil { self.queue = queue; self.system = notify; started.signal() }
                else { binds += 1; if reads > 1 { output = notify } }
                return {}
            }
        }
        let rd = RecoveryDriver()
        rd.slots = [1, 1, nil, 0, 1]
        let recObs = VolumeObserver(source: rd)
        var recCalls = 0
        recObs.watch { recCalls += 1 }
        precondition(rd.started.wait(timeout: .now() + 2) == .success)
        settle(0.25)
        rd.queue.sync {
            precondition(rd.binds == 2 && rd.output != nil && recCalls == 0)
            // Single-channel transient nil must not trigger false meow.
            rd.slots = [1, nil, nil, 0, 1]
            rd.output?()
        }
        settle(0.18)
        precondition(recCalls == 0)
        // Channel recovers to same value 1 -> still 0 meow.
        rd.queue.sync { rd.slots = [1, 1, nil, 0, 1]; rd.output?() }
        settle(0.18)
        precondition(recCalls == 0)
        // Real change 1 -> 2 -> exactly 1 meow.
        rd.queue.sync { rd.slots = [2, 1, nil, 0, 1]; rd.output?() }
        settle(0.18)
        precondition(recCalls == 1)
        // Permanent no-volume device -> bounded, no busy loop.
        rd.queue.sync { rd.permanentEmpty = true; rd.system?() }
        settle(0.35)
        let emptyReads = rd.queue.sync { rd.reads }
        settle(0.35)
        precondition(rd.queue.sync { rd.reads } == emptyReads)
        recObs.stop()
        print("PASS P1-03 property recovery=0 delivery, auto-resubscribe, transient channel nil, permanent empty device")
    }
}
