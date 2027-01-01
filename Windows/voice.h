#pragma once
#include "engine.h"
#include <string>

namespace mochi {
// 110..113 are the original cat voices. Other pets have consecutive call/reply pairs.
inline int voiceResource(int coat,bool reply,int catVariant) {
    if(coat>=8 && coat<14)return 114+2*(coat-8)+int(reply);
    return reply?113:110+catVariant;
}

// Keep the original resource intact until the mixer has produced a valid WAV.
inline bool mixWave(Engine *engine, std::string& wav, int cue, int coat, int variant, int volume=100) {
    const auto length=mochi_voice(engine,cue,coat,variant,wav.data(),wav.size(),volume);
    if(!length)return false;
    wav.resize(length);
    return true;
}
}
