#pragma once

namespace mochi {
// Lock and power events can overlap. Snapshot held buttons only on the
// final wake and ignore duplicate notifications during a fresh gesture.
class WakeState {
    int reasons=0,held=0;
public:
    enum Reason { Lock=1, System=2 };
    bool sleeping() const { return reasons!=0; }
    bool update(Reason reason,bool asleep,int current) {
        const int before=reasons;
        if(asleep)reasons|=reason;
        else reasons&=~reason;
        if(before==reasons)return false;
        if(!reasons)held=current;
        return true;
    }
    int sample(int current,int down) {
        held&=current & ~down;
        return current & ~held;
    }
};
}
