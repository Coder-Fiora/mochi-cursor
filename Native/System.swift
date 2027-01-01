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
        return AudioSubscription(registeredCount: 1, hadFailure: false, cancel: cancel)
    }
}

// Thread-safe registry mapping never-reused UInt64 token IDs to active callbacks.
// CoreAudio receives only the integer token ID encoded in clientData (no raw heap pointer
// dereference), so late or in-flight HAL callbacks after removal failure are always safe no-ops.
final class CoreAudioTokenRegistry {
    static let shared = CoreAudioTokenRegistry()
    private static let queueKey = DispatchSpecificKey<ObjectIdentifier>()

    private struct Entry {
        let queue: DispatchQueue
        let queueID: ObjectIdentifier
        var notify: (() -> Void)?
        var active: Bool
        var pendingCoalesced: Bool
        var inFlight: Int
    }

    private let cond = NSCondition()
    private var nextID: UInt64 = 1
    private var entries: [UInt64: Entry] = [:]

    var activeTokenCount: Int {
        cond.lock()
        defer { cond.unlock() }
        return entries.values.filter { $0.active }.count
    }

    var totalEntryCount: Int {
        cond.lock()
        defer { cond.unlock() }
        return entries.count
    }

    func register(queue: DispatchQueue, notify: @escaping () -> Void) -> UInt64 {
        let qid = ObjectIdentifier(queue)
        if queue.getSpecific(key: Self.queueKey) == nil {
            queue.setSpecific(key: Self.queueKey, value: qid)
        }
        cond.lock()
        let id = nextID
        nextID &+= 1
        if nextID == 0 { nextID = 1 }
        entries[id] = Entry(queue: queue, queueID: qid, notify: notify, active: true, pendingCoalesced: false, inFlight: 0)
        cond.unlock()
        return id
    }

    func dispatch(id: UInt64) {
        cond.lock()
        guard var entry = entries[id], entry.active, !entry.pendingCoalesced else {
            cond.unlock()
            return
        }
        entry.pendingCoalesced = true
        entry.inFlight += 1
        let queue = entry.queue
        entries[id] = entry
        cond.unlock()

        queue.async { [weak self] in
            guard let self = self else { return }
            self.cond.lock()
            let callback: (() -> Void)?
            if var current = self.entries[id], current.active {
                current.pendingCoalesced = false
                callback = current.notify
                self.entries[id] = current
            } else {
                callback = nil
            }
            self.cond.unlock()

            callback?()

            self.cond.lock()
            if var current = self.entries[id] {
                current.inFlight = max(0, current.inFlight - 1)
                self.entries[id] = current
                if current.inFlight == 0 {
                    self.cond.broadcast()
                }
            }
            self.cond.unlock()
        }
    }

    func deactivate(id: UInt64) {
        cond.lock()
        if var entry = entries[id] {
            entry.active = false
            entry.notify = nil
            entries[id] = entry
        }
        cond.unlock()
    }

    func removeAndDrain(id: UInt64) {
        let currentQID = DispatchQueue.getSpecific(key: Self.queueKey)
        cond.lock()
        if var entry = entries[id] {
            entry.active = false
            entry.notify = nil
            entries[id] = entry
            let onSameQueue = (currentQID != nil && currentQID == entry.queueID)
            if !onSameQueue {
                let deadline = Date().addingTimeInterval(0.5)
                while let cur = entries[id], cur.inFlight > 0 {
                    if !cond.wait(until: deadline) { break }
                }
            }
            entries.removeValue(forKey: id)
        }
        cond.unlock()
    }
}

// Stable C function pointer so CoreAudio add/remove match exact (proc, clientData) identity
// without Swift block re-bridging leaks or raw pointer use-after-free.
let coreAudioListenerProc: AudioObjectPropertyListenerProc = { _, _, _, clientData in
    guard let rawPtr = clientData else { return noErr }
    let tokenID = UInt64(UInt(bitPattern: rawPtr))
    CoreAudioTokenRegistry.shared.dispatch(id: tokenID)
    return noErr
}

final class CoreAudioSubscriptionToken {
    typealias HasPropFn = (AudioObjectID, UnsafePointer<AudioObjectPropertyAddress>) -> Bool
    typealias AddFn = (AudioObjectID, UnsafePointer<AudioObjectPropertyAddress>, AudioObjectPropertyListenerProc, UnsafeMutableRawPointer?) -> OSStatus
    typealias RemoveFn = (AudioObjectID, UnsafePointer<AudioObjectPropertyAddress>, AudioObjectPropertyListenerProc, UnsafeMutableRawPointer?) -> OSStatus

