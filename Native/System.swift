import AppKit
import CoreAudio
import AudioToolbox
import Carbon.HIToolbox

// Only the overlay process is opted into background cursor control.
// Every successful hide is paired with one show. Missing support or failure leaves the arrow intact.
final class CursorControl {
    private let hideDisplay: () -> CGError
    private let showDisplay: () -> CGError
    private(set) var hideDepth = 0
    private(set) var supported = false
    private(set) var degraded = false
    var hidden: Bool { hideDepth > 0 }

    init() {
        self.hideDisplay = { CGDisplayHideCursor(CGMainDisplayID()) }
        self.showDisplay = { CGDisplayShowCursor(CGMainDisplayID()) }
        typealias Get = @convention(c) () -> Int32
        typealias SetProp = @convention(c) (Int32, Int32, CFString, CFTypeRef) -> Int32
        let handle = dlopen(nil, RTLD_LAZY)
        if let a = dlsym(handle, "CGSMainConnectionID") ?? dlsym(handle, "_CGSDefaultConnection"),
           let b = dlsym(handle, "CGSSetConnectionProperty") {
            let id = unsafeBitCast(a, to: Get.self)()
            supported = unsafeBitCast(b, to: SetProp.self)(id, id, "SetsCursorInBackground" as CFString, kCFBooleanTrue) == 0
        }
    }

    init(supported: Bool, hideDisplay: @escaping () -> CGError, showDisplay: @escaping () -> CGError) {
        self.supported = supported
        self.hideDisplay = hideDisplay
        self.showDisplay = showDisplay
    }

    @discardableResult
    func hide() -> Bool {
        guard supported && !degraded else { return false }
        if hideDepth > 0 { return true }
        if hideDisplay() == .success {
            hideDepth = 1
            return true
        }
        degraded = true
        return false
    }

    @discardableResult
    func show() -> Bool {
        guard hideDepth > 0 else { return true }
        for _ in 0..<3 {
            if showDisplay() == .success {
                hideDepth = max(0, hideDepth - 1)
                if hideDepth == 0 { return true }
            }
        }
        degraded = true
        return false
    }

    func resetDegraded() {
        if hideDepth == 0 { degraded = false }
    }

    deinit { _ = show() }
}

struct VolumeSample: Equatable {
    let device: UInt32
    let properties: [UInt32]
    let slots: [UInt32?]

    init(device: UInt32, properties: [UInt32], slots: [UInt32?]? = nil) {
        self.device = device
        self.properties = properties
        self.slots = slots ?? properties.map { Optional($0) }
    }

    var hasReadableValues: Bool {
        slots.contains { $0 != nil } || !properties.isEmpty
    }

    func hasConfirmedChange(from previous: VolumeSample) -> Bool {
        guard device == previous.device else { return false }
        let count = min(slots.count, previous.slots.count)
        for i in 0..<count {
            if let oldVal = previous.slots[i], let newVal = slots[i], oldVal != newVal {
                return true
            }
        }
        return false
    }
}

struct AudioSubscription {
    let registeredCount: Int
    let hadFailure: Bool
    let cancel: () -> Void
}

protocol AudioSource {
    func sample() -> VolumeSample?
    // nil selects the system default-output property. Return a cancellation closure.
    func listen(device: UInt32?, queue: DispatchQueue, notify: @escaping () -> Void) -> () -> Void
    func listenWithStatus(device: UInt32?, queue: DispatchQueue, notify: @escaping () -> Void) -> AudioSubscription
}

extension AudioSource {
    func listenWithStatus(device: UInt32?, queue: DispatchQueue, notify: @escaping () -> Void) -> AudioSubscription {
        let cancel = listen(device: device, queue: queue, notify: notify)
        return AudioSubscription(registeredCount: -1, hadFailure: false, cancel: cancel)
    }
}

// Stable C function pointer so CoreAudio add/remove match exact (proc, clientData) identity
// without Swift block re-bridging leaks.
private let coreAudioListenerProc: AudioObjectPropertyListenerProc = { _, _, _, clientData in
    guard let rawPtr = clientData else { return noErr }
    let token = Unmanaged<CoreAudioSubscriptionToken>.fromOpaque(rawPtr).takeUnretainedValue()
    token.enqueueNotification()
    return noErr
}

private final class CoreAudioSubscriptionToken {
    private let lock = NSLock()
    private let objectID: AudioObjectID
    private let queue: DispatchQueue
    private var addresses: [AudioObjectPropertyAddress] = []
    private var clientData: UnsafeMutableRawPointer?
    private var notify: (() -> Void)?
    private var cancelled = false
    private(set) var addFailures = 0
    private(set) var removeFailures = 0

