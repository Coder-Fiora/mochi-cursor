#include "system.h"
#include "verify.h"

int WINAPI wWinMain(HINSTANCE instance,HINSTANCE,PWSTR args,int) {
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    ULONG_PTR token=0;
    Gdiplus::GdiplusStartupInput gdip;
    if(Gdiplus::GdiplusStartup(&token,&gdip,nullptr)!=Gdiplus::Ok) return 1;
    WNDCLASSW wc{};
    wc.hInstance=instance;wc.lpfnWndProc=DefWindowProcW;wc.lpszClassName=L"Mochi.Check";
    RegisterClassW(&wc);
    HWND window=CreateWindowExW(WS_EX_LAYERED|WS_EX_TRANSPARENT|WS_EX_NOACTIVATE|WS_EX_TOOLWINDOW,
        wc.lpszClassName,L"Mochi",WS_POPUP,0,0,1,1,nullptr,nullptr,instance,nullptr);
    bool ok=window && mochi::verify(window);
    DestroyWindow(window);
    Gdiplus::GdiplusShutdown(token);
    return ok?0:1;
}