    private let lock = NSLock()
    private let objectID: AudioObjectID
    private let registry: CoreAudioTokenRegistry
    private let hasPropFn: HasPropFn
    private let addFn: AddFn
    private let removeFn: RemoveFn
    private var addresses: [AudioObjectPropertyAddress] = []
    private var tokenID: UInt64
    private var cancelled = false
    private(set) var addFailures = 0
    private(set) var removeFailures = 0
    private(set) var removeSuccesses = 0
    private(set) var failedAddresses: [AudioObjectPropertyAddress] = []

    init(
        objectID: AudioObjectID,
        queue: DispatchQueue,
        registry: CoreAudioTokenRegistry = .shared,
        hasPropFn: @escaping HasPropFn = { AudioObjectHasProperty($0, $1) },
        addFn: @escaping AddFn = { AudioObjectAddPropertyListener($0, $1, $2, $3) },
        removeFn: @escaping RemoveFn = { AudioObjectRemovePropertyListener($0, $1, $2, $3) },
        notify: @escaping () -> Void
    ) {
        self.objectID = objectID
        self.registry = registry
        self.hasPropFn = hasPropFn
        self.addFn = addFn
        self.removeFn = removeFn
        self.tokenID = registry.register(queue: queue, notify: notify)
    }

    var idForTesting: UInt64 { tokenID }

    var registeredCount: Int {
        lock.lock()
        defer { lock.unlock() }
        return addresses.count
    }

    private func clientDataPointer(for id: UInt64) -> UnsafeMutableRawPointer? {
        UnsafeMutableRawPointer(bitPattern: UInt(truncatingIfNeeded: id))
    }

