#pragma once
#include "render.h"
#include <shellapi.h>
#include <shlobj.h>
#include <utility>
namespace mochi {
inline const wchar_t *prefKey=L"Software\\MochiCursor";
inline const wchar_t *runKey=L"Software\\Microsoft\\Windows\\CurrentVersion\\Run";
inline std::wstring executable() {
    std::wstring path(32768,0);
    DWORD n=GetModuleFileNameW(nullptr,path.data(),DWORD(path.size()));
    path.resize(n);
    return path;
}
inline std::wstring startupCommand(){return L"\""+executable()+L"\" --startup";}
inline bool atLogin() {
    std::wstring value(32768,0);
    DWORD length=DWORD(value.size()*sizeof(wchar_t));
    if(RegGetValueW(HKEY_CURRENT_USER,runKey,L"MochiCursor",RRF_RT_REG_SZ,nullptr,value.data(),&length)) return false;
    return startupCommand()==value.c_str();
}
inline bool toggleLogin() {
    HKEY key;
    if(RegCreateKeyExW(HKEY_CURRENT_USER,runKey,0,nullptr,0,KEY_SET_VALUE,nullptr,&key,nullptr)) return false;
    auto cmd=startupCommand();
    auto result=atLogin()?RegDeleteValueW(key,L"MochiCursor"):
        RegSetValueExW(key,L"MochiCursor",0,REG_SZ,(const BYTE*)cmd.c_str(),DWORD((cmd.size()+1)*2));
    RegCloseKey(key);
    return result==ERROR_SUCCESS;
}
inline bool openPlayground() {
    PWSTR folder=nullptr;
    if(FAILED(SHGetKnownFolderPath(FOLDERID_LocalAppData,KF_FLAG_CREATE,nullptr,&folder)))return false;
    std::wstring path=std::wstring(folder)+L"\\MochiCursor";
    CoTaskMemFree(folder);
    if(!CreateDirectoryW(path.c_str(),nullptr) && GetLastError()!=ERROR_ALREADY_EXISTS) return false;
    path+=L"\\Playground.html";
    auto html=resource(102);
    auto file=CreateFileW(path.c_str(),GENERIC_WRITE,0,nullptr,CREATE_ALWAYS,FILE_ATTRIBUTE_NORMAL,nullptr);
    if(file==INVALID_HANDLE_VALUE)return false;
    DWORD bytes=0;
    bool ok=!html.empty() && WriteFile(file,html.data(),DWORD(html.size()),&bytes,nullptr) && bytes==html.size();
    CloseHandle(file);
    return ok && INT_PTR(ShellExecuteW(nullptr,L"open",path.c_str(),nullptr,nullptr,SW_SHOWNORMAL))>32;
}
constexpr int choiceStride=16;
enum Command : int {Pause=1,Quit,Playground,Login,Reset,Dot,About,Sound,Purr,Antics,Energy,Fullscreen,Demo=50,Choice=100};
struct Option {
    const wchar_t *name,*title;
    int value;
    std::vector<const wchar_t*> labels;
};
struct Settings {
    static constexpr int volumeIndex=15;
    std::vector<Option> options={
        {L"Coat",L"宠物与毛色",0,{L"黑芝麻",L"焦糖橘",L"奶油白",L"蓝莓灰",L"海盐布偶",L"焦糖三花",L"奶牛牛",L"银虎斑美短",L"柴犬",L"柯基",L"垂耳兔",L"仓鼠",L"小狐狸",L"小熊猫"}},
        {L"Size",L"大小",2,{L"44",L"56",L"68",L"88",L"114",L"142"}},
        {L"Nap",L"多久后睡觉",2,{L"8 秒",L"15 秒",L"25 秒",L"1 分钟",L"3 分钟"}},
        {L"Eyes",L"瞳色",0,{L"默认",L"琥珀",L"薄荷",L"湖蓝",L"紫藤",L"栗色"}},
        {L"Pattern",L"花纹",0,{L"跟随毛色",L"纯色",L"虎斑",L"奶牛斑",L"三花",L"重点色"}},
        {L"Accessory",L"配饰",0,{L"小铃铛",L"蝴蝶结",L"星星发夹",L"三角巾",L"无配饰"}},
        {L"Band",L"配饰颜色",0,{L"默认",L"番茄",L"松绿",L"海蓝",L"丁香",L"蜂蜜"}},
        {L"Sensitivity",L"动作灵敏度",2,{L"50%",L"75%",L"100%",L"125%",L"160%"}},
        {L"Distance",L"跟随距离",2,{L"50%",L"75%",L"100%",L"125%",L"160%"}},
        {L"Voice",L"叫声",0,{L"喵呜",L"短叫",L"轻声",L"随机"}},
        {L"Sound",L"开启音效",1,{}},{L"Purr",L"轻晃时回应",1,{}},{L"Antics",L"随机小动作",1,{}},
        {L"Eco",L"节能模式",0,{}},{L"Full",L"全屏时暂停",1,{}},
        {L"SoundVolume",L"音效音量",10,{L"0%",L"10%",L"20%",L"30%",L"40%",L"50%",L"60%",L"70%",L"80%",L"90%",L"100%"}}
    };
    int get(int i)const{return options[i].value;}
    int soundVolume()const{return get(volumeIndex)*10;}
    bool enabled(int cmd)const{return get(10+cmd-Sound)!=0;}
    void load() {
        for(auto& o:options) {
            DWORD value=0,length=sizeof(value);
            if(!RegGetValueW(HKEY_CURRENT_USER,prefKey,o.name,RRF_RT_REG_DWORD,nullptr,&value,&length)
                && value<(o.labels.empty()?2:o.labels.size()))o.value=int(value);
        }
    }
    bool save()const {
        HKEY key;
        if(RegCreateKeyExW(HKEY_CURRENT_USER,prefKey,0,nullptr,0,KEY_SET_VALUE,nullptr,&key,nullptr)!=ERROR_SUCCESS)return false;
        bool ok=true;
        for(const auto& o:options) {
            DWORD value=o.value;
            if(RegSetValueExW(key,o.name,0,REG_DWORD,(BYTE*)&value,sizeof(value))!=ERROR_SUCCESS)ok=false;
        }
        RegCloseKey(key);
        return ok;
    }
    void apply(Input& a) const {
        static constexpr int sizes[]={44,56,68,88,114,142},naps[]={8,15,25,60,180},tune[]={50,75,100,125,160};
        a.coat=get(0);a.size=sizes[get(1)];a.nap=naps[get(2)];a.iris=get(3);a.pattern=get(4);
        a.accessory=get(5);a.band=get(6);a.sensitivity=tune[get(7)];a.distance=tune[get(8)];
        a.antics=enabled(Antics);
    }
    HMENU menu(bool paused,bool dot,bool hotkey)const {
        auto root=CreatePopupMenu();
        auto add=[](HMENU m,UINT_PTR id,const wchar_t *label,bool checked=false) {
            AppendMenuW(m,MF_STRING|(checked?MF_CHECKED:0),id,label);
        };
        auto line=[&](){AppendMenuW(root,MF_SEPARATOR,0,nullptr);};
        auto group=[&](const wchar_t* label){
            auto m=CreatePopupMenu();
            AppendMenuW(root,MF_POPUP,UINT_PTR(m),label);
            return m;
        };
        add(root,Playground,L"打开离线游乐场和动作图鉴");
        std::wstring pause=paused?L"继续跟随":L"暂停跟随";
        if(hotkey)pause+=L"\tCtrl+Alt+Shift+M";
        add(root,Pause,pause.c_str());
        line();
        for(int i=0;i<10;i++) {
            const auto& o=options[i];
            if(i==9 && get(0)>=8) {
                add(root,Choice+choiceStride*i,L"试听当前宠物叫声");
                continue;
            }
            HMENU m=group(o.title);
            for(int j=0;j<int(o.labels.size());j++)add(m,Choice+choiceStride*i+j,o.labels[j],get(i)==j);
        }
        HMENU motions=group(L"播放动作");
        const wchar_t* labels[]={L"待机",L"散步",L"奔跑",L"坐下",L"加载",L"趴下",L"睡觉",L"醒来",L"左爪",L"右爪",L"双爪",
            L"转晕摔倒",L"轻晃转身",L"伸懒腰",L"叫声",L"打滚",L"舔毛",L"挠耳朵",L"打哈欠",L"踩奶"};
        for(int i=0;i<20;i++)add(motions,Demo+i,labels[i]);
        const auto& volume=options[volumeIndex];
        auto levels=group(volume.title);
        for(int i=0;i<int(volume.labels.size());++i)
            add(levels,Choice+volumeIndex*choiceStride+i,volume.labels[i],volume.value==i);
        line();
        for(int i=Sound;i<=Fullscreen;i++) add(root,i,options[10+i-Sound].title,enabled(i));
        add(root,Dot,L"普通箭头换成红点（本次运行）",dot);
        add(root,Login,L"登录时启动",atLogin());
        line();
        add(root,Reset,L"恢复外观与行为默认值");
        add(root,About,L"使用说明 · Mochi 1.3.2");
        add(root,Quit,L"退出麻薯猫");
        return root;
    }
};
}