    init(objectID: AudioObjectID, queue: DispatchQueue, notify: @escaping () -> Void) {
        self.objectID = objectID
        self.queue = queue
        self.notify = notify
    }

    var registeredCount: Int {
        lock.lock()
        defer { lock.unlock() }
        return addresses.count
    }

    func enqueueNotification() {
        lock.lock()
        let active = !cancelled && notify != nil
        lock.unlock()
        guard active else { return }
        queue.async { [weak self] in
            guard let self = self else { return }
            let callback: (() -> Void)?
            self.lock.lock()
            callback = self.cancelled ? nil : self.notify
            self.lock.unlock()
            callback?()
        }
    }

    @discardableResult
    func add(selector: UInt32, scope: AudioObjectPropertyScope, element: UInt32 = 0) -> OSStatus {
        var address = AudioObjectPropertyAddress(mSelector: selector, mScope: scope, mElement: element)
        guard AudioObjectHasProperty(objectID, &address) else { return OSStatus(kAudioHardwareUnknownPropertyError) }
        lock.lock()
        if cancelled {
            lock.unlock()
            return OSStatus(kAudioHardwareIllegalOperationError)
        }
        if clientData == nil {
            clientData = Unmanaged.passRetained(self).toOpaque()
        }
        let rawPtr = clientData
        lock.unlock()
        let status = AudioObjectAddPropertyListener(objectID, &address, coreAudioListenerProc, rawPtr)
        lock.lock()
        if status == noErr {
            addresses.append(address)
        } else {
            addFailures += 1
        }
        lock.unlock()
        return status
    }

    func finishSetup() {
        lock.lock()
        let shouldRelease = addresses.isEmpty && clientData != nil
        let ptr = shouldRelease ? clientData : nil
        if shouldRelease { clientData = nil }
        lock.unlock()
        if let ptr = ptr {
            Unmanaged<CoreAudioSubscriptionToken>.fromOpaque(ptr).release()
        }
    }

    func cancel() {
        lock.lock()
        if cancelled {
            lock.unlock()
            return
        }
        cancelled = true
        let toRemove = addresses
        let ptr = clientData
        addresses.removeAll()
        clientData = nil
        notify = nil
        lock.unlock()
        guard let ptr = ptr else { return }
        var failures = 0
        for var address in toRemove {
            let status = AudioObjectRemovePropertyListener(objectID, &address, coreAudioListenerProc, ptr)
            if status != noErr { failures += 1 }
        }
        if failures > 0 {
            lock.lock()
            removeFailures += failures
            lock.unlock()
        }
        Unmanaged<CoreAudioSubscriptionToken>.fromOpaque(ptr).release()
    }

    deinit { cancel() }
}

struct CoreAudioSource: AudioSource {
    // Read only. Read the virtual main, individual channel volumes and mute,
    // since output devices do not all implement the same controls.
    func read(_ source: UInt32, _ selector: UInt32, _ channel: UInt32 = 0, global: Bool = false) -> UInt32? {
        var address = AudioObjectPropertyAddress(mSelector: selector,
                mScope: global ? kAudioObjectPropertyScopeGlobal : kAudioObjectPropertyScopeOutput,
                mElement: channel)
        var word: UInt32 = 0, bytes: UInt32 = 4
        guard AudioObjectHasProperty(source, &address),
              AudioObjectGetPropertyData(source, &address, 0, nil, &bytes, &word) == noErr else { return nil }
        return word
    }
    func sample() -> VolumeSample? {
        guard let device = read(AudioObjectID(kAudioObjectSystemObject), kAudioHardwarePropertyDefaultOutputDevice, global: true),
              device != 0 else { return nil }
        let slots: [UInt32?] = [
            read(device, kAudioDevicePropertyVolumeScalar, 0),
            read(device, kAudioDevicePropertyVolumeScalar, 1),
            read(device, kAudioDevicePropertyVolumeScalar, 2),
            read(device, kAudioDevicePropertyMute, 0),
            read(device, kAudioHardwareServiceDeviceProperty_VirtualMainVolume, 0)
        ]
        return VolumeSample(device: device, properties: slots.compactMap { $0 }, slots: slots)
    }
    func listenWithStatus(device: UInt32?, queue: DispatchQueue, notify: @escaping () -> Void) -> AudioSubscription {
        let id = device ?? AudioObjectID(kAudioObjectSystemObject)
        let scope = device == nil ? kAudioObjectPropertyScopeGlobal : kAudioObjectPropertyScopeOutput
        let token = CoreAudioSubscriptionToken(objectID: id, queue: queue, notify: notify)
        if device == nil {
            token.add(selector: kAudioHardwarePropertyDefaultOutputDevice, scope: scope)
        } else {
            for channel: UInt32 in [0, 1, 2] {
                token.add(selector: kAudioDevicePropertyVolumeScalar, scope: scope, element: channel)
            }
            token.add(selector: kAudioDevicePropertyMute, scope: scope)
            token.add(selector: kAudioHardwareServiceDeviceProperty_VirtualMainVolume, scope: scope)
        }
        token.finishSetup()
        return AudioSubscription(
            registeredCount: token.registeredCount,
            hadFailure: token.addFailures > 0,
            cancel: { token.cancel() }
        )
    }
    func listen(device: UInt32?, queue: DispatchQueue, notify: @escaping () -> Void) -> () -> Void {
        listenWithStatus(device: device, queue: queue, notify: notify).cancel
    }
}