    @discardableResult
    func add(selector: UInt32, scope: AudioObjectPropertyScope, element: UInt32 = 0) -> OSStatus {
        var address = AudioObjectPropertyAddress(mSelector: selector, mScope: scope, mElement: element)
        guard hasPropFn(objectID, &address) else { return OSStatus(kAudioHardwareUnknownPropertyError) }
        lock.lock()
        if cancelled {
            lock.unlock()
            return OSStatus(kAudioHardwareIllegalOperationError)
        }
        let rawPtr = clientDataPointer(for: tokenID)
        lock.unlock()

        let status = addFn(objectID, &address, coreAudioListenerProc, rawPtr)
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
        let empty = addresses.isEmpty
        let id = tokenID
        if empty { cancelled = true }
        lock.unlock()
        if empty {
            registry.removeAndDrain(id: id)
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
        let id = tokenID
        addresses.removeAll()
        lock.unlock()

        // Step 1: immediately stop business delivery and release captured closures.
        registry.deactivate(id: id)

        // Step 2: remove every registered address with bounded retries for transient errors.
        let rawPtr = clientDataPointer(for: id)
        var stillFailed: [AudioObjectPropertyAddress] = []
        var okCount = 0
        for var address in toRemove {
            var status: OSStatus = noErr
            for attempt in 0..<3 {
                status = removeFn(objectID, &address, coreAudioListenerProc, rawPtr)
                if status == noErr ||
                    status == OSStatus(kAudioHardwareBadObjectError) ||
                    status == OSStatus(kAudioHardwareUnknownPropertyError) {
                    okCount += 1
                    break
                }
                if attempt < 2 {
                    Thread.sleep(forTimeInterval: 0.005)
                }
            }
            if status != noErr &&
                status != OSStatus(kAudioHardwareBadObjectError) &&
                status != OSStatus(kAudioHardwareUnknownPropertyError) {
                stillFailed.append(address)
            }
        }
        lock.lock()
        removeSuccesses += okCount
        removeFailures += stillFailed.count
        failedAddresses = stillFailed
        lock.unlock()

        // Step 3: drain any in-flight callback and remove entry from registry.
        // Late HAL callbacks referencing this integer ID will safely no-op.
        registry.removeAndDrain(id: id)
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
        var boundDeviceID: UInt32?
        var candidateDeviceID: UInt32?
        var candidateStreak = 0
        var removeSystem: (() -> Void)?
        var removeDevice: (() -> Void)?
        var systemSubHealthy = false
        var deviceSubHealthy = false
        var boundHadEmptyProps = false
        var change: (() -> Void)?
        var pending = false
        var emptyRetries = 0
        var bindTimestamps: [Double] = []
        var recoveryAttempts = 0
        var systemRecoveryAttempts = 0
        var isBinding = false

        init(source: AudioSource, queue: DispatchQueue) {
            self.source = source
            self.queue = queue
        }

        func start(_ handler: @escaping () -> Void) {
            change = handler
            bindSystem()
            refresh()
        }

        private func bindSystem() {
            removeSystem?()
            let sub = source.listenWithStatus(device: nil, queue: queue) { [weak self] in
                self?.schedule(delay: 50)
            }
            removeSystem = sub.cancel
            systemSubHealthy = (sub.registeredCount > 0 && !sub.hadFailure)
            if !systemSubHealthy && systemRecoveryAttempts < 3 {
                systemRecoveryAttempts += 1
                schedule(delay: 250 << (systemRecoveryAttempts - 1))
            } else if systemSubHealthy {
                systemRecoveryAttempts = 0
            }
        }

        func healthCheck() {
            guard change != nil else { return }
            systemRecoveryAttempts = 0
            recoveryAttempts = 0
            if !systemSubHealthy { bindSystem() }
            schedule(delay: 50)
        }

        func schedule(delay: Int = 50) {
            guard change != nil else { return }
            guard !pending else { return }
            pending = true
            queue.asyncAfter(deadline: .now() + .milliseconds(delay)) { [weak self] in
                guard let self = self, self.change != nil else { return }
                self.pending = false
                self.refresh()
            }
        }

        private func pruneBindWindow(_ now: Double) {
            bindTimestamps.removeAll { now - $0 >= 3.0 }
        }

        private func bindDevice(_ device: UInt32, hasProps: Bool, now: Double) {
            isBinding = true
            removeDevice?()
            let sub = source.listenWithStatus(device: device, queue: queue) { [weak self] in
                // Ignore synchronous registration-echo callbacks; coalesce async ones.
                guard let self = self, !self.isBinding else { return }
                self.schedule(delay: 50)
            }
            isBinding = false
            removeDevice = sub.cancel
            boundDeviceID = device
            bindTimestamps.append(now)
            deviceSubHealthy = (sub.registeredCount > 0 && !sub.hadFailure)
            boundHadEmptyProps = !hasProps
        }

        func refresh() {
            let now = ProcessInfo.processInfo.systemUptime
            if !systemSubHealthy && systemRecoveryAttempts < 3 {
                bindSystem()
            }
            guard let next = source.sample() else {
                // Device handoff can briefly return no default output. Keep the
                // existing subscription until the new ID is known; bound retries.
                if emptyRetries < 3 {
                    emptyRetries += 1
                    schedule(delay: 200)
                }
                return
            }
            emptyRetries = 0
            pruneBindWindow(now)

            if boundDeviceID != next.device {
                // Unified time-window bind budget across all triggers (including registration echoes):
                // at most 4 binds per 3s window; when exceeded, wait for stability or window slot.
                let overBudget = bindTimestamps.count >= 4
                if overBudget {
                    if candidateDeviceID == next.device {
                        candidateStreak += 1
                    } else {
                        candidateDeviceID = next.device
                        candidateStreak = 1
                    }
                    // If the same candidate stays stable for >= 2 consecutive checks and >= 0.4s
                    // elapsed since last bind, allow fast recovery within < 1s.
                    let sinceLast = bindTimestamps.last.map { now - $0 } ?? 3.0
                    if !(candidateStreak >= 2 && sinceLast >= 0.4) {
                        let waitMs = candidateStreak >= 2 ? 250 : 450
                        schedule(delay: waitMs)
                        return
                    }
                }
                candidateDeviceID = nil
                candidateStreak = 0
                recoveryAttempts = 0
                previous = next
                bindDevice(next.device, hasProps: next.hasReadableValues, now: now)
                // Single bounded verification read to cover the sample->listen gap,
                // or autonomous recovery if initial device subscription failed.
                if !deviceSubHealthy && next.hasReadableValues && recoveryAttempts < 3 {
                    recoveryAttempts += 1
                    schedule(delay: 250)
                } else if bindTimestamps.count < 4 {
                    let followDelay = bindTimestamps.count <= 1 ? 50 : min(1600, 100 << min(bindTimestamps.count, 4))
                    schedule(delay: followDelay)
                }
                return
            }

            // Same bound device ID.
            candidateDeviceID = nil
            candidateStreak = 0

            let prev = previous
            let confirmedChange = prev.map { next.hasConfirmedChange(from: $0) } ?? false
            // Always update previous with exact current slots (preserving nil for unreadable slots
            // so 1 -> nil -> 2 rebuilds baseline on recovery without false meow, while continuously
            // readable sibling slots still report confirmedChange).
            previous = next

            let recoveredProps = boundHadEmptyProps && next.hasReadableValues
            let needsResubscribe = recoveredProps || (!deviceSubHealthy && next.hasReadableValues && recoveryAttempts < 3)
            if needsResubscribe && bindTimestamps.count < 4 {
                recoveryAttempts += 1
                bindDevice(next.device, hasProps: next.hasReadableValues, now: now)
                if !deviceSubHealthy && recoveryAttempts < 3 {
                    schedule(delay: 250 << min(recoveryAttempts - 1, 2))
                }
            } else if !deviceSubHealthy && next.hasReadableValues && recoveryAttempts < 3 {
                recoveryAttempts += 1
                schedule(delay: 400)
            }

            if confirmedChange {
                change?()
            }
        }

        func stop() {
            change = nil
            pending = false
            removeSystem?()
            removeDevice?()
            removeSystem = nil
            removeDevice = nil
            boundDeviceID = nil
            candidateDeviceID = nil
        }
    }
}

// Button polling continues after wake even when the original press was
// cancelled at suspend. Ignore those buttons until release or a fresh down.
struct WakeButtons {
    var held: Int = 0
    mutating func sample(_ current: Int, down: Int) -> Int {
        held &= current & ~down
        return current & ~held
    }
}

struct SuspendReason: OptionSet {
    let rawValue: Int
    static let systemSleep = SuspendReason(rawValue: 1 << 0)
    static let screenSleep = SuspendReason(rawValue: 1 << 1)
    static let sessionInactive = SuspendReason(rawValue: 1 << 2)
    static func reason(for name:Notification.Name) -> SuspendReason {
        switch name {
        case NSWorkspace.willSleepNotification, NSWorkspace.didWakeNotification: return .systemSleep
        case NSWorkspace.screensDidSleepNotification, NSWorkspace.screensDidWakeNotification: return .screenSleep
        case NSWorkspace.sessionDidResignActiveNotification, NSWorkspace.sessionDidBecomeActiveNotification: return .sessionInactive
        default: return []
        }
    }
}

// AppKit may report a pointer exactly on the outer maxX/maxY. First
// resolve shared seams using the normal half-open bounds, then allow
// the closed outer edge. Never place an overlay in a display gap.
func screenAt<T>(_ point: CGPoint, in screens: [T], frame: (T) -> CGRect) -> T? {
    var edge: T?
    for screen in screens {
        let rect = frame(screen)
        if rect.isEmpty { continue }
        if rect.contains(point) { return screen }
        if point.x >= rect.minX && point.x <= rect.maxX &&
           point.y >= rect.minY && point.y <= rect.maxY { edge = screen }
    }
    return edge
}

// A single window-list query covers every display. Alternating across
// a seam must not synchronously query WindowServer on each mouse event.
final class FullscreenGuard {
    var next = 0.0
    private var windows: [CGRect] = []
    private var lastID: CGDirectDisplayID?
    private var blocked = false
    private(set) var lastQueryUnknown = false

