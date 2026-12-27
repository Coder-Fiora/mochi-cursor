#pragma once
#include "render.h"
#include <fstream>
namespace mochi {
inline bool verify(HWND window) {
    std::ofstream log("verify.txt");
    Painter painter;
    if (!painter.init()) {log<<"Engine init failed\n";return false;}
    log<<"Embedded QuickJS engine loaded"<<std::endl;
    Input a;
    auto match=[&](int id) {
        if(!painter.sample(a) || painter.action()!=id) {
            log<<"Unexpected clip at t="<<a.t<<", wanted "<<id<<" got "<<painter.action()<<std::endl;
            return false;
        }
        return true;
    };
    a.nap=8;
    if(!match(0)) return false;
    for(int i=0;i<3;i++) {
        a.t+=1;a.buttons=a.down=1<<i;
        if(!match(8+i)) return false;
        a.down=a.buttons=0;a.t+=0.1;
        if(!painter.sample(a))return false;
    }
    a.t+=1;a.wheel=-1;if(!match(15))return false;
    a.t+=1;a.wheel=0;a.volume=true;if(!match(14)||!painter.sound())return false;
    a.t+=9;a.volume=false;if(!match(6))return false;
    a.t+=1;a.x+=5;if(!match(7))return false;
    for(int id=110;id<=113;id++)
        if(resource(id,L"WAVE").substr(0,4)!="RIFF")return false;
    if(resource(102).find("nativeFrame")==std::string::npos||resource(103).empty()) return false;
    log<<"PASS paws, wheel, volume, nap, wake, embedded HTML and WAVs"<<std::endl;
    Bitmap sheet(800,640,PixelFormat32bppPARGB);
    {
        Graphics canvas(&sheet);
        canvas.Clear(Color(255,246,242,232));
        for(int id=0;id<20;id++) {
            a.t+=6;a.manual=id;a.coat=id%8;a.accessory=id%5;
            if(!match(id))return false;
            a.t+=0.18;a.manual=-1;
            if(!match(id) || !painter.draw(canvas,float(id%5*160+80),float(id/5*160+80),1,118,true))return false;
        }
    }
    CLSID png{0x557cf406,0x1a04,0x11d3,{0x9a,0x73,0x00,0x00,0xf8,0x1e,0xf3,0x2e}};
    if(sheet.Save(L"preview.png",&png)!=Ok) return false;
    log<<"PASS GDI+ drawing of all 20 clips"<<std::endl;
    Overlay layer;
    DWORD flags=GetWindowLongW(window,GWL_EXSTYLE);
    DWORD required=WS_EX_TRANSPARENT|WS_EX_NOACTIVATE|WS_EX_LAYERED|WS_EX_TOOLWINDOW;
    if((flags&required)!=required)return false;
    for(float scale:{1.f,1.5f,2.f}) {
        a.t+=0.04;a.left=3;a.top=1;a.size=142;a.distance=160;
        if(!painter.sample(a)||!layer.display(window,painter,a,POINT{-250,90},scale)) {
            log<<"Layer upload failed "<<GetLastError()<<std::endl;
            return false;
        }
    }
    log<<"PASS click-through flags and layered DIB at 100%, 150%, 200%"<<std::endl;
    return true;
}
}
