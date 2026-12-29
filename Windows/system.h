#pragma once
#include "settings.h"
#include <atomic>
#include <mmdeviceapi.h>
#include <endpointvolume.h>
#include <mmsystem.h>
#include <shellscalingapi.h>
#include <dwmapi.h>

namespace mochi {
// Read the default output only on a dedicated MTA worker thread owning shared state
// via std::shared_ptr so COM/MMDevice calls never block UI or UAF on timeout exit.
class Speaker {
    struct SharedState {
        HANDLE stopEvent=nullptr;
        std::atomic<bool> stopRequested{false};
        std::atomic<bool> paused{false};
        std::atomic<uint64_t> generation{1};
        std::atomic<uint64_t> changedGen{0};
        SharedState() { stopEvent=CreateEventW(nullptr,TRUE,FALSE,nullptr); }
        ~SharedState() { if(stopEvent){CloseHandle(stopEvent);stopEvent=nullptr;} }
    };
    HANDLE worker=nullptr;
    std::shared_ptr<SharedState> state;

    struct WorkerState {
        IMMDeviceEnumerator *devices=nullptr;
        IAudioEndpointVolume *endpoint=nullptr;
        std::wstring current;
        float scalar=0;
        BOOL mute=FALSE;
        bool valid=false;
        ULONGLONG nextDevice=0;
        int offlineStreak=0;
        void clear() {
            if(endpoint)endpoint->Release();
            endpoint=nullptr;current.clear();valid=false;
        }
        void releaseAll() {
            clear();
            if(devices){devices->Release();devices=nullptr;}
        }
        void bind(ULONGLONG now) {
            if(!devices && FAILED(CoCreateInstance(__uuidof(MMDeviceEnumerator),nullptr,CLSCTX_INPROC_SERVER,IID_PPV_ARGS(&devices)))) {
                offlineStreak=std::min(offlineStreak+1,4);
                nextDevice=now+(2500ULL<<std::min(offlineStreak,3));
                return;
            }
            IMMDevice *d=nullptr;
            if(FAILED(devices->GetDefaultAudioEndpoint(eRender,eMultimedia,&d))) {
                clear();
                offlineStreak=std::min(offlineStreak+1,4);
                nextDevice=now+(2500ULL<<std::min(offlineStreak,3));
                return;
            }
            LPWSTR id=nullptr;
            if(SUCCEEDED(d->GetId(&id))) {
                if(current!=id||!endpoint) {
                    clear();
                    if(SUCCEEDED(d->Activate(__uuidof(IAudioEndpointVolume),CLSCTX_INPROC_SERVER,nullptr,(void**)&endpoint))) {
                        current=id;
                        offlineStreak=0;
                    }
                } else {
                    offlineStreak=0;
                }
                CoTaskMemFree(id);
            } else {
                clear();
            }
            d->Release();
            nextDevice=now+(endpoint?2500ULL:(2500ULL<<std::min(offlineStreak,3)));
        }
    };

