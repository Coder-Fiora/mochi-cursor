#include "system.h"
#include "verify.h"
#include "voice.h"
#include "wake.h"
#include <wtsapi32.h>
#include <cwchar>

namespace mochi {
constexpr auto className=L"MochiCursor.Controller.1";
constexpr UINT trayMessage=WM_APP+1, reopenMessage=WM_APP+2, redrawMessage=WM_APP+3;
constexpr DWORD overlayStyle=WS_EX_LAYERED|WS_EX_TOPMOST|WS_EX_TRANSPARENT|WS_EX_NOACTIVATE|WS_EX_TOOLWINDOW;

inline double seconds() {
    static const double frequency=[](){LARGE_INTEGER n;QueryPerformanceFrequency(&n);return double(n.QuadPart);}();
    LARGE_INTEGER now;QueryPerformanceCounter(&now);return now.QuadPart/frequency;
}
inline HWND makeOverlay(HINSTANCE instance) {
    return CreateWindowExW(overlayStyle,L"STATIC",L"Mochi Cursor",WS_POPUP,0,0,1,1,nullptr,nullptr,instance,nullptr);
}
inline void warn(const wchar_t *body) {
    MessageBoxW(nullptr,body,L"Mochi Cursor · 麻薯猫",MB_OK|MB_ICONWARNING|MB_SETFOREGROUND);
}
class Desktop {
    HINSTANCE instance=GetModuleHandleW(nullptr);
    HWND host=nullptr,overlay=nullptr;
    NOTIFYICONDATAW tray{};
    UINT taskbarCreated=RegisterWindowMessageW(L"TaskbarCreated");
    Painter painter;
    Overlay canvas;
    Settings settings;
    CursorDot dot;
    Speaker speaker;
    std::string playingWave; // SND_MEMORY must outlive asynchronous playback.
    Input input;
    HMONITOR monitor=nullptr;
    MONITORINFO info{sizeof(info)};
    POINT last{};
    double logicalX=0,logicalY=0;
    bool hasLogical=false,displayResetPending=false;
    float scale=1;
    int lastAction=-1,renderFailures=0,trayRetries=0;
    WakeState wakeState;
    bool paused=false,menuOpen=false,shown=false,hiddenState=true;
    bool useDot=false,hotkey=false,queued=false,blocked=false,registered=false,saveWarned=false;
    bool timerFailed=false,wtsRegistered=false;
    double nextDraw=0,nextMove=0,lastDraw=0,nextCheck=0,lastMove=0,lastSound=-1;
    int timerPeriod=0;
    void rate(int ms) {
        if(timerPeriod==ms && (!ms || !timerFailed))return;
        if(timerPeriod)KillTimer(host,1);
        timerPeriod=ms;
        timerFailed=false;
        if(ms && !SetTimer(host,1,ms,nullptr)){timerPeriod=0;timerFailed=true;}
    }
    bool inactive()const {return paused||wakeState.sleeping()||menuOpen;}
    static int pressedButtons() {
        return (GetAsyncKeyState(VK_LBUTTON)&0x8000?1:0) |
               (GetAsyncKeyState(VK_RBUTTON)&0x8000?2:0) |
               (GetAsyncKeyState(VK_MBUTTON)&0x8000?4:0);
    }
    void stopSound() {
        PlaySoundW(nullptr,nullptr,0);
        playingWave.clear();
        lastSound=-1;
    }
    void setSleeping(WakeState::Reason reason,bool asleep) {
        if(!wakeState.update(reason,asleep,asleep?0:pressedButtons()))return;
        if(asleep)stopSound();
        sync();
    }
    void hide() {
        if(shown)ShowWindow(overlay,SW_HIDE);
        if(!hiddenState || shown) {
            dot.stop(0);canvas.clearCycle();painter.reset();
            speaker.setPaused(true);
            hiddenState=true;
        }
        shown=false;hasLogical=false;lastAction=-1;
        input.down=input.buttons=input.wheel=0;
        input.volume=false;input.manual=-1;
    }
    void updateTray(bool create=false) {
        wcscpy_s(tray.szTip,paused?L"麻薯猫 · 已暂停 · 左键继续，右键设置":L"麻薯猫 · 左键暂停，右键设置");
        if(create) registered=Shell_NotifyIconW(NIM_ADD,&tray)!=FALSE;
        else if(registered)Shell_NotifyIconW(NIM_MODIFY,&tray);
    }
    void sound(int cue) {
        if(wakeState.sleeping()||!settings.enabled(Sound)||!settings.soundVolume()||(cue==2&&!settings.enabled(Purr)))return;
        double now=seconds();
        if(now-lastSound<0.27)return;
        int n=settings.get(9);
        if(n==3)n=int(GetTickCount64()%3);
        const int coat=settings.get(0);
        const bool reply=cue==2||cue==3||cue==5;
        auto wav=resource(voiceResource(coat,reply,n),L"WAVE");
        if(!painter.voiceMix(cue,coat,n,wav,settings.soundVolume()))return;
        PlaySoundW(nullptr,nullptr,0);
        playingWave.swap(wav);
        if(PlaySoundW(reinterpret_cast<LPCWSTR>(playingWave.data()),nullptr,SND_MEMORY|SND_ASYNC|SND_NODEFAULT))
            lastSound=now;
        else playingWave.clear();
    }
    void sync() {
        settings.apply(input);canvas.clearCycle();
        nextDraw=nextCheck=0;monitor=nullptr;
        updateTray();
        if(inactive()){hide();rate(0);}
        else {rate(16);tick();}
    }
    void command(int id) {
        if(id==Quit){DestroyWindow(host);return;}
        if(id==Pause)paused=!paused;
        if(id==Playground && !openPlayground())warn(L"无法打开离线游乐场。请检查默认浏览器设置。");
        if(id==Login && !toggleLogin())warn(L"无法修改当前用户的登录启动项。");
        if(id==Dot)useDot=!useDot;
        const int previousCoat=settings.get(0);
        const int previousVolume=settings.soundVolume();
        if(id==Reset){settings=Settings();useDot=false;}
        if(id==About) {
            MessageBoxW(host,L"左键托盘猫头暂停或继续，右键可装扮小猫。\n"
                L"左键、右键和中键分别伸爪，左键拖动提起宠物，双击或滚轮打滚，快速晃动会转晕，调节音量时宠物会叫。\n\n"
                L"红点只替换普通箭头，暂停和退出会恢复。游乐场在浏览器中离线运行，偏好独立保存。\n"
                L"快捷键 Ctrl + Alt + Shift + M（若未被其他程序占用）。\n\n"
                L"Mochi Cursor · MIT · 含 QuickJS-ng，详见 LICENSE.txt。",
                L"麻薯猫 1.3.2",MB_OK|MB_ICONINFORMATION);
        }
        int pendingDemo=-1;
        if(id>=Demo && id<Demo+20){paused=false;pendingDemo=id-Demo;}
        if(id>=Sound&&id<=Fullscreen) settings.options[10+id-Sound].value^=1;
        if(id>=Choice&&id<Choice+int(settings.options.size())*choiceStride) {
            int n=(id-Choice)/choiceStride,v=(id-Choice)%choiceStride;
            if(!(n==9 && settings.get(0)>=8) && v<int(settings.options[n].labels.size()))settings.options[n].value=v;
            if(n==9)sound(1);
        }
        if((id==Pause || pendingDemo>=0) && !paused) {
            renderFailures=0;
            if(!painter.ready() && !painter.init()) {
                paused=true;
                warn(L"动画引擎不可用，保持暂停状态。");
            }
        }
        if(previousCoat!=settings.get(0)||previousVolume!=settings.soundVolume()||!settings.enabled(Sound)||
           (id==Pause&&paused)||(id==Purr&&!settings.enabled(Purr))){
            stopSound();
        }
        if(id==Reset || id>=Choice || (id>=Sound&&id<=Fullscreen)) {
            if(!settings.save() && !saveWarned) {
                saveWarned=true;
                warn(L"无法将偏好写入注册表，当前设置仅在本次运行有效。");
            }
        }
        if(!paused && pendingDemo>=0)input.manual=pendingDemo;
        sync();
    }
    void showMenu() {
        if(menuOpen||wakeState.sleeping())return;
        menuOpen=true;hide();rate(0);
        auto m=settings.menu(paused,useDot,hotkey);
        POINT p{};GetCursorPos(&p);SetForegroundWindow(host);
        int cmd=TrackPopupMenuEx(m,TPM_RETURNCMD|TPM_RIGHTBUTTON|TPM_NONOTIFY,p.x,p.y,host,nullptr);
        PostMessageW(host,WM_NULL,0,0);
        DestroyMenu(m);
        menuOpen=false;
        command(cmd);
    }
    void onMouse(HRAWINPUT handle) {
        if(inactive()||blocked)return;
        RAWINPUT raw{};UINT bytes=sizeof(raw);
        if(GetRawInputData(handle,RID_INPUT,&raw,&bytes,sizeof(RAWINPUTHEADER))==UINT(-1)
            || raw.header.dwType!=RIM_TYPEMOUSE || !rawButtons(input,raw.data.mouse))return;
        // Mouse reports may arrive at thousands of Hz. Coalesce until the next UI update.
        bool idleWake=(timerFailed || timerPeriod==0 || timerPeriod>=100);
        bool urgentWheel=input.wheel!=0 && lastAction!=15;
        if(!queued && (idleWake || input.down || urgentWheel)) {
            queued=PostMessageW(host,redrawMessage,0,0)!=FALSE;
        }
    }
    void tick() {
        if(inactive())return;
        const double now=seconds();
        POINT pos{};
        // Virtual desktops may set CURSOR_SUPPRESSED even when the pointer
        // position is accessible. Session lock and fullscreen have their own gates.
        if(!GetCursorPos(&pos)) {hide();rate(220);return;}
        HMONITOR screen=MonitorFromPoint(pos,MONITOR_DEFAULTTONEAREST);
        if(screen!=monitor) {
            if(!GetMonitorInfoW(screen,&info)){hide();rate(220);return;}
            bool jump=displayResetPending || (hasLogical && (std::abs(pos.x-last.x)>800 || std::abs(pos.y-last.y)>800));
            monitor=screen;scale=monitorScale(screen);canvas.clearCycle();
            displayResetPending=false;
            if(jump){hasLogical=false;painter.reset();}
            nextDraw=nextCheck=0;
        }
        if(now>=nextCheck) {
            blocked=settings.enabled(Fullscreen)&&coversScreen(GetForegroundWindow(),info.rcMonitor);
            nextCheck=now+0.35;
        }
        if(blocked){hide();rate(250);return;}
        if(hiddenState) {
            hiddenState=false;
            speaker.setPaused(false);
        }
        if(shown && useDot && !dot.isAlive()) {
            dot.stop(0);
            SystemParametersInfoW(SPI_SETCURSORS,0,nullptr,0);
            useDot=false;
        }
        bool wasActive=(now-lastMove<0.14);
        bool moved=!shown||pos.x!=last.x||pos.y!=last.y;
        if(moved)lastMove=now;
        if(!hasLogical) {
            logicalX=pos.x/double(scale);
            logicalY=pos.y/double(scale);
            hasLogical=true;
        } else if(moved) {
            logicalX+=(pos.x-last.x)/double(scale);
            logicalY+=(pos.y-last.y)/double(scale);
        }
        last=pos;
        int buttons=wakeState.sample(pressedButtons(),input.down);
        bool changed=buttons!=input.buttons;
        input.buttons=buttons;
        input.volume|=speaker.poll(GetTickCount64());
        bool active=now-lastMove<0.14;
        bool eco=settings.enabled(Energy);
        if(active)rate(eco?22:15);
        bool discrete=changed||input.down||(input.wheel!=0 && lastAction!=15)||input.volume||input.manual>=0;
        if(moved||buttons||discrete)canvas.clearCycle();
        bool wake=moved && !wasActive;
        auto& r=info.rcMonitor;
        // Translation alone reuses the previous offset, which may now put
        // a paw outside the monitor. Resample the pose on these moves.
        const double margin=(input.size*(.8+.56*std::max(1.,input.distance/100.))+4)*scale;
        const bool edge=moved && std::min({pos.x-r.left,r.right-pos.x,pos.y-r.top,r.bottom-pos.y})<=margin;
        if(shown && !discrete && !edge && (now<nextDraw || now-lastDraw<0.009) && !wake) {
            if(moved && now>=nextMove) {
                canvas.move(overlay,pos);
                nextMove=now+(eco?0.022:0.008);
            }
            return;
        }
        if(canvas.ready() && canvas.replay(overlay,pos)) {
            lastDraw=now;nextDraw=now+(eco?0.43:0.28);
            return;
        }
        input.t=now;
        input.x=logicalX;input.y=logicalY;
        input.left=(pos.x-r.left)/scale;input.top=(pos.y-r.top)/scale;
        input.right=(r.right-pos.x)/scale;input.bottom=(r.bottom-pos.y)/scale;
        bool sampled=painter.sample(input);
        if(!sampled && renderFailures<1) {
            renderFailures++;
            if(painter.init())sampled=painter.sample(input);
        }
        bool ok=sampled && canvas.display(overlay,painter,input,pos,scale);
        if(!ok) {
            hide();paused=true;rate(0);updateTray();
            warn(L"绘制小猫失败，已暂停。请重新打开 Mochi。");
            return;
        }
        renderFailures=0;
        if(!shown) {
            ShowWindow(overlay,SW_SHOWNOACTIVATE);
            SetWindowPos(overlay,HWND_TOPMOST,0,0,0,0,SWP_NOSIZE|SWP_NOMOVE|SWP_NOACTIVATE);
            shown=true;
            if(useDot && !dot.start()) {
                useDot=false;
                warn(L"红点模式不可用，保留系统箭头。");
            }
        }
        int id=painter.action();
        if(int cue=painter.sound())sound(cue);
        lastAction=id;
        input.down=input.wheel=0;input.volume=false;input.manual=-1;
        bool asleep=painter.quiet()==2 && !active;
        if(asleep)canvas.capture(eco);else canvas.clearCycle();
        int interval=active?(eco?50:30):asleep?(eco?450:300):
            painter.quiet()?(eco?230:150):id>=16?(eco?85:60):(eco?55:32);
        lastDraw=now;nextDraw=now+interval*0.00096;nextMove=now+(eco?0.022:0.008);
        if(!active)rate(asleep?150:std::min(interval,160));
    }
    static LRESULT CALLBACK dispatch(HWND w,UINT msg,WPARAM wp,LPARAM lp) {
        if(msg==WM_NCCREATE) {
            auto self=static_cast<Desktop*>(reinterpret_cast<CREATESTRUCTW*>(lp)->lpCreateParams);
            self->host=w;SetWindowLongPtrW(w,GWLP_USERDATA,LONG_PTR(self));
        }
        auto self=reinterpret_cast<Desktop*>(GetWindowLongPtrW(w,GWLP_USERDATA));
        if(self&&self->overlay)return self->handle(msg,wp,lp);
        return DefWindowProcW(w,msg,wp,lp);
    }
    LRESULT handle(UINT msg,WPARAM wp,LPARAM lp) {
        if(taskbarCreated && msg==taskbarCreated){
            trayRetries=0;
            updateTray(true);
            if(!registered)SetTimer(host,2,1000,nullptr);
            return 0;
        }
        switch(msg) {
        case WM_INPUT:onMouse(HRAWINPUT(lp));break;
        case WM_TIMER:
            if(wp==1)tick();
            if(wp==2) {
                updateTray(true);
                if(registered || ++trayRetries>=5)KillTimer(host,2);
            }
            return 0;
        case redrawMessage:queued=false;tick();return 0;
        case WM_DISPLAYCHANGE:displayResetPending=true;monitor=nullptr;nextCheck=0;return 0;
        case WM_DPICHANGED:monitor=nullptr;nextCheck=0;return 0;
        case WM_HOTKEY:if(wp==1&&!menuOpen)command(Pause);return 0;
        case trayMessage:
            if(lp==WM_LBUTTONUP && !menuOpen)command(Pause);
            if(lp==WM_RBUTTONUP || lp==WM_CONTEXTMENU || lp==NIN_KEYSELECT)showMenu();
            return 0;
        case reopenMessage:showMenu();return 0;
        case WM_WTSSESSION_CHANGE:
            if(wp==WTS_SESSION_LOCK||wp==WTS_SESSION_UNLOCK)setSleeping(WakeState::Lock,wp==WTS_SESSION_LOCK);
            return 0;
        case WM_POWERBROADCAST:
            if(wp==PBT_APMSUSPEND||wp==PBT_APMRESUMEAUTOMATIC||wp==PBT_APMRESUMESUSPEND) {
                setSleeping(WakeState::System,wp==PBT_APMSUSPEND);
            }
            return TRUE;
        case WM_QUERYENDSESSION:hide();return TRUE;
        case WM_ENDSESSION:if(!wp)sync();return 0;
        case WM_DESTROY:
            KillTimer(host,2);rate(0);hide();speaker.stop();
            Shell_NotifyIconW(NIM_DELETE,&tray);
            if(wtsRegistered)WTSUnRegisterSessionNotification(host);
            if(hotkey)UnregisterHotKey(host,1);
            DestroyWindow(overlay);overlay=nullptr;
            PlaySoundW(nullptr,nullptr,0);
            PostQuitMessage(0);return 0;
        }
        return DefWindowProcW(host,msg,wp,lp);
    }
public:
    int run(bool startup) {
        settings.load();
        if(!painter.init()){warn(L"动画引擎初始化失败。");return 2;}
        WNDCLASSW wc{};
        wc.hInstance=instance;wc.lpfnWndProc=dispatch;wc.lpszClassName=className;
        wc.hIcon=LoadIconW(instance,MAKEINTRESOURCEW(1));
        if(!RegisterClassW(&wc))return 3;
        host=CreateWindowExW(WS_EX_TOOLWINDOW,className,L"Mochi Cursor",WS_POPUP,
            0,0,0,0,nullptr,nullptr,instance,this);
        overlay=makeOverlay(instance);
        if(!host||!overlay){warn(L"无法创建桌面浮窗。");return 4;}
        tray.cbSize=sizeof(tray);tray.hWnd=host;tray.uID=1;
        tray.uFlags=NIF_MESSAGE|NIF_ICON|NIF_TIP;
        tray.uCallbackMessage=trayMessage;tray.hIcon=wc.hIcon;
        updateTray(true);
        if(!registered){warn(L"无法添加托盘图标，请确认资源管理器正在运行。");DestroyWindow(host);return 5;}
        RAWINPUTDEVICE mouse{1,2,RIDEV_INPUTSINK,host};
        if(!RegisterRawInputDevices(&mouse,1,sizeof(mouse))) {
            warn(L"无法接收鼠标滚轮事件，其他跟随和按键仍可使用。");
        }
        wtsRegistered=WTSRegisterSessionNotification(host,NOTIFY_FOR_THIS_SESSION)!=FALSE;
        hotkey=RegisterHotKey(host,1,MOD_CONTROL|MOD_ALT|MOD_SHIFT|MOD_NOREPEAT,'M')!=FALSE;
        sync();
        if(!startup) {
            tray.uFlags|=NIF_INFO;
            wcscpy_s(tray.szInfoTitle,L"麻薯猫已启动");
            wcscpy_s(tray.szInfo,L"左键托盘猫头可暂停，右键可以换装、打开游乐场或退出。");
            tray.dwInfoFlags=NIIF_INFO;
            Shell_NotifyIconW(NIM_MODIFY,&tray);
            tray.uFlags&=~NIF_INFO;
        }
        MSG msg{};
        while(GetMessageW(&msg,nullptr,0,0)>0){TranslateMessage(&msg);DispatchMessageW(&msg);}
        return 0;
    }
};
}

