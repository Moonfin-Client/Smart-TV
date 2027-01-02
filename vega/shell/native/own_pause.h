#pragma once

#include <utility>

// Tells a pause that the engine takes by itself from one the page asked for.
class OwnPause {
public:
    // Takes what the engine says and what the page wants, and whether the page just asked to play.
    bool step(bool engine, bool page, bool play) {
        // Only a change counts, since the engine takes a play or a pause from the page a moment later.
        bool const changed = std::exchange(engine_, engine) != engine;
        if (play) own_ = false;
        else if (changed) own_ = engine && !page;
        return own_;
    }

private:
    bool engine_ = false;
    bool own_ = false;
};
