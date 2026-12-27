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
#include "engine.h"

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
    std::vector<double> data=std::vector<double>(50000);
    int count=0;

    // Decode the same point/line/cubic/close/ellipse stream as Native/Renderer.swift.
    bool paths(Graphics& canvas, int i, int end) {
        while (i<end) {
            if (end-i<4) return false;
            int rgb=int(data[i++]);
            int alpha=std::clamp(int(data[i++]*255+0.5),0,255);
            Color color((UINT(alpha)<<24)|UINT(rgb));
            float width=float(data[i++]);
            int length=int(data[i++]);
            if (length<1 || length>end-i) return false;
            int stop=i+length;
            GraphicsPath path(FillModeWinding);
            PointF cur{},first{};
            while (i<stop) {
                int op=int(data[i++]);
                if (op==3) {path.CloseFigure();cur=first;continue;}
                if (stop-i<2) return false;
                PointF point(float(data[i]),float(data[i+1]));
                i+=2;
                switch(op) {
                case 0: path.StartFigure();cur=first=point;break;
                case 1: path.AddLine(cur,point);cur=point;break;
                case 2: {
                    if (stop-i<4) return false;
                    PointF q(float(data[i]),float(data[i+1]));
                    PointF target(float(data[i+2]),float(data[i+3]));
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
                Pen pen(color,width);
                pen.SetLineCap(LineCapRound,LineCapRound,DashCapRound);
                pen.SetLineJoin(LineJoinRound);
                if(canvas.DrawPath(&pen,&path)!=Ok) return false;
            } else {
                SolidBrush fill(color);
                if(canvas.FillPath(&fill,&path)!=Ok) return false;
            }
        }
        return true;
    }
public:
    bool init() {
        auto script=resource(101);
        js.reset(script.empty()?nullptr:mochi_start(script.c_str(),script.size()));
        return js!=nullptr;
    }
    bool sample(const Input& a) {
        const double args[23]={a.t,a.x,a.y,double(a.buttons),double(a.down),double(a.wheel),
            double(a.volume),double(a.nap),double(a.size),double(a.coat),a.left,a.top,a.right,a.bottom,
            double(a.manual),1,double(a.iris),double(a.pattern),double(a.band),double(a.accessory),
            double(a.sensitivity),double(a.distance),double(a.antics)};
        count=mochi_frame(js.get(),args,data.data(),data.size());
        return count>6 && data[5]>=0 && data[5]<=count-6 &&
            std::all_of(data.begin(),data.begin()+count,[](double n){return std::isfinite(n);});
    }
    int action() const { return int(data[4]); }
    int quiet() const { return int(data[3]); }
    bool sound() const { return data[2]!=0; }
    bool draw(Graphics& g,float centerX,float centerY,float scale,int size,bool centered=false) {
        g.SetSmoothingMode(SmoothingModeAntiAlias);
        g.SetPixelOffsetMode(PixelOffsetModeHalf);
        int end=6+int(data[5]);
        for(int pass=0;pass<2;++pass) {
            if(pass && end==count) break;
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
    void release() {
        if(surface) {SelectObject(memory,previous);DeleteObject(surface);}
        surface=nullptr;side=0;
    }
public:
    ~Overlay(){release();if(memory) DeleteDC(memory);}
    void move(HWND w,POINT p) {
        if(side) SetWindowPos(w,HWND_TOPMOST,p.x-side/2,p.y-side/2,0,0,SWP_NOSIZE|SWP_NOACTIVATE);
    }
    bool display(HWND w,Painter& painter,const Input& a,POINT p,float scale) {
        int half=int(std::ceil((a.size*(0.8+0.56*std::max(1.,a.distance/100.))+4)*scale));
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
            if(!painter.draw(canvas,float(half),float(half),scale,a.size)) return false;
        }
        POINT topLeft{p.x-half,p.y-half},zero{};
        SIZE size{side,side};
        BLENDFUNCTION blend{AC_SRC_OVER,0,255,AC_SRC_ALPHA};
        return UpdateLayeredWindow(w,nullptr,&topLeft,&size,memory,&zero,0,&blend,ULW_ALPHA)!=FALSE;
    }
};
}