int WINAPI wWinMain(HINSTANCE instance,HINSTANCE,PWSTR args,int) {
    using namespace mochi;
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    if(!wcscmp(args,L"--dot-helper"))return guardDot();
    bool testing=!wcscmp(args,L"--verify");
    HANDLE mutex=nullptr;
    if(!testing) {
        mutex=CreateMutexW(nullptr,FALSE,L"Local\\MochiCursor.Desktop.1");
        if(!mutex||GetLastError()==ERROR_ALREADY_EXISTS) {
            if(auto existing=FindWindowW(className,nullptr))PostMessageW(existing,reopenMessage,0,0);
            if(mutex)CloseHandle(mutex);
            return 0;
        }
    }
    HRESULT com=CoInitializeEx(nullptr,COINIT_APARTMENTTHREADED);
    ULONG_PTR token=0;
    Gdiplus::GdiplusStartupInput gdip;
    if(Gdiplus::GdiplusStartup(&token,&gdip,nullptr)!=Gdiplus::Ok)return 1;
    int result=0;
    if(testing) {
        HWND w=makeOverlay(instance);
        result=w&&verify(w)?0:1;
        if(w)DestroyWindow(w);
    } else {
        Desktop core;
        result=core.run(!wcscmp(args,L"--startup"));
    }
    Gdiplus::GdiplusShutdown(token);
    if(SUCCEEDED(com))CoUninitialize();
    if(mutex)CloseHandle(mutex);
    return result;
}
