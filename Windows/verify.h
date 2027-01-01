#pragma once
#include "system.h"
#include "voice.h"
#include <fstream>
namespace mochi {
inline bool verify(HWND window) {
    std::ofstream log("verify.txt");
    Settings prefs;
    Input probe;
    prefs.apply(probe);
    HMENU menu=prefs.menu(false,false,true);
    if(!menu || GetMenuItemCount(menu)<20 || GetMenuItemCount(GetSubMenu(menu,3))!=14 ||
        GetMenuItemCount(GetSubMenu(menu,13))!=20 || probe.size!=68 || probe.nap!=25)return false;
    if(prefs.soundVolume()!=100 || GetMenuItemCount(GetSubMenu(menu,14))!=11 ||
       GetMenuItemID(GetSubMenu(menu,14),5)!=UINT(Choice+Settings::volumeIndex*choiceStride+5))return false;
    for(int n=0;n<10;n++) {
        auto sub=GetSubMenu(menu,3+n);
        for(int j=0;j<GetMenuItemCount(sub);j++)
            if(j>=choiceStride || GetMenuItemID(sub,j)!=UINT(Choice+n*choiceStride+j))return false;
    }
    DestroyMenu(menu);
    for(int n=0;n<3;n++) {
        RAWMOUSE test{};
        test.usButtonFlags=USHORT(1<<(n*2));
        probe.down=0;
        if(!rawButtons(probe,test) || probe.down!=(1<<n))return false;
    }
    RAWMOUSE wheel{};
    for(int sign:{-1,1}) {
        wheel.usButtonFlags=RI_MOUSE_WHEEL;wheel.usButtonData=USHORT(sign*120);
        if(!rawButtons(probe,wheel)||probe.wheel!=sign)return false;
    }
    auto dot=makeDot();
    if(!dot)return false;
    ICONINFO details{};
    if(!GetIconInfo(dot,&details)||details.fIcon||!details.xHotspot||!details.yHotspot)return false;
    DeleteObject(details.hbmMask);DeleteObject(details.hbmColor);DestroyCursor(dot);
    log<<"PASS menu structure, raw mouse decoding and cursor hotspot"<<std::endl;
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
    Input drag;
    drag.t=a.t+5;
    if(!painter.sample(drag))return false;
    drag.t+=0.1;drag.buttons=drag.down=1;
    if(!painter.sample(drag))return false;
    drag.t+=0.05;drag.down=0;drag.x=40;
    if(!painter.sample(drag)||painter.action()!=13||painter.sound()!=4)return false;
    Overlay toy;
    if(!toy.display(window,painter,drag,POINT{32,45},1.5f))return false;
    drag.t+=1;
    if(!painter.sample(drag)||painter.action()!=13||painter.sound()||painter.quiet())return false;
    drag.buttons=0;drag.t+=.1;
    if(!painter.sample(drag)||painter.hasToy()||painter.sound())return false;
    drag.t+=.16;
    if(!painter.sample(drag)||painter.sound()!=5)return false;
    a.t=drag.t+2;
    for(int coat=0;coat<14;coat++) {
        for(int v=0;v<3;v++) {
            if(voiceResource(coat,false,v)!=(coat<8?110+v:114+2*(coat-8)))return false;
            if(voiceResource(coat,true,v)!=(coat<8?113:115+2*(coat-8)))return false;
        }
    }
    prefs.options[0].value=13;
    menu=prefs.menu(false,false,true);
    if(!menu || GetMenuItemID(menu,12)!=UINT(Choice+9*choiceStride))return false;
    DestroyMenu(menu);
    for(int id=110;id<=125;id++) {
        auto wav=resource(id,L"WAVE");
        if(!painter.voiceMix(5,id<114?0:8+(id-114)/2,0,wav))return false;
        if(wav.size()<44 || wav.back()!=0 || wav[wav.size()-2]!=0)return false;
    }
    if(resource(102).find("nativeFrame")==std::string::npos||resource(103).empty()) return false;
    log<<"PASS paws, wheel, volume, nap, wake, embedded HTML and 16 WAVs"<<std::endl;
    Bitmap sheet(800,640,PixelFormat32bppPARGB);
    {
        Graphics canvas(&sheet);
        canvas.Clear(Color(255,246,242,232));
        for(int id=0;id<20;id++) {
            a.t+=6;a.manual=id;a.coat=id%14;a.accessory=id%5;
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
    // Exercise a full cached loop and invalidate before the next input.
    a.size=68;a.t+=12;a.left=a.top=500;a.distance=100;
    for(int i=0;i<12;i++) {
        a.t+=0.30;
        if(!painter.sample(a)||painter.quiet()!=2||!layer.display(window,painter,a,POINT{80,90},1))return false;
        layer.capture(false);
    }
    if(!layer.ready())return false;
    for(int i=0;i<25;i++)if(!layer.replay(window,POINT{80,90}))return false;
    layer.clearCycle();a.x+=15;a.t+=8;
    if(layer.ready()||!match(7))return false;
    // P2-05: painter.reset() resets sleep/motion state cleanly
    painter.reset();
    Input fresh;
    fresh.t=a.t+10;fresh.nap=8;
    if(!painter.sample(fresh)||painter.action()!=0)return false;
    // P2-04: same-frame click+volume preserves paw pose and triggers sound; chord 3->1 drops to left
    fresh.t+=0.2;fresh.buttons=1;fresh.down=1;fresh.volume=true;
    if(!painter.sample(fresh)||painter.action()!=8||!painter.sound())return false;
    fresh.t+=0.1;fresh.buttons=3;fresh.down=2;fresh.volume=false;
    if(!painter.sample(fresh)||painter.action()!=10)return false;
    fresh.t+=0.1;fresh.buttons=1;fresh.down=0;
    if(!painter.sample(fresh)||painter.action()!=8)return false;
    log<<"PASS sleep cache, replay, wake, resetPlayer and same-frame/chord input"<<std::endl;
    log<<"PASS click-through flags and layered DIB at 100%, 150%, 200%"<<std::endl;
    return true;
}
}
