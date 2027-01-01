// Portable regression test for the QuickJS and audio portions of the Windows app.
// Run from the repository root, linking Windows/engine.c and QuickJS-ng as C.
#include "../Windows/voice.h"
#include "../Windows/wake.h"
#include <algorithm>
#include <cassert>
#include <chrono>
#include <cmath>
#include <fstream>
#include <iostream>
#include <iterator>

static std::string readFile(const std::string& path) {
    std::ifstream file(path,std::ios::binary);
    assert(file);
    return {std::istreambuf_iterator<char>(file),{}};
}

int main() {
    using mochi::WakeState;
    for(int old=0;old<8;++old)for(int current=0;current<8;++current)for(int down=0;down<8;++down) {
        WakeState state;
        assert(state.update(WakeState::Lock,true,0));
        assert(state.update(WakeState::System,true,0));
        assert(state.update(WakeState::Lock,false,0) && state.sleeping());
        assert(state.update(WakeState::System,false,old) && !state.sleeping());
        assert(!state.update(WakeState::System,false,7));
        const int expected=current & (~old | down);
        assert(state.sample(current,down)==expected && state.sample(current,0)==expected);
        assert(state.sample(0,0)==0 && state.sample(old,0)==old);
    }
    std::cout<<"PASS 512 Windows wake button combinations and overlapping lock/power events\n";
    const auto script=readFile("Web/engine.js");
    auto js=mochi_start(script.c_str(),script.size());
    assert(js);
    int frames=0,mixes=0,gestureSounds=0;
    double maxTime=0;
    for(int coat=0;coat<14;++coat) {
        mochi_reset(js);
        double input[23]={0,0,300,1,0,0,0,25,96,double(coat),500,500,500,500,-1,1,0,0,0,0,100,100,1};
        int lifts=0,lands=0;
        for(int i=0;i<120;++i) {
            input[0]=i/30.;
            input[1]=std::min(i,40)*12.;
            input[3]=i<90;
            double out[8192];
            const int n=mochi_frame(js,input,out,8192);
            assert(n>6 && n<=8192 && std::all_of(out,out+n,[](double v){return std::isfinite(v);}));
            if(i>0 && i<90)assert(out[4]==13 && out[3]==0 && 6+out[5]<n);
            else assert(6+out[5]==n);
            lifts+=out[2]==4;
            lands+=out[2]==5;
            ++frames;
        }
        assert(lifts==1 && lands==1);
    }
    const char *names[]={"meow","chirp","soft","purr","shiba","shiba_reply","corgi","corgi_reply",
                         "bunny","bunny_reply","hamster","hamster_reply","fox","fox_reply","panda","panda_reply"};
    for(int coat=8;coat<14;++coat) {
        double longest=0;
        for(int cue=1;cue<=5;++cue) {
            const bool reply=cue==2||cue==3||cue==5;
            const int index=mochi::voiceResource(coat,reply,2)-110;
            assert(index==4+2*(coat-8)+int(reply));
            auto wav=readFile(std::string("Assets/")+names[index]+".wav");
            const auto start=std::chrono::steady_clock::now();
            assert(mochi::mixWave(js,wav,cue,coat,2,100));
            const std::chrono::duration<double,std::milli> elapsed=std::chrono::steady_clock::now()-start;
            longest=std::max(longest,elapsed.count());
            assert(wav.size()>44 && wav.back()==0 && wav[wav.size()-2]==0);
        }
        std::cout<<"PASS "<<names[4+2*(coat-8)]<<" five routed cues, peak "<<longest<<" ms\n";
        mochi_reset(js);
        double input[23]={0,0,0,1,0,0,0,25,142,double(coat),0,0,0,0,-1,1,0,0,0,0,100,160,1};
        int expected=4;
        for(int i=0;i<=54;++i) {
            const double angle=std::min(i,30)*std::acos(-1.)/15;
            input[0]=i/30.;
            input[1]=input[10]=110+110*std::cos(angle);
            input[2]=input[11]=110+110*std::sin(angle);
            input[12]=960-input[1];input[13]=640-input[2];
            input[3]=i<=30;
            double out[8192];
            const int n=mochi_frame(js,input,out,8192);
            assert(n>6 && n<=8192 && std::all_of(out,out+n,[](double v){return std::isfinite(v);}));
            if(i>0 && i<=30)assert(out[4]==13 && 6+out[5]<n);
            if(i>30)assert(out[4]==(i<46?0:11) && 6+out[5]==n);
            assert(input[1]+out[0]>=70 && input[2]+out[1]>=66);
            if(out[2]) {
                assert(out[2]==expected && expected<=5);
                auto wav=readFile(std::string("Assets/")+names[4+2*(coat-8)+(expected==5)]+".wav");
                assert(mochi::mixWave(js,wav,expected,coat,0,55));
                assert(wav.size()>44 && wav.back()==0 && wav[wav.size()-2]==0);
                ++expected;++gestureSounds;
            }
            ++frames;
        }
        assert(expected==6);
    }
    std::cout<<"PASS six QuickJS circle landings and "<<gestureSounds<<" gesture WAVs\n";
    for(int i=0;i<16;++i) {
        auto data=readFile(std::string("Assets/")+names[i]+".wav");
        for(int cue=1;cue<=5;++cue) {
            auto wav=data;
            auto start=std::chrono::steady_clock::now();
            assert(mochi::mixWave(js,wav,cue,i<4?0:8+(i-4)/2,i<3?i:0));
            const std::chrono::duration<double,std::milli> elapsed=std::chrono::steady_clock::now()-start;
            maxTime=std::max(maxTime,elapsed.count());
            assert(wav.size()>=44 && wav.size()<=data.size() && !wav.compare(0,4,"RIFF"));
            assert(wav.back()==0 && wav[wav.size()-2]==0);
            ++mixes;
        }
        auto muted=data;
        assert(!mochi::mixWave(js,muted,5,0,0,101));
        assert(mochi::mixWave(js,muted,5,0,0,0));
        const auto pos=muted.find("data");
        assert(pos!=std::string::npos && pos+8<muted.size());
        assert(muted.find_first_not_of(char(0),pos+8)==std::string::npos);
        data[0]='X';
        assert(!mochi::mixWave(js,data,1,0,0));
    }
    mochi_stop(js);
    std::cout<<"PASS QuickJS "<<frames<<" frames, "<<mixes<<" mixed WAVs, 16 muted, peak "<<maxTime<<" ms\n";
}