// Only the main queue owns the current session. Never wait for a driver on shutdown.
final class VolumeObserver {
    private let source: AudioSource
    private let queue = DispatchQueue(label: "local.mochi.volume", qos: .utility)
    private var current: Session?

    init(source: AudioSource = CoreAudioSource()) { self.source = source }
    func sample() -> VolumeSample? { source.sample() }

    func watch(_ handler: @escaping () -> Void) {
        stop()
        let session = Session(source: source, queue: queue)
        current = session
        queue.async { [weak self] in
            session.start { [weak self, weak session] in
                DispatchQueue.main.async { [weak self, weak session] in
                    guard let session = session, self?.current === session else { return }
                    handler()
                }
            }
        }
    }

    func healthCheck() {
        guard let session = current else { return }
        queue.async { session.healthCheck() }
    }

    func stop() {
        guard let session = current else { return }
        current = nil
        queue.async { session.stop() }
    }
    deinit { stop() }

    // All state below is confined to the audio queue. Drivers may notify immediately
    // during registration. A notification only requests a later sample, never a rebind.
    private final class Session {
        let source: AudioSource
        let queue: DispatchQueue
        var previous: VolumeSample?
        var removeSystem: (() -> Void)?
        var removeDevice: (() -> Void)?
        var systemSubHealthy = false
        var deviceSubHealthy = false
        var boundHadEmptyProps = false
        var change: (() -> Void)?
        var pending = false
        var pendingExternal = false
        var emptyRetries = 0
        var internalHandoffs = 0
        var flapCount = 0
        var lastBindTime = 0.0
        var recoveryAttempts = 0

        init(source: AudioSource, queue: DispatchQueue) {
            self.source = source
            self.queue = queue
        }

        func start(_ handler: @escaping () -> Void) {
            change = handler
            bindSystem()
            refresh(external: true)
        }

        private func bindSystem() {
            removeSystem?()
            let sub = source.listenWithStatus(device: nil, queue: queue) { [weak self] in
                self?.schedule(delay: 50, external: true)
            }
            removeSystem = sub.cancel
            systemSubHealthy = (sub.registeredCount != 0 && !sub.hadFailure)
        }

        func healthCheck() {
            guard change != nil else { return }
            if !systemSubHealthy { bindSystem() }
            recoveryAttempts = 0
            internalHandoffs = 0
            schedule(delay: 50, external: true)
        }

        func schedule(delay: Int = 50, external: Bool = false) {
            guard change != nil else { return }
            if external { pendingExternal = true }
            guard !pending else { return }
            pending = true
            queue.asyncAfter(deadline: .now() + .milliseconds(delay)) { [weak self] in
                guard let self = self, self.change != nil else { return }
                let wasExternal = self.pendingExternal
                self.pending = false
                self.pendingExternal = false
                self.refresh(external: wasExternal)
            }
        }

        private func bindDevice(_ device: UInt32, hasProps: Bool) {
            removeDevice?()
            let sub = source.listenWithStatus(device: device, queue: queue) { [weak self] in
                self?.schedule(delay: 50, external: true)
            }
            removeDevice = sub.cancel
            deviceSubHealthy = (sub.registeredCount != 0 && !sub.hadFailure)
            boundHadEmptyProps = !hasProps
            lastBindTime = ProcessInfo.processInfo.systemUptime
        }