    static func covers(_ window: CGRect, _ display: CGRect) -> Bool {
        abs(window.minX-display.minX)<2 && abs(window.minY-display.minY)<2 &&
        abs(window.width-display.width)<3 && abs(window.height-display.height)<3
    }
    func update(_ screen: NSScreen, now: Double) -> Bool {
        guard let id = (screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value else { return false }
        return update(id: id, bounds: CGDisplayBounds(id), now: now, query: frontWindows)
    }
    func update(id: CGDirectDisplayID, bounds: @autoclosure () -> CGRect, now: Double,
                query: () -> [CGRect]?) -> Bool {
        if now >= next {
            let result = query()
            lastQueryUnknown = result == nil
            windows = result ?? []
            next = now + 2.2
            lastID = nil
        }
        if id != lastID {
            lastID = id
            let display = bounds()
            blocked = windows.contains { Self.covers($0, display) }
        }
        return blocked
    }
    private func frontWindows() -> [CGRect]? {
        guard let app = NSWorkspace.shared.frontmostApplication, app.processIdentifier != getpid(),
              app.bundleIdentifier != "com.apple.finder" else { return [] }
        guard let rows = CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements], kCGNullWindowID) as? [[String:Any]] else { return nil }
        // Cache only bounds of front-app windows, never titles or contents.
        return rows.compactMap { row in
            guard (row[kCGWindowOwnerPID as String] as? Int32) == app.processIdentifier,
                  (row[kCGWindowLayer as String] as? Int) == 0,
                  let info = row[kCGWindowBounds as String] as? NSDictionary else { return nil }
            return CGRect(dictionaryRepresentation: info)
        }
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
