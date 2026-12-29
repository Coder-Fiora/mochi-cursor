import AppKit
import CoreAudio
import AudioToolbox
import Carbon.HIToolbox

// Only the overlay process is opted into background cursor control.
// Every successful hide is paired with one show. Missing support leaves the arrow intact.
final class CursorControl {
    private(set) var hidden = false
    private(set) var supported = false
    init() {
        typealias Get = @convention(c) () -> Int32
        typealias SetProp = @convention(c) (Int32, Int32, CFString, CFTypeRef) -> Int32
        let handle = dlopen(nil,RTLD_LAZY)
        if let a = dlsym(handle, "CGSMainConnectionID") ?? dlsym(handle, "_CGSDefaultConnection"),
           let b = dlsym(handle, "CGSSetConnectionProperty") {
            let id = unsafeBitCast(a, to:Get.self)()
            supported = unsafeBitCast(b,to:SetProp.self)(id,id,"SetsCursorInBackground" as CFString,kCFBooleanTrue) == 0
        }
    }
    func hide(){
        if supported && !hidden { hidden = CGDisplayHideCursor(CGMainDisplayID()) == .success }
    }
    func show(){
        if hidden { _ = CGDisplayShowCursor(CGMainDisplayID()); hidden = false }
    }
    deinit {show()}
}

struct VolumeSample: Equatable {
    let device: UInt32
    let properties: [UInt32]
}
protocol AudioSource {
    func sample() -> VolumeSample?
    // nil selects the system default-output property. Return a cancellation closure.
    func listen(device: UInt32?, queue: DispatchQueue, notify: @escaping () -> Void) -> () -> Void
}

struct CoreAudioSource: AudioSource {
    // Read only. Read the virtual main, individual channel volumes and mute,
    // since output devices do not all implement the same controls.
    func read(_ source: UInt32, _ selector: UInt32, _ channel: UInt32 = 0, global: Bool = false) -> UInt32? {
        var address = AudioObjectPropertyAddress(mSelector:selector,
                mScope:global ? kAudioObjectPropertyScopeGlobal : kAudioObjectPropertyScopeOutput,
                mElement:channel)
        var word:UInt32 = 0, bytes:UInt32 = 4
        guard AudioObjectHasProperty(source,&address),
              AudioObjectGetPropertyData(source,&address,0,nil,&bytes,&word) == noErr else{return nil}
        return word
    }
    func sample() -> VolumeSample? {
        guard let device=read(AudioObjectID(kAudioObjectSystemObject),kAudioHardwarePropertyDefaultOutputDevice,global:true), device != 0 else {return nil}
        let list=[read(device,kAudioDevicePropertyVolumeScalar), read(device,kAudioDevicePropertyVolumeScalar,1),
                  read(device,kAudioDevicePropertyVolumeScalar,2), read(device,kAudioDevicePropertyMute),
                  read(device,kAudioHardwareServiceDeviceProperty_VirtualMainVolume)].compactMap{$0}
        return VolumeSample(device:device,properties:list)
    }
    func listen(device: UInt32?, queue: DispatchQueue, notify: @escaping () -> Void) -> () -> Void {
        let id = device ?? AudioObjectID(kAudioObjectSystemObject)
        let scope = device == nil ? kAudioObjectPropertyScopeGlobal : kAudioObjectPropertyScopeOutput
        var addresses = [AudioObjectPropertyAddress]()
        let callback: AudioObjectPropertyListenerBlock = { _, _ in notify() }
        func add(_ selector: UInt32, _ element: UInt32 = 0) {
            var address = AudioObjectPropertyAddress(mSelector: selector, mScope: scope, mElement: element)
            if AudioObjectHasProperty(id, &address),
               AudioObjectAddPropertyListenerBlock(id, &address, queue, callback) == noErr {
                addresses.append(address)
            }
        }
        if device == nil {
            add(kAudioHardwarePropertyDefaultOutputDevice)
        } else {
            for channel: UInt32 in [0, 1, 2] { add(kAudioDevicePropertyVolumeScalar, channel) }
            add(kAudioDevicePropertyMute)
            add(kAudioHardwareServiceDeviceProperty_VirtualMainVolume)
        }
        return {
            for var address in addresses {
                AudioObjectRemovePropertyListenerBlock(id, &address, queue, callback)
            }
        }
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
        var change: (() -> Void)?
        var pending = false
        var retries = 0

        init(source: AudioSource, queue: DispatchQueue) {
            self.source = source
            self.queue = queue
        }

        func start(_ handler: @escaping () -> Void) {
            change = handler
            removeSystem = source.listen(device: nil, queue: queue) { [weak self] in self?.schedule() }
            refresh()
        }

        func schedule(delay: Int = 50) {
            guard change != nil, !pending else { return }
            pending = true
            queue.asyncAfter(deadline: .now() + .milliseconds(delay)) { [weak self] in
                guard let self = self, self.change != nil else { return }
                self.pending = false
                self.refresh()
            }
        }

        func refresh() {
            guard let next = source.sample() else {
                // Device handoff can briefly return no default output. Keep the
                // existing subscription until the new ID is known; bound retries.
                if retries < 3 {
                    retries += 1
                    schedule(delay: 200)
                }
                return
            }
            retries = 0
            let old = previous
            previous = next
            if old?.device != next.device {
                removeDevice?()
                removeDevice = source.listen(device: next.device, queue: queue) { [weak self] in
                    self?.schedule()
                }
                schedule() // cover the gap between reading and subscribing
            } else if old?.properties != next.properties {
                change?()
            }
        }

        func stop() {
            change = nil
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
