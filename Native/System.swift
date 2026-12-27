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
final class VolumeObserver {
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
    private var value: VolumeSample?
    private var listeners:[(AudioObjectID,AudioObjectPropertyAddress,AudioObjectPropertyListenerBlock)] = []
    private var change: (() -> Void)?
    private var queued = false
    func watch(_ handler: @escaping () -> Void){
        change = handler
        bind()
    }
    func stop(){
        for (dev,var address,callback) in listeners {
            AudioObjectRemovePropertyListenerBlock(dev,&address,.main,callback)
        }
        listeners.removeAll()
    }
    private func bind(){
        stop()
        value = sample()
        func observe(_ dev:AudioObjectID, _ prop:UInt32, _ el:UInt32 = 0, global:Bool = false) {
            var a=AudioObjectPropertyAddress(mSelector:prop,mScope:global ? kAudioObjectPropertyScopeGlobal:kAudioObjectPropertyScopeOutput,mElement:el)
            let block:AudioObjectPropertyListenerBlock = { [weak self] _,_ in
                guard let s=self else{return}
                if global {s.bind();return}
                guard !s.queued else{return}
                s.queued=true
                DispatchQueue.main.asyncAfter(deadline:.now()+0.035){[weak s] in
                    guard let s=s else{return}
                    s.queued=false
                    let next=s.sample(),prev=s.value
                    s.value=next
                    if let a=next,let b=prev,a.device==b.device,a.properties != b.properties {s.change?()}
                }
            }
            if AudioObjectHasProperty(dev,&a) && AudioObjectAddPropertyListenerBlock(dev,&a,.main,block)==noErr {
                listeners.append((dev,a,block))
            }
        }
        observe(AudioObjectID(kAudioObjectSystemObject),kAudioHardwarePropertyDefaultOutputDevice,global:true)
        guard let dev=value?.device else{return}
        for channel:UInt32 in [0,1,2]{observe(dev,kAudioDevicePropertyVolumeScalar,channel)}
        observe(dev,kAudioDevicePropertyMute)
        observe(dev,kAudioHardwareServiceDeviceProperty_VirtualMainVolume)
    }
    deinit{stop()}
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