        func refresh(external: Bool) {
            guard let next = source.sample() else {
                // Device handoff can briefly return no default output. Keep the
                // existing subscription until the new ID is known; bound retries.
                if emptyRetries < 3 {
                    emptyRetries += 1
                    schedule(delay: 200, external: false)
                }
                return
            }
            emptyRetries = 0
            let old = previous
            let now = ProcessInfo.processInfo.systemUptime

            if old?.device != next.device {
                previous = next
                recoveryAttempts = 0
                if !external {
                    // Device ID changed during an internal post-bind verification read (flapping).
                    // Cap self-triggered rebinds so alternating IDs cannot loop at 20 Hz.
                    if internalHandoffs >= 3 {
                        return
                    }
                    internalHandoffs += 1
                } else {
                    internalHandoffs = 0
                }
                if now - lastBindTime < 1.0 {
                    flapCount = min(flapCount + 1, 6)
                } else {
                    flapCount = 0
                }
                bindDevice(next.device, hasProps: next.hasReadableValues)
                // Cover the gap between reading and subscribing, with backoff when flapping internally.
                let followDelay = external ? 50 : min(2000, 100 << min(flapCount, 4))
                if internalHandoffs < 3 {
                    schedule(delay: followDelay, external: false)
                }
                return
            }

            // Same device ID.
            internalHandoffs = 0
            if now - lastBindTime >= 1.5 { flapCount = 0 }

            let recoveredProps = boundHadEmptyProps && next.hasReadableValues
            let needsResubscribe = recoveredProps || (!deviceSubHealthy && external && recoveryAttempts < 3)
            if needsResubscribe {
                recoveryAttempts += 1
                bindDevice(next.device, hasProps: next.hasReadableValues)
                previous = next
                return
            }

            if let prev = old {
                // Preserve any previously known slot values if a channel temporarily fails to read,
                // and only fire change when a slot with a prior known value actually changes.
                let changed = next.hasConfirmedChange(from: prev)
                if prev.slots.count == next.slots.count {
                    var mergedSlots = next.slots
                    for i in 0..<mergedSlots.count where mergedSlots[i] == nil {
                        mergedSlots[i] = prev.slots[i]
                    }
                    previous = VolumeSample(device: next.device, properties: next.properties, slots: mergedSlots)
                } else {
                    previous = next
                }
                if changed {
                    change?()
                }
            } else {
                previous = next
            }
        }

        func stop() {
            change = nil
            pending = false
            pendingExternal = false
            removeSystem?()
            removeDevice?()
            removeSystem = nil
            removeDevice = nil
        }
    }
}

// Only compare front app bounds. No screenshots, titles or window contents are read.
final class FullscreenGuard {
    var next=0.0, blocked=false, lastPID:pid_t=0
    var lastID: CGDirectDisplayID=0
    static func covers(_ window:CGRect,_ display:CGRect) -> Bool {
        abs(window.minX-display.minX)<2 && abs(window.minY-display.minY)<2 &&
        abs(window.width-display.width)<3 && abs(window.height-display.height)<3
    }
    func update(_ screen:NSScreen, now:Double)->Bool{
        guard let id=(screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value else{return false}
        if now<next && id==lastID {return blocked}
        next=now+2.2;lastID=id;blocked=false
        guard let app=NSWorkspace.shared.frontmostApplication,app.processIdentifier != getpid(),app.bundleIdentifier != "com.apple.finder" else{return false}
        let display=CGDisplayBounds(id)
        guard let rows=CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements], kCGNullWindowID) as? [[String:Any]] else{return false}
        for row in rows {
            guard (row[kCGWindowOwnerPID as String] as? Int32)==app.processIdentifier,
                  (row[kCGWindowLayer as String] as? Int)==0,
                  let info=row[kCGWindowBounds as String] as? NSDictionary,
                  let frame=CGRect(dictionaryRepresentation:info) else{continue}
            if Self.covers(frame,display){blocked=true;break}
        }
        return blocked
    }
}

extension Notification.Name {
    static let mochiToggle = Notification.Name("MochiToggle")
}
final class Hotkey {
    var ref: EventHotKeyRef?
    var handler: EventHandlerRef?
    init(){
        var kind = EventTypeSpec(eventClass: OSType(kEventClassKeyboard),eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _,event,_ in
            var id = EventHotKeyID()
            guard GetEventParameter(event,EventParamName(kEventParamDirectObject),EventParamType(typeEventHotKeyID),nil,MemoryLayout<EventHotKeyID>.size,nil,&id) == noErr,
                  id.signature == 0x4d4f4348 else {return OSStatus(eventNotHandledErr)}
            NotificationCenter.default.post(name:.mochiToggle,object:nil)
            return noErr
        },1,&kind,nil,&handler)
        let id=EventHotKeyID(signature:0x4d4f4348,id:1)
        RegisterEventHotKey(UInt32(kVK_ANSI_M),UInt32(controlKey | optionKey | shiftKey),id,GetApplicationEventTarget(),0,&ref)
    }
    deinit {if let r=ref {UnregisterEventHotKey(r)};if let h=handler{RemoveEventHandler(h)}}
}