    static DWORD WINAPI threadProc(LPVOID param) {
        std::unique_ptr<std::shared_ptr<SharedState>> holder(static_cast<std::shared_ptr<SharedState>*>(param));
        auto shared=*holder;
        holder.reset();
        if(!shared || !shared->stopEvent)return 0;
        HRESULT com=CoInitializeEx(nullptr,COINIT_MULTITHREADED);
        if(FAILED(com) && com!=RPC_E_CHANGED_MODE)return 0;
        WorkerState st;
        uint64_t seenGen=shared->generation.load(std::memory_order_acquire);
        for(;;) {
            bool isPaused=shared->paused.load(std::memory_order_acquire);
            DWORD waitMs=isPaused?400:(st.endpoint?120:std::min<DWORD>(4000,DWORD(1000<<(std::min(st.offlineStreak,2)))));
            DWORD wr=WaitForSingleObject(shared->stopEvent,waitMs);
            if(wr==WAIT_OBJECT_0 || wr!=WAIT_TIMEOUT)break;
            if(shared->stopRequested.load(std::memory_order_acquire))break;
            if(shared->paused.load(std::memory_order_acquire)) {
                st.valid=false;
                continue;
            }
            uint64_t gen=shared->generation.load(std::memory_order_acquire);
            if(gen!=seenGen) {
                seenGen=gen;
                st.valid=false;
                st.nextDevice=0;
                st.offlineStreak=0;
            }
            ULONGLONG now=GetTickCount64();
            if(now>=st.nextDevice)st.bind(now);
            if(shared->stopRequested.load(std::memory_order_acquire))break;
            if(shared->paused.load(std::memory_order_acquire)||shared->generation.load(std::memory_order_acquire)!=gen) {
                st.valid=false;
                continue;
            }
            if(!st.endpoint)continue;
            float level=0;BOOL muted=FALSE;
            if(FAILED(st.endpoint->GetMasterVolumeLevelScalar(&level))||FAILED(st.endpoint->GetMute(&muted))) {
                st.clear();
                st.nextDevice=now+1000;
                continue;
            }
            if(shared->stopRequested.load(std::memory_order_acquire))break;
            if(shared->paused.load(std::memory_order_acquire)||shared->generation.load(std::memory_order_acquire)!=gen) {
                st.valid=false;
                continue;
            }
            bool changed=st.valid && (std::abs(level-st.scalar)>0.0001f||st.mute!=muted);
            st.valid=true;st.mute=muted;st.scalar=level;
            if(changed)shared->changedGen.store(gen,std::memory_order_release);
        }
        st.releaseAll();
        if(SUCCEEDED(com))CoUninitialize();
        return 0;
    }
public:
    Speaker() = default;
    ~Speaker(){stop();}
    void start() {
        if(worker)return;
        auto next=std::make_shared<SharedState>();
        if(!next->stopEvent)return;
        auto *arg=new std::shared_ptr<SharedState>(next);
        worker=CreateThread(nullptr,0,threadProc,arg,0,nullptr);
        if(!worker){delete arg;return;}
        state=std::move(next);
    }
    void stop() {
        if(state) {
            state->stopRequested.store(true,std::memory_order_release);
            if(state->stopEvent)SetEvent(state->stopEvent);
        }
        if(worker) {
            WaitForSingleObject(worker,1500);
            CloseHandle(worker);
            worker=nullptr;
        }
        state.reset();
    }
    void setPaused(bool p) {
        if(!state)return;
        state->paused.store(p,std::memory_order_release);
        state->changedGen.store(0,std::memory_order_release);
        state->generation.fetch_add(1,std::memory_order_acq_rel);
    }
    void reset() {
        if(!state)return;
        state->changedGen.store(0,std::memory_order_release);
        state->generation.fetch_add(1,std::memory_order_acq_rel);
    }
    bool poll(ULONGLONG) {
        if(!worker)start();
        if(!state || state->paused.load(std::memory_order_acquire))return false;
        uint64_t cur=state->generation.load(std::memory_order_acquire);
        return state->changedGen.exchange(0,std::memory_order_acq_rel)==cur;
    }
};

inline bool coversScreen(HWND h,RECT display) {
    if(!h || h==GetDesktopWindow() || h==GetShellWindow() || IsIconic(h))return false;
    wchar_t name[80]{};
    GetClassNameW(h,name,80);
    for(auto shell:{L"Progman",L"WorkerW",L"Shell_TrayWnd",L"Shell_SecondaryTrayWnd"})
        if(!wcscmp(name,shell))return false;
    RECT r{};
    if(FAILED(DwmGetWindowAttribute(h,DWMWA_EXTENDED_FRAME_BOUNDS,&r,sizeof(r))) && !GetWindowRect(h,&r))return false;
    return r.left<=display.left+1 && r.top<=display.top+1 &&
           r.right>=display.right-1 && r.bottom>=display.bottom-1;
}
inline float monitorScale(HMONITOR m) {
    UINT dx=96,dy=96;
    if(FAILED(GetDpiForMonitor(m,MDT_EFFECTIVE_DPI,&dx,&dy)))return 1;
    return std::clamp(dx/96.f,1.f,5.f);
}
inline bool rawButtons(Input& input,const RAWMOUSE& m) {
    USHORT f=m.usButtonFlags;
    if(f&RI_MOUSE_LEFT_BUTTON_DOWN)input.down|=1;
    if(f&RI_MOUSE_RIGHT_BUTTON_DOWN)input.down|=2;
    if(f&RI_MOUSE_MIDDLE_BUTTON_DOWN)input.down|=4;
    if((f&(RI_MOUSE_WHEEL|RI_MOUSE_HWHEEL)) && m.usButtonData)
        input.wheel=SHORT(m.usButtonData)>0?1:-1;
    return f!=0 || m.lLastX!=0 || m.lLastY!=0 || (m.usFlags&MOUSE_MOVE_ABSOLUTE);
}

// The optional replacement stays visible and changes only OCR_NORMAL. A separate
// instance owns it until the pipe closes, even if the parent stops unexpectedly.
inline HCURSOR makeDot() {
    int w=GetSystemMetrics(SM_CXCURSOR),h=GetSystemMetrics(SM_CYCURSOR);
    if(w<16||h<16)return nullptr;
    BITMAPINFO info{};
    info.bmiHeader={sizeof(BITMAPINFOHEADER),w,-h,1,32,BI_RGB};
    void *bits=nullptr;
    HBITMAP color=CreateDIBSection(nullptr,&info,DIB_RGB_COLORS,&bits,nullptr,0);
    if(!color)return nullptr;
    int cx=w/2,cy=h/2;
    float radius=std::max(4.f,w*0.14f);
    for(int y=0;y<h;y++)for(int x=0;x<w;x++) {
        float d=std::hypot(float(x-cx),float(y-cy));
        ((DWORD*)bits)[y*w+x]=d<radius*.7f?0xffff3047:d<radius?0xffffffff:d<radius+1?0xff574249:0;
    }
    std::vector<BYTE> zeros(((w+15)/16)*2*h,0);
    HBITMAP mask=CreateBitmap(w,h,1,1,zeros.data());
    ICONINFO icon{FALSE,DWORD(cx),DWORD(cy),mask,color};
    HCURSOR result=mask?CreateIconIndirect(&icon):nullptr;
    if(mask)DeleteObject(mask);
    DeleteObject(color);
    return result;
}
inline int guardDot() {
    HANDLE read=GetStdHandle(STD_INPUT_HANDLE);
    if(!read || GetFileType(read)!=FILE_TYPE_PIPE)return 1;
    char command=0;DWORD n=0;
    if(!ReadFile(read,&command,1,&n,nullptr)||n!=1||command!='D')return 1;
    auto normal=LoadCursorW(nullptr,IDC_ARROW);
    HCURSOR original=normal?CopyIcon(normal):nullptr;
    if(!original)return 1;
    auto dot=makeDot();
    if(!dot || !SetSystemCursor(dot,32512)) {
        if(dot)DestroyCursor(dot);
        DestroyCursor(original);
        return 2;
    }
    SetEvent(GetStdHandle(STD_OUTPUT_HANDLE));
    ReadFile(read,&command,1,&n,nullptr);
    if(!SetSystemCursor(original,32512))
        SystemParametersInfoW(SPI_SETCURSORS,0,nullptr,0);
    return 0;
}
class CursorDot {
    HANDLE writer=nullptr,process=nullptr,closing=nullptr;
    void reapClosing(DWORD timeoutMs) {
        if(!closing)return;
        if(WaitForSingleObject(closing,timeoutMs)==WAIT_OBJECT_0) {
            CloseHandle(closing);closing=nullptr;
        }
    }
public:
    ~CursorDot(){stop(1500);reapClosing(1500);if(closing){CloseHandle(closing);closing=nullptr;}}
    bool isAlive() const {
        return process && WaitForSingleObject(process,0)==WAIT_TIMEOUT;
    }
    void stop(DWORD waitMs=0) {
        reapClosing(0);
        if(writer){CloseHandle(writer);writer=nullptr;}
        if(process) {
            if(WaitForSingleObject(process,waitMs)==WAIT_OBJECT_0) {
                CloseHandle(process);process=nullptr;
            } else {
                if(closing){CloseHandle(closing);}
                closing=process;process=nullptr;
            }
        }
    }
    bool start() {
        reapClosing(200);
        if(closing)return false;
        if(process) {
            if(isAlive())return true;
            stop(0);
        }
        SECURITY_ATTRIBUTES sa{sizeof(sa),nullptr,TRUE};
        HANDLE read=nullptr;
        if(!CreatePipe(&read,&writer,&sa,0))return false;
        HANDLE ready=CreateEventW(&sa,TRUE,FALSE,nullptr);
        if(!ready || !SetHandleInformation(writer,HANDLE_FLAG_INHERIT,0)) {
            CloseHandle(read);if(ready)CloseHandle(ready);stop(0);return false;
        }
        STARTUPINFOW si{};si.cb=sizeof(si);si.dwFlags=STARTF_USESTDHANDLES;
        si.hStdInput=read;si.hStdOutput=ready;si.hStdError=ready;
        PROCESS_INFORMATION pi{};
        auto path=executable(),cmd=L"\""+path+L"\" --dot-helper";
        bool ok=CreateProcessW(path.c_str(),cmd.data(),nullptr,nullptr,TRUE,0,nullptr,nullptr,&si,&pi)!=FALSE;
        CloseHandle(read);
        if(ok) {
            process=pi.hProcess;CloseHandle(pi.hThread);
            HANDLE wait[]={ready,process};
            DWORD n=0;
            ok=WriteFile(writer,"D",1,&n,nullptr) && WaitForMultipleObjects(2,wait,FALSE,3000)==WAIT_OBJECT_0;
        }
        CloseHandle(ready);
        if(!ok)stop(250);
        return ok;
    }
};
}
