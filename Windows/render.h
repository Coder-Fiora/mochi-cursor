#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <memory>
#include <string>
#include <vector>
#include <windows.h>
#include <objidl.h>
#include <gdiplus.h>
#include "voice.h"

namespace mochi {
using namespace Gdiplus;

inline std::string resource(int id, LPCWSTR type=RT_RCDATA) {
    auto h=FindResourceW(nullptr,MAKEINTRESOURCEW(id),type);
    if (!h) return {};
    auto data=LockResource(LoadResource(nullptr,h));
    return data ? std::string((const char*)data,SizeofResource(nullptr,h)) : std::string();
}

struct Input {
    double t=0,x=0,y=0;
    int buttons=0,down=0,wheel=0;
    bool volume=false;
    int nap=25,size=68,coat=0;
    double left=500,top=500,right=500,bottom=500;
    int manual=-1,iris=0,pattern=0,band=0,accessory=0,sensitivity=100,distance=100;
    bool antics=true;
};

class Painter {
    std::unique_ptr<Engine,decltype(&mochi_stop)> js{nullptr,mochi_stop};
    std::vector<double> data=std::vector<double>(8192);
    int count=0;

    // Decode the same point/line/cubic/close/ellipse stream as Native/Renderer.swift.
    bool paths(Graphics& canvas, int i, int end) {
        GraphicsPath path(FillModeWinding);
        SolidBrush fill(Color(0,0,0));
        Pen pen(Color(0,0,0),1.f);
        pen.SetLineCap(LineCapRound,LineCapRound,DashCapRound);
        pen.SetLineJoin(LineJoinRound);
        auto exactInt=[](double v,int lo,int hi,int& out)->bool {
            if(!std::isfinite(v) || std::trunc(v)!=v || v<double(lo) || v>double(hi))return false;
            out=int(v);return true;
        };
        while (i<end) {
            if (end-i<4) return false;
            int rgb=0,length=0;
            if(!exactInt(data[i++],0,0xFFFFFF,rgb))return false;
            double alphaRaw=data[i++];
            if(!std::isfinite(alphaRaw))return false;
            int alpha=std::clamp(int(alphaRaw*255+0.5),0,255);
            Color color((UINT(alpha)<<24)|UINT(rgb));
            double widthRaw=data[i++];
            if(!std::isfinite(widthRaw)||widthRaw<0)return false;
            float width=float(widthRaw);
            if(!exactInt(data[i++],1,end-i,length))return false;
            int stop=i+length;
            if(width>0) {pen.SetColor(color);pen.SetWidth(width);}
            else fill.SetColor(color);
            if(length==5 && data[i]==4) {
                float x=float(data[i+1]),y=float(data[i+2]),rx=float(data[i+3]),ry=float(data[i+4]);
                Status status=width>0?canvas.DrawEllipse(&pen,x-rx,y-ry,2*rx,2*ry):
                                      canvas.FillEllipse(&fill,x-rx,y-ry,2*rx,2*ry);
                if(status!=Ok)return false;
                i=stop;continue;
            }
            if(length==6 && width>0 && data[i]==0 && data[i+3]==1) {
                if(canvas.DrawLine(&pen,float(data[i+1]),float(data[i+2]),float(data[i+4]),float(data[i+5]))!=Ok)return false;
                i=stop;continue;
            }
            path.Reset();path.SetFillMode(FillModeWinding);
            PointF cur{},first{};
            while (i<stop) {
                int op=0;
                if(!exactInt(data[i++],0,4,op))return false;
                if (op==3) {path.CloseFigure();cur=first;continue;}
                if (stop-i<2) return false;
                PointF point{float(data[i]),float(data[i+1])};
                i+=2;
                switch(op) {
                case 0: path.StartFigure();cur=first=point;break;
                case 1: path.AddLine(cur,point);cur=point;break;
                case 2: {
                    if (stop-i<4) return false;
                    PointF q{float(data[i]),float(data[i+1])};
                    PointF target{float(data[i+2]),float(data[i+3])};
                    path.AddBezier(cur,point,q,target);
                    cur=target;i+=4;break;
                }
                case 4: {
                    if (stop-i<2) return false;
                    float rx=float(data[i++]),ry=float(data[i++]);
                    path.AddEllipse(point.X-rx,point.Y-ry,2*rx,2*ry);break;
                }
                default:return false;
                }
            }
            if (width>0) {
                if(canvas.DrawPath(&pen,&path)!=Ok) return false;
            } else {
                if(canvas.FillPath(&fill,&path)!=Ok) return false;
            }
        }
        return true;
    }
public:
    bool ready() const { return js!=nullptr; }
    bool init() {
        auto script=resource(101);
        if(script.empty())return false;
        Engine *next=mochi_start(script.c_str(),script.size());
        if(!next)return false;
        js.reset(next);
        count=0;
        return true;
    }
    void reset() {
        if(js) mochi_reset(js.get());
        count=0;
    }
    bool sample(const Input& a) {
        if(!js)return false;
        const double args[23]={a.t,a.x,a.y,double(a.buttons),double(a.down),double(a.wheel),
            double(a.volume),double(a.nap),double(a.size),double(a.coat),a.left,a.top,a.right,a.bottom,
            double(a.manual),1,double(a.iris),double(a.pattern),double(a.band),double(a.accessory),
            double(a.sensitivity),double(a.distance),double(a.antics)};
        count=mochi_frame(js.get(),args,data.data(),data.size());
        if(count<=6 || !std::all_of(data.begin(),data.begin()+count,[](double n){return std::isfinite(n);}))return false;
        auto okInt=[](double v,int lo,int hi){return std::trunc(v)==v && v>=double(lo) && v<=double(hi);};
        return okInt(data[2],0,5) && okInt(data[3],0,2) && okInt(data[4],0,19) && okInt(data[5],0,count-6);
    }
    bool hasToy() const {return 6+int(data[5])<count;}
    double x() const {return data[0];}
    double y() const {return data[1];}
    int action() const { return int(data[4]); }
    int quiet() const { return int(data[3]); }
    int sound() const { return int(data[2]); }
    bool voiceMix(int cue,int coat,int variant,std::string& wav,int volume=100) const {
        return mixWave(js.get(),wav,cue,coat,variant,volume);
    }
    bool draw(Graphics& g,float centerX,float centerY,float scale,int size,bool centered=false) {
        g.SetSmoothingMode(SmoothingModeAntiAlias);
        g.SetPixelOffsetMode(PixelOffsetModeHalf);
        int end=6+int(data[5]);
        // Yarn behind the paws, including when screen clamping pushes
        // the pet back across the cursor. Keep the pointer dot on top.
        for(int pass=(end<count);pass>=0;--pass) {
            auto saved=g.Save();
            g.TranslateTransform(centerX+(pass||centered?0:float(data[0])*scale),
                                 centerY+(pass||centered?0:float(data[1])*scale));
            g.ScaleTransform(scale*size/96.f,scale*size/96.f);
            bool ok=paths(g,pass?end:6,pass?count:end);
            g.Restore(saved);
            if(!ok) return false;
        }
        return true;
    }
};

// Reuse a top-down 32-bit premultiplied DIB. Window movement is independent of drawing.
class Overlay {
    HDC memory=CreateCompatibleDC(nullptr);
    HBITMAP surface=nullptr;
    HGDIOBJ previous=nullptr;
    BYTE *bits=nullptr;
    int side=0;
    POINT offset{};
    // Keep a single breathing cycle, capped at 1 MiB. Oversized frames
    // fall back to live drawing. Clear on every input, style or DPI change.
    std::vector<BYTE> cycle;
    int frames=0,cursor=0;
    size_t frameSize() const {return size_t(side)*side*4;}
    bool present(HWND w,POINT p) {
        POINT topLeft{p.x+offset.x-side/2,p.y+offset.y-side/2},zero{};
        SIZE size{side,side};
        BLENDFUNCTION blend{AC_SRC_OVER,0,255,AC_SRC_ALPHA};
        return UpdateLayeredWindow(w,nullptr,&topLeft,&size,memory,&zero,0,&blend,ULW_ALPHA)!=FALSE;
    }
    void release() {
        clearCycle();
        if(surface) {SelectObject(memory,previous);DeleteObject(surface);}
        surface=nullptr;side=0;
    }
public:
    ~Overlay(){release();if(memory) DeleteDC(memory);}
    void clearCycle() {
        frames=cursor=0;
        if(!cycle.empty())std::vector<BYTE>().swap(cycle);
    }
    bool ready() const {return frames>0 && cursor>=frames;}
    void capture(bool eco) {
        if(!side || ready())return;
        if(!frames) {
            frames=eco?8:12;
            if(frameSize()*frames>1024*1024){frames=0;return;}
            cycle.resize(frameSize()*frames);
        }
        memcpy(cycle.data()+frameSize()*cursor++,bits,frameSize());
    }
    bool replay(HWND w,POINT p) {
        if(!ready())return false;
        memcpy(bits,cycle.data()+frameSize()*(cursor-frames),frameSize());
        if(++cursor>=2*frames)cursor=frames;
        return present(w,p);
    }
    void move(HWND w,POINT p) {
        if(side) SetWindowPos(w,HWND_TOPMOST,p.x+offset.x-side/2,p.y+offset.y-side/2,0,0,SWP_NOSIZE|SWP_NOACTIVATE);
    }
    bool display(HWND w,Painter& painter,const Input& a,POINT p,float scale) {
        // Translate the window instead of uploading transparent padding.
        // A dragged toy is anchored at the actual hot spot and needs the wide canvas.
        const bool wide=painter.hasToy();
        offset=wide?POINT{}:POINT{LONG(std::lround(painter.x()*scale)),LONG(std::lround(painter.y()*scale))};
        int half=int(std::ceil((a.size*(wide?0.8+0.56*std::max(1.,a.distance/100.):0.75)+4)*scale));
        if(!memory || half<1 || half>2048) return false;
        if(side!=2*half) {
            release();
            BITMAPINFO info{};
            info.bmiHeader={sizeof(BITMAPINFOHEADER),half*2,-half*2,1,32,BI_RGB};
            void *pixels=nullptr;
            surface=CreateDIBSection(memory,&info,DIB_RGB_COLORS,&pixels,nullptr,0);
            if(!surface) return false;
            bits=static_cast<BYTE*>(pixels);
            previous=SelectObject(memory,surface);
            side=half*2;
        }
        {
            Bitmap image(side,side,side*4,PixelFormat32bppPARGB,bits);
            Graphics canvas(&image);
            canvas.Clear(Color(0,0,0,0));
            if(!painter.draw(canvas,float(half-offset.x),float(half-offset.y),scale,a.size)) return false;
        }
        return present(w,p);
    }
};
}
