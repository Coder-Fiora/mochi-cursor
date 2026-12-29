import AppKit
import WebKit
import AVFoundation
import ServiceManagement

let defaults = UserDefaults.standard
let settings:[String:Any]=["coat":0,"size":68,"sound":true,"arrow":false,"nap":25,
    "iris":0,"pattern":0,"band":0,"accessory":0,"voiceID":0,"sensitivity":100,"distance":100,
    "purr":true,"antics":true,"fullscreen":true,"energy":false]
defaults.register(defaults:settings)
let sizes=[44,56,68,88,114,142]
let rests=[8,15,25,60,180]
let colors=["黑芝麻","焦糖橘","奶油白","蓝莓灰","海盐布偶","焦糖三花","奶牛牛","银虎斑美短","柴犬","柯基","垂耳兔","仓鼠","小狐狸","小熊猫"]
let petVoices=["shiba","corgi","bunny","hamster","fox","panda"]
func voiceName(coat:Int,reply:Bool,variant:Int) -> String {
    if petVoices.indices.contains(coat-8) {
        return petVoices[coat-8] + (reply ? "_reply" : "")
    }
    if reply {return "purr"}
    let voices=["meow","chirp","soft"]
    return voices[voices.indices.contains(variant) ? variant : Int.random(in:0..<voices.count)]
}
let actions=["待机","散步","奔跑","坐下","加载","趴下","睡觉","醒来","左爪","右爪","双爪","转晕摔倒","轻晃转身","伸懒腰","叫声","打滚","舔毛","挠耳朵","打哈欠","踩奶"]

