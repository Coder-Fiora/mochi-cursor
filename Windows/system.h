#pragma once
#include "settings.h"
#include <mmdeviceapi.h>
#include <endpointvolume.h>
#include <mmsystem.h>
#include <shellscalingapi.h>
#include <dwmapi.h>

namespace mochi {
// Read the default output only. No microphone, mixer writes or media key interception.
class Speaker {
    IMMDeviceEnumerator *devices=nullptr;
    IAudioEndpointVolume *endpoint=nullptr;
    std::wstring current;
    float scalar=0;
    BOOL mute=FALSE;
    bool valid=false;
    ULONGLONG nextDevice=0,nextLevel=0;
    void clear() {
        if(endpoint)endpoint->Release();
        endpoint=nullptr;current.clear();valid=false;
    }
    void bind() {
        if(!devices && FAILED(CoCreateInstance(__uuidof(MMDeviceEnumerator),nullptr,CLSCTX_INPROC_SERVER,IID_PPV_ARGS(&devices))))return;
        IMMDevice *d=nullptr;
        if(FAILED(devices->GetDefaultAudioEndpoint(eRender,eMultimedia,&d))) {clear();return;}
        LPWSTR id=nullptr;
        if(SUCCEEDED(d->GetId(&id))) {
            if(current!=id||!endpoint) {
                clear();
                if(SUCCEEDED(d->Activate(__uuidof(IAudioEndpointVolume),CLSCTX_INPROC_SERVER,nullptr,(void**)&endpoint)))current=id;
            }
            CoTaskMemFree(id);
        }
        d->Release();
    }
public:
    ~Speaker(){clear();if(devices)devices->Release();}
    void reset(){valid=false;nextLevel=nextDevice=0;}
    bool poll(ULONGLONG ms) {
        if(ms<nextLevel)return false;
        nextLevel=ms+120;
        if(ms>=nextDevice){nextDevice=ms+2500;bind();}
        if(!endpoint)return false;
        float level=0;BOOL muted=FALSE;
        if(FAILED(endpoint->GetMasterVolumeLevelScalar(&level))||FAILED(endpoint->GetMute(&muted))) {
            clear();return false;
        }
        bool changed=valid && (std::abs(level-scalar)>0.0001f||mute!=muted);
        valid=true;mute=muted;scalar=level;
        return changed;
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
    if(!dot || !SetSystemCursor(dot,32512)) {DestroyCursor(original);return 2;}
    SetEvent(GetStdHandle(STD_OUTPUT_HANDLE));
    ReadFile(read,&command,1,&n,nullptr);
    if(!SetSystemCursor(original,32512))
        SystemParametersInfoW(SPI_SETCURSORS,0,nullptr,0);
    return 0;
}
class CursorDot {
    HANDLE writer=nullptr,process=nullptr;
public:
    ~CursorDot(){stop();}
    void stop() {
        if(writer){CloseHandle(writer);writer=nullptr;}
        if(process){WaitForSingleObject(process,1500);CloseHandle(process);process=nullptr;}
    }
    bool start() {
        if(process)return WaitForSingleObject(process,0)==WAIT_TIMEOUT;
        SECURITY_ATTRIBUTES sa{sizeof(sa),nullptr,TRUE};
        HANDLE read=nullptr;
        if(!CreatePipe(&read,&writer,&sa,0))return false;
        HANDLE ready=CreateEventW(&sa,TRUE,FALSE,nullptr);
        if(!ready || !SetHandleInformation(writer,HANDLE_FLAG_INHERIT,0)) {
            CloseHandle(read);if(ready)CloseHandle(ready);stop();return false;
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
        if(!ok)stop();
        return ok;
    }
};
}
