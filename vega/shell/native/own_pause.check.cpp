// Plays through the ways a film gets paused, step by step like the player's watcher.
//   c++ -std=c++17 vega/shell/native/own_pause.check.cpp -o own-pause && ./own-pause
#include "own_pause.h"

#include <cstdio>

int main() {
    struct Step {
        char const* what;
        bool engine, page, play, own;
    };
    constexpr Step STEPS[] = {
        {"a film plays", false, false, false, false},
        {"the page pauses it", false, true, false, false},
        {"the engine follows", true, true, false, false},
        {"the page plays on", true, false, true, false},
        {"the engine is slow to follow", true, false, false, false},
        {"the engine plays on", false, false, false, false},
        {"the engine pauses by itself", true, false, false, true},
        {"it stays that way", true, false, false, true},
        {"the page plays on from there", true, false, true, false},
        {"the engine is slow to follow again", true, false, false, false},
        {"the engine plays on again", false, false, false, false},
        {"the engine pauses by itself again", true, false, false, true},
        {"the page pauses it too", true, true, false, true},
        {"one play ends both", true, false, true, false},
        {"the engine plays the rest", false, false, false, false},
        {"a pause and a play come in one step", true, false, true, false},
        {"the engine has taken both", false, false, false, false},
    };
    OwnPause pause;
    int failed = 0;
    for (Step const& step : STEPS) {
        if (pause.step(step.engine, step.page, step.play) == step.own) continue;
        std::printf("wrong when %s\n", step.what);
        ++failed;
    }
    if (!failed) std::puts("own pause ok");
    return failed;
}