final class Controller: NSObject, NSApplicationDelegate, NSMenuDelegate, NSWindowDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    private var activePainter:Painter?
    private var sleepState:String?
    var painter:Painter {
        if let current=activePainter {return current}
        let current=Painter()
        if let state=sleepState {current.restore(state);sleepState=nil}
        activePainter=current
        return current
    }
    let cursor = CursorControl()
    let volume = VolumeObserver()
    var status: NSStatusItem!
    var menu = NSMenu()
    var panel: NSPanel!
    var pet: PetView!
    var playground: NSWindow?
    var web: WKWebView?
    let full=FullscreenGuard()
    var sound: AVAudioPlayer?
    var soundKey=""
    var volumePending=false, rate=0, lastInput=0.0
    var lastIndex = -1
    var maxRate=60, clockID:UInt32=0
    var art=[Int](), pref=[String:Any]()
    var arrow=false, power=false, hideFull=true, nap=25.0, size=68.0, coat=0
    var prefsChanged=true
    var pendingMove=false, lastPaint = -1.0
    var press=0, wheel=0, action = -1
    var monitors:[Any]=[]
    var timer:Timer?
    var paused=false, inactive=false, tracking=false
    var hotkey:Hotkey?
    var lastPosition = CGPoint(x:-1e6,y:-1e6)
    var previousButtons=0, lastTick = -1.0
    var signals:[DispatchSourceSignal]=[]
    var runTest=false, webTest=false, ticks=0
    var screens:[NSScreen]=[]
    var suspended=false
    var lastCall = -10.0
    var lastScroll:UInt32=0

    func applicationDidFinishLaunching(_ note:Notification){
        let args=CommandLine.arguments
        if args.contains("--verify"){ verify();return }
        runTest=args.contains("--smoke")
        webTest=args.contains("--webtest")
        screens=NSScreen.screens
        loadSettings()
        if webTest {
            openPlayground()
            DispatchQueue.main.asyncAfter(deadline:.now()+12){fputs("web test timeout\n",stderr);exit(1)}
            return
        }
        status=NSStatusBar.system.statusItem(withLength:NSStatusItem.squareLength)
        let mark=NSImage(contentsOf:Bundle.main.url(forResource:"tray",withExtension:"png")!)!
        mark.size=NSSize(width:21,height:21)
        mark.isTemplate=true
        status.button?.image=mark
        status.button?.toolTip="麻薯猫 Mochi · 点击打开菜单"
        menu.delegate=self;menu.autoenablesItems=false
        status.menu=menu
        panel=NSPanel(contentRect:NSRect(x:0,y:0,width:180,height:180),styleMask:[.nonactivatingPanel,.borderless],backing:.buffered,defer:false)
        panel.isOpaque=false;panel.backgroundColor = .clear; panel.hasShadow=false
        panel.ignoresMouseEvents=true;panel.hidesOnDeactivate=false;panel.isMovable=false
        panel.isReleasedWhenClosed=false;panel.animationBehavior = .none
        panel.level=NSWindow.Level(rawValue:Int(CGWindowLevelForKey(.cursorWindow))-1)
        panel.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.stationary,.ignoresCycle]
        pet=PetView(frame:NSRect(x:0,y:0,width:180,height:180))
        panel.contentView=pet
        let types:NSEvent.EventTypeMask=[.mouseMoved,.leftMouseDragged,.rightMouseDragged,.otherMouseDragged,
            .leftMouseDown,.rightMouseDown,.otherMouseDown,.leftMouseUp,.rightMouseUp,.otherMouseUp,.scrollWheel]
        if let m=NSEvent.addGlobalMonitorForEvents(matching:types,handler:{[weak self] e in self?.input(e)}) {monitors.append(m)}
        if let m=NSEvent.addLocalMonitorForEvents(matching:types,handler:{[weak self] e in self?.input(e);return e}) {monitors.append(m)}
        if let m=NSEvent.addLocalMonitorForEvents(matching:.keyDown,handler:{[weak self] e in
            if e.modifierFlags.intersection(.deviceIndependentFlagsMask) == .command {
                switch e.charactersIgnoringModifiers {
                case "w":self?.playground?.performClose(nil);return nil
                case "q":NSApp.terminate(nil);return nil
                case "m":self?.playground?.performMiniaturize(nil);return nil
                default:break
                }
            }
            return e
        }) {monitors.append(m)}
        hotkey=Hotkey()
        NotificationCenter.default.addObserver(self,selector:#selector(toggle),name:.mochiToggle,object:nil)
        NotificationCenter.default.addObserver(self,selector:#selector(screenChange),name:NSApplication.didChangeScreenParametersNotification,object:nil)
        let workspace=NSWorkspace.shared.notificationCenter
        for n in [NSWorkspace.willSleepNotification,NSWorkspace.screensDidSleepNotification,NSWorkspace.sessionDidResignActiveNotification]{
            workspace.addObserver(self,selector:#selector(suspendPet),name:n,object:nil)
        }
        for n in [NSWorkspace.didWakeNotification,NSWorkspace.screensDidWakeNotification,NSWorkspace.sessionDidBecomeActiveNotification]{
            workspace.addObserver(self,selector:#selector(resumePet),name:n,object:nil)
        }
        for n in [NSWorkspace.didActivateApplicationNotification, NSWorkspace.activeSpaceDidChangeNotification] {
            workspace.addObserver(self,selector:#selector(frontChanged),name:n,object:nil)
        }
        volume.watch { [weak self] in
            guard let s=self,!s.paused && !s.tracking && !s.inactive else{return}
            s.volumePending=true;s.tick()
        }
        for n in [SIGINT,SIGTERM,SIGHUP] {
            signal(n,SIG_IGN)
            let source=DispatchSource.makeSignalSource(signal:n,queue:.main)
            source.setEventHandler {NSApp.terminate(nil)}
            signals.append(source);source.resume()
        }
        if !runTest && (!defaults.bool(forKey:"seen") || args.contains("--playground")) {
            defaults.set(true,forKey:"seen");openPlayground()
        }
        lastScroll=CGEventSource.counterForEventType(.combinedSessionState,eventType:.scrollWheel)
        setRate(60);tick()
        if runTest {
            DispatchQueue.main.asyncAfter(deadline:.now()+0.3){ [self] in
                print("overlay=\(panel.isVisible) through=\(panel.ignoresMouseEvents) hidden=\(cursor.hidden) cursorVisible=\(!cursor.hidden) frames=\(ticks) monitors=\(monitors.count) hotkey=\(hotkey?.ref != nil)")
                toggle()
                print("paused=\(paused) visible=\(!cursor.hidden) overlay=\(panel.isVisible)")
                NSApp.terminate(nil)
            }
        }
    }
    func loadSettings(){
        for k in settings.keys {pref[k]=defaults.object(forKey:k)}
        size=defaults.double(forKey:"size");nap=defaults.double(forKey:"nap")
        let oldCoat=coat
        coat=min(colors.count-1,max(0,defaults.integer(forKey:"coat")))
        arrow=defaults.bool(forKey:"arrow");power=defaults.bool(forKey:"energy");hideFull=defaults.bool(forKey:"fullscreen")
        art=["iris","pattern","band","accessory","sensitivity","distance","antics"].map{defaults.integer(forKey:$0)}
        clockID=0;full.next=0;lastIndex = -1;prefsChanged=true
        if coat != oldCoat || !defaults.bool(forKey:"sound"){sound?.stop();sound=nil}
    }
    func playVoice(_ purring:Bool=false){
        guard defaults.bool(forKey:"sound") && (!purring || defaults.bool(forKey:"purr")) else{return}
        let variant=defaults.integer(forKey:"voiceID")
        let name=voiceName(coat:coat,reply:purring,variant:variant)
        guard let url=Bundle.main.url(forResource:name,withExtension:"wav") else{return}
        if sound==nil || soundKey != name {sound=try? AVAudioPlayer(contentsOf:url);soundKey=name}
        sound?.volume=purring ? 0.34:0.48;sound?.currentTime=0;sound?.play()
        DispatchQueue.main.asyncAfter(deadline:.now()+3.5){[weak self] in
            if self?.sound?.isPlaying==false {self?.sound=nil}
        }
    }
    func setRate(_ new:Int){
        let hz=(paused || inactive || tracking) ? 0 : new
        guard rate != hz else{return}
        rate=hz;timer?.invalidate();timer=nil
        if hz==0{return}
        let t=Timer(timeInterval:1.0/Double(hz),repeats:true){[weak self] _ in self?.tick()}
        t.tolerance=hz<15 ? 0.014:0.0006
        RunLoop.main.add(t,forMode:.common);timer=t
    }
    @objc func frontChanged(){full.next=0;if !inactive && !paused && !tracking {tick()}}
    @objc func screenChange(){screens=NSScreen.screens;clockID=0;full.next=0;hidePet();setRate(30)}
    @objc func suspendPet(){inactive=true;hidePet();setRate(0)}
    @objc func resumePet(){inactive=false;screenChange()}
    func input(_ e:NSEvent){
        guard !paused && !tracking && !inactive else{return}
        switch e.type{
        case .leftMouseDown: press |= 1
        case .rightMouseDown: press |= 2
        case .otherMouseDown: if e.buttonNumber==2 {press |= 4}
        case .scrollWheel:
            let d=abs(e.scrollingDeltaY) >= abs(e.scrollingDeltaX) ? e.scrollingDeltaY : e.scrollingDeltaX
            if d != 0 {wheel=d>0 ? 1 : -1}
        default:break
        }
        // A sleeping pet can respond immediately without a 60 Hz polling loop.
        let now=ProcessInfo.processInfo.systemUptime
        if !pendingMove && rate<30 && (!suspended || now-lastTick>0.016) {
            lastTick=now
            pendingMove=true
            DispatchQueue.main.async { [weak self] in
                guard let s=self else{return}
                s.pendingMove=false;s.tick()
            }
        }
        lastInput=now
    }
    func hidePet(){
        cursor.show()
        if panel.isVisible {panel.orderOut(nil)}
        if !suspended {pet.finishRest();sleepState=nil;activePainter?.reset(); suspended=true;lastTick = -1;lastIndex = -1}
        press=0;wheel=0
    }
    func tick(){
        if paused||tracking||inactive{return}
        let pos=NSEvent.mouseLocation
        let now=ProcessInfo.processInfo.systemUptime
        let changed=volumePending;volumePending=false
        if let w=playground, w.isVisible && !w.isMiniaturized && w.isOnActiveSpace && w.frame.contains(pos) && (w.isKeyWindow || NSWindow.windowNumber(at:pos,belowWindowWithWindowNumber:0)==w.windowNumber) {
            hidePet();setRate(6)
            if changed && now-lastCall>0.27 {
                lastCall=now
                web?.evaluateJavaScript("window.volumeChange && volumeChange()")
            }
            return
        }
        guard let screen=screens.first(where:{$0.frame.contains(pos)}) ?? screens.first else{hidePet();return}
        let rect=screen.frame
        if hideFull && !runTest && full.update(screen,now:now){hidePet();setRate(2);return}
        let did=(screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value ?? 0
        if clockID != did || prefsChanged {
            maxRate=power ? 45 : min(120,max(60,screen.maximumFramesPerSecond));clockID=did
        }
        // Keep the system cursor available on the menu bar, including the pause menu.
        if pos.y >= rect.maxY-NSStatusBar.system.thickness && !runTest {
            hidePet();setRate(6)
            if changed && defaults.bool(forKey:"sound") && now-lastCall>0.27 {
                lastCall=now;playVoice()
            }
            return
        }
        let buttons=NSEvent.pressedMouseButtons & 7
        let count=CGEventSource.counterForEventType(.combinedSessionState,eventType:.scrollWheel)
        if count != lastScroll && wheel==0 && !suspended {wheel=1}
        lastScroll=count
        if pet.napping {
            if !prefsChanged && !changed && action<0 && wheel==0 && buttons==0 && press==0 && pos==lastPosition{return}
            pet.finishRest()
        }
        let shouldHide = !arrow && cursor.supported
        // Window translation and animation sampling are independent. Do not
        // throttle discrete input or a change of cursor position at a display edge.
        let trackingMouse = pos != lastPosition || now-lastInput<0.15
        let poseRate = power ? 18.0 : min(60,Double(maxRate)/2)
        if !suspended && !prefsChanged && !changed && action<0 && press==0 &&
            buttons==previousButtons && (wheel==0 || lastIndex==15) && trackingMouse &&
            lastIndex != 6 && now-lastPaint < 0.90/poseRate && panel.isVisible {
            let h=panel.frame.width/2
            let target=CGPoint(x:floor(pos.x)-h,y:floor(pos.y)-h)
            if target != panel.frame.origin {panel.setFrameOrigin(target)}
            return
        }
        lastPaint=now
        let args:[Any]=[now,pos.x,-pos.y,buttons,press,wheel,changed,nap,size,coat,pos.x-rect.minX,rect.maxY-pos.y,rect.maxX-pos.x,pos.y-rect.minY,action,!shouldHide,art]
        guard let frame=painter.frame(args) else {hidePet();paused=true;return}
        prefsChanged=false
        let asleep=frame.index==6 && frame.quiet
        let hz:Int
        if trackingMouse {hz=maxRate}
        else if asleep {hz=power ? 2:4}
        else if frame.quiet {hz=power ? 5:9}
        else if frame.index>=16 || frame.index==5 || frame.index==4 {hz=power ? 10:16}
        else if buttons != 0 && frame.index==lastIndex && now-lastInput>0.35 {hz=power ? 6:12}
        else {hz=power ? 18:32}
        setRate(hz)
        if frame.index==12 && lastIndex != 12 {playVoice(true)}
        lastIndex=frame.index
        lastPosition=pos;lastTick=now;previousButtons=buttons
        action = -1;press=0;wheel=0;ticks+=1
        if frame.meow {playVoice()}
        let half=ceil(size*(0.77+0.56*max(1,Double(art[5])/100))+4)
        let origin=CGPoint(x:floor(pos.x)-half,y:floor(pos.y)-half)
        if panel.frame.width != half*2 {
            panel.setFrame(NSRect(origin:origin,size:NSSize(width:half*2,height:half*2)),display:false)
        } else if panel.frame.origin != origin {panel.setFrameOrigin(origin)}
        pet.offset=CGPoint(x:pos.x-floor(pos.x),y:floor(pos.y)-pos.y)
        pet.sprite=frame;pet.size=size;pet.marker=shouldHide
        if frame.data[3]==2 && pet.beginRest(painter,coat:coat,power:power) {
            setRate(2)
            sleepState=painter.snapshot()
            if sleepState != nil {activePainter=nil}
        }
        pet.needsDisplay=true
        if !panel.isVisible {panel.orderFrontRegardless()}
        if shouldHide {cursor.hide()} else {cursor.show()}
        suspended=false
    }
    func menuWillOpen(_ menu:NSMenu){tracking=true; hidePet();setRate(0)}
    func menuDidClose(_ menu:NSMenu){tracking=false;setRate(30)}
    func menuNeedsUpdate(_ menu:NSMenu){
        menu.removeAllItems()
        func item(_ title:String,_ selector:Selector?,_ parent:NSMenu?=nil,_ tag:Int=0,_ on:Bool=false)->NSMenuItem {
            let i=NSMenuItem(title:title,action:selector,keyEquivalent:"")
            i.target=self;i.tag=tag;i.state=on ? .on:.off
            (parent ?? menu).addItem(i);return i
        }
        func submenu(_ title:String,_ list:[String],_ selector:Selector,_ index:Int){
            let sub=NSMenu();item(title,nil).submenu=sub
            for (i,s) in list.enumerated(){_=item(s,selector,sub,i,i==index)}
        }
        let label=item(paused ? "麻薯猫  ·  已暂停":"麻薯猫  ·  运行中",nil);label.isEnabled=false
        _=item("打开游乐场与动作图鉴…",#selector(openPlayground))
        let hint=hotkey?.ref==nil ? "" : "     ⌃⌥⇧M"
        _=item((paused ? "继续跟随":"暂停跟随")+hint,#selector(toggle))
        menu.addItem(.separator())
        submenu("宠物与毛色",colors,#selector(setCoat),defaults.integer(forKey:"coat"))
        submenu("大小",sizes.map{"\($0) 点"},#selector(setSize),sizes.firstIndex(of:defaults.integer(forKey:"size")) ?? 2)
        submenu("多久后睡觉",rests.map{$0<60 ? "\($0) 秒":"\($0/60) 分钟"},#selector(setRest),rests.firstIndex(of:defaults.integer(forKey:"nap")) ?? 2)
        submenu("播放动作",actions,#selector(play),-1)
        _=item("开启音效",#selector(toggleSound),nil,0,defaults.bool(forKey:"sound"))
        _=item("节能模式",#selector(toggleEnergy),nil,0,power)
        _=item("全屏时自动暂停",#selector(toggleFull),nil,0,hideFull)
        _=item("登录时启动",#selector(toggleLogin),nil,0,SMAppService.mainApp.status == .enabled)
        _=item("保留系统箭头",#selector(toggleArrow),nil,0,defaults.bool(forKey:"arrow") || !cursor.supported)
        menu.addItem(.separator())
        _=item("退出麻薯猫",#selector(quit))
    }
    @objc func toggleEnergy(){defaults.set(!power,forKey:"energy");sync()}
    @objc func toggleFull(){defaults.set(!hideFull,forKey:"fullscreen");sync()}
    @objc func toggleLogin(){
        let service=SMAppService.mainApp
        do{
            if service.status == .enabled {try service.unregister()}
            else if service.status == .requiresApproval {SMAppService.openSystemSettingsLoginItems()}
            else {try service.register();if service.status == .requiresApproval {SMAppService.openSystemSettingsLoginItems()}}
        }catch {NSApp.presentError(error)}
        sync()
    }
    @objc func toggle(){paused.toggle();hidePet();setRate(30);status.button?.appearsDisabled=paused;sync()}
    @objc func setCoat(_ i:NSMenuItem){defaults.set(i.tag,forKey:"coat");sync()}
    @objc func setSize(_ i:NSMenuItem){defaults.set(sizes[i.tag],forKey:"size");sync()}
    @objc func setRest(_ i:NSMenuItem){defaults.set(rests[i.tag],forKey:"nap");sync()}
    @objc func play(_ i:NSMenuItem){if paused {toggle()};action=i.tag;setRate(60)}
    @objc func toggleSound(){defaults.set(!defaults.bool(forKey:"sound"),forKey:"sound");sync()}
    @objc func toggleArrow(){defaults.set(!defaults.bool(forKey:"arrow"),forKey:"arrow");sync()}
    @objc func quit(){NSApp.terminate(nil)}
    @objc func openPlayground(){
        if playground==nil{
            let c=WKWebViewConfiguration()
            c.userContentController.add(self,name:"pet")
            c.mediaTypesRequiringUserActionForPlayback = []
            let page=WKWebView(frame:.zero,configuration:c)
            page.navigationDelegate=self
            let w=NSWindow(contentRect:NSRect(x:0,y:0,width:1100,height:746),styleMask:[.titled,.resizable,.closable,.miniaturizable],backing:.buffered,defer:false)
            w.title="麻薯猫  ·  Mochi"
            w.titlebarAppearsTransparent=true;w.backgroundColor=NSColor(srgbRed:0.975,green:0.97,blue:0.95,alpha:1)
            w.minSize=NSSize(width:740,height:560);w.contentView=page;w.isReleasedWhenClosed=false;w.delegate=self
            w.center()
            playground=w;web=page
            let url=Bundle.main.url(forResource:"Playground",withExtension:"html")!
            page.loadFileURL(url,allowingReadAccessTo:url)
        }
        NSApp.activate(ignoringOtherApps:true)
        playground?.makeKeyAndOrderFront(nil)
    }
    func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool)->Bool {openPlayground();return true}
    func windowWillClose(_ n:Notification){
        web?.stopLoading()
        web?.configuration.userContentController.removeScriptMessageHandler(forName:"pet")
        web?.navigationDelegate=nil;playground?.contentView=nil;web=nil;playground=nil;activePainter?.trim()
    }
    func webView(_ webView: WKWebView, didFinish navigation:WKNavigation!){
        sync()
        if webTest {
            let script = """
            (()=>{ document.getElementById('goSheet').click(); document.getElementById('bones').click();
              document.getElementById('next').click();
              return [Mochi.clips.length,document.getElementById('frames').children.length,
                 document.getElementById('bones').getAttribute('aria-pressed'),document.getElementById('model').width].join(',') })()
            """
            DispatchQueue.main.asyncAfter(deadline:.now()+0.5){
                webView.evaluateJavaScript(script) {value,error in
                    print("WebKit",value ?? "--",error?.localizedDescription ?? "")
                    guard let s=value as? String,s.hasPrefix("20,16,true,") else {exit(1)}
                    DispatchQueue.main.asyncAfter(deadline:.now()+0.35){
                        webView.takeSnapshot(with:nil){image,error in
                            guard let d=image?.tiffRepresentation,let png=NSBitmapImageRep(data:d)?.representation(using:.png,properties:[:]) else{exit(1)}
                            try! png.write(to:URL(fileURLWithPath:FileManager.default.currentDirectoryPath+"/.build/webkit.png"))
                            NSApp.terminate(nil)
                        }
                    }
                }
            }
        }
    }
    func sync(){
        loadSettings()
        var state=pref
        state["paused"]=paused
        state["login"]=SMAppService.mainApp.status == .enabled
        guard web != nil else{return}
        if let d=try? JSONSerialization.data(withJSONObject:state),let s=String(data:d,encoding:.utf8){
            web?.evaluateJavaScript("window.appState && appState(\(s))")
        }
    }
    func userContentController(_ u:WKUserContentController,didReceive message:WKScriptMessage){
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.isFileURL==true,
              let m=message.body as? [String:Any] else{return}
        if m["voice"] as? Bool == true {playVoice(m["rumble"] as? Bool == true);return}
        if let b=m["login"] as? Bool, b != (SMAppService.mainApp.status == .enabled){toggleLogin();return}
        let limits=["iris":5,"pattern":5,"band":5,"accessory":4,"voiceID":3]
        for (k,maxVal) in limits {if let v=m[k] as? Int,(0...maxVal).contains(v){defaults.set(v,forKey:k)}}
        for k in ["sensitivity","distance"] {if let v=m[k] as? Int,(50...160).contains(v){defaults.set(v,forKey:k)}}
        if let n=m["coat"] as? Int,colors.indices.contains(n){defaults.set(n,forKey:"coat")}
        if let n=m["size"] as? Int,sizes.contains(n){defaults.set(n,forKey:"size")}
        if let n=m["nap"] as? Int,rests.contains(n){defaults.set(n,forKey:"nap")}
        for key in ["sound","arrow","antics","purr","fullscreen","energy"]{if let v=m[key] as? Bool {defaults.set(v,forKey:key)}}
        if let v=m["paused"] as? Bool, v != paused {toggle()}
        loadSettings()
        if let request=m["export"] as? String,request.count<16000000,let png=Data(base64Encoded:request),png.prefix(4)==Data([137,80,78,71]){
            let save=NSSavePanel();save.nameFieldStringValue="Mochi.png";save.allowedContentTypes=[.png]
            save.begin { result in
                if result == .OK, let url=save.url {
                    do {try png.write(to:url,options:.atomic)} catch {NSApp.presentError(error)}
                }
            }
        }
    }
    func applicationWillTerminate(_ n:Notification){
        timer?.invalidate();volume.stop();cursor.show();panel?.orderOut(nil)
        for monitor in monitors {NSEvent.removeMonitor(monitor)}
        hotkey=nil
    }
    func verify(){
        precondition(FullscreenGuard.covers(CGRect(x:100,y:0,width:1920,height:1080),CGRect(x:100,y:0,width:1920,height:1080)))
        precondition(!FullscreenGuard.covers(CGRect(x:100,y:30,width:1920,height:1050),CGRect(x:100,y:0,width:1920,height:1080)))
        var a:[Any]=[0,123,150,0,0,0,false,8,68,0,200,200,200,200,-1,false,[0,0,0,0,100,100,1]]
        _=painter.frame(a);a[0]=9.0
        precondition(painter.frame(a)?.index==6)
        sleepState=painter.snapshot()
        activePainter=nil
        a[0]=17.0;a[1]=130
        precondition(painter.frame(a)?.index==7)
        painter.reset()
        let vs=volume.sample()
        print("Background support=\(cursor.supported), output properties=\(vs?.properties.count ?? 0)")
        let url=Bundle.main.url(forResource:"meow",withExtension:"wav")!
        precondition(petVoices.count+8==colors.count)
        var recordings=Set<String>()
        for i in colors.indices {
            for v in 0...3 {
                for reply in [false,true] {
                    let name=voiceName(coat:i,reply:reply,variant:v)
                    if i>=8 {precondition(name==petVoices[i-8]+(reply ? "_reply" : ""))}
                    recordings.insert(name)
                }
            }
        }
        precondition(recordings.count==16)
        for name in recordings{
           let sound=try! AVAudioPlayer(contentsOf:Bundle.main.url(forResource:name,withExtension:"wav")!)
           precondition(sound.duration>0.4)
        }
        print("Voice selection and decode 16/16 PASS")
        let audio=try! AVAudioPlayer(contentsOf:url)
        print("Audio: \(audio.duration)s")
        let ctx=CGContext(data:nil,width:1024,height:1280,bitsPerComponent:8,bytesPerRow:4096,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
        ctx.translateBy(x:0,y:1280);ctx.scaleBy(x:1,y:-1)
        for n in 0..<20 {
            let now=10.0*Double(n)
            var args:[Any]=[now,100,100,0,0,0,false,25,136,n%colors.count,600,600,600,600,n,false]
            _=painter.frame(args)!
            args[0]=now+0.16;args[14] = -1
            let frame=painter.frame(args)!
            precondition(frame.index==n && frame.data.allSatisfy{$0.isFinite})
            ctx.saveGState();ctx.translateBy(x:Double(n%4)*256+80,y:Double(n/4)*256+140)
            frame.draw(ctx,size:136,marker:true);ctx.restoreGState()
        }
        let png=NSBitmapImageRep(cgImage:ctx.makeImage()!).representation(using:.png,properties:[:])!
        try! png.write(to:URL(fileURLWithPath:FileManager.default.currentDirectoryPath+"/.build/native.png"))
        print("Native render 20/20 PASS")
        NSApp.terminate(nil)
    }
}
let app=NSApplication.shared
app.setActivationPolicy(.accessory)
let controller=Controller()
app.delegate=controller
app.run()
