// The two views of the engine's player: the surface the video goes on, which also
// takes the commands and sends the events, and the one its subtitles are drawn in.
// src/player.ts has the other end of both.
#include <prismatic_vega.h>
extern "C" {
#include <prismatic_engine.h>
}

#include <apmf/apmf_base.h>
#include <apmf/component.h>
#include <apmf/iface/com/amazon/apmf/ISubscription.h>
#include <apmf/iface/com/amazon/apmf/InvalidArgumentError.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IGraphicsModule2.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IRunLoop.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITask.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ICommandDispatchDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContextDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IEventEmitter.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IFrame.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsArray.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObject.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObjectBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayout.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayoutDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPayloadDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IViewManager.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IViewManagerFactory.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ILifecycle.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ILifecycleObserver.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ILifecycleOwner.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ISurfaceView.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ISurfaceViewListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IView.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewModule3.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewTreeLifecycleOwner.h>
#include <apmf/log.h>
#include <apmf/process.h>
#include <apmf/ptr.h>
#include <apmf/string_view.h>

#include <atomic>
#include <chrono>
#include <cstdint>
#include <exception>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <utility>

namespace {

using apmf::ApmfBase;
using apmf::Ptr;
using apmf::StringView;
using apmf::View;
using namespace apmf::log_levels;
namespace ug = apmf::iface::com::amazon::kepler::uitoolkit::graphics;
namespace rx = apmf::iface::com::amazon::kepler::uitoolkit::react;
namespace ui = apmf::iface::com::amazon::kepler::uitoolkit::view;

APMF_DEFINE_LOGGER(PlayerLogger, "org.moonfin.player");

// An exception that gets out to the system would end the app.
template <typename F>
void guarded(char const* what, F run) {
    try {
        run();
    } catch (std::exception const& error) {
        APMF_LOG(PlayerLogger, ERROR) << what << " failed: " << error.what();
    }
}

template <typename I>
Ptr<I> component(char const* name) {
    return apmf::GetProcessObject()->getComponent(name).QueryInterface<I>();
}

constexpr auto TICK = std::chrono::milliseconds(50);
constexpr int TICKS_PER_TIMEUPDATE = 5;

// The codes of a page's MediaError.
constexpr int NETWORK_ERROR = 2;
constexpr int DECODE_ERROR = 3;
constexpr int NOT_SUPPORTED_ERROR = 4;

int errorCode(uint32_t failure) {
    switch (failure) {
        case PRISMATIC_MEDIA_ERROR_NETWORK:
        case PRISMATIC_MEDIA_ERROR_EXPIRED:
        case PRISMATIC_MEDIA_ERROR_UNTRUSTED:
        case PRISMATIC_MEDIA_ERROR_CERTIFICATE_REFUSED:
            return NETWORK_ERROR;
        case PRISMATIC_MEDIA_ERROR_OPEN:
        case PRISMATIC_MEDIA_ERROR_UNSUPPORTED:
            return NOT_SUPPORTED_ERROR;
        default:
            return DECODE_ERROR;
    }
}

struct Event {
    int64_t session;
    std::string name;
    // In seconds, with a duration of 0 for a stream that has none.
    double position = 0;
    double duration = 0;
    double buffered = 0;
    int code = 0;
    std::string message{};
};

Event failure(int64_t session, int code, std::string message) { return {session, "error", 0, 0, 0, code, std::move(message)}; }

struct Payload : ApmfBase<Payload, rx::IPayloadDelegate> {
    explicit Payload(Event event) : event_(std::move(event)) {}
    Ptr<rx::IJsObject> getPayload(View<rx::IJsObjectBuilder> to) {
        to->setInt("session", event_.session);
        to->setString("event", event_.name);
        if (event_.code) {
            to->setInt("code", event_.code);
            to->setString("message", event_.message);
            return to->build();
        }
        to->setDouble("position", event_.position);
        to->setDouble("buffered", event_.buffered);
        if (event_.duration > 0) to->setDouble("duration", event_.duration);
        else to->setNull("duration");
        return to->build();
    }
    Event event_;
};

// Sends an event to the shell, from any thread.
void tell(Event event);

struct Stream {
    int64_t session;
    std::string url;
    double startSeconds;
    bool autoplay;
    double volume;
    bool muted;
    int32_t subtitle;
    bool live;
};

int64_t micros(double seconds) { return static_cast<int64_t>(seconds * 1e6); }

class Session {
public:
    Session(Stream const& stream, Ptr<ui::ISurfaceView> const& surface, PrismaticVegaSubtitleView const& subtitles)
        : id(stream.session), start_(stream.startSeconds), paused_(!stream.autoplay) {
        PrismaticHttpRequest request{};
        request.size = sizeof request;
        request.url = stream.url.data();
        request.url_len = stream.url.size();
        if (stream.live) request.flags = PRISMATIC_HTTP_ENDLESS;
        PrismaticOutputHandle video = 0, audio = 0;
        bool const opened = !prismatic_engine_media_open_url_at_track(&request, micros(start_), -1, &handle_) &&
                            !prismatic_engine_create_vega_video_output(prismatic_vega_surface(surface), prismatic_vega_subtitles(subtitles), &video) &&
                            !prismatic_engine_attach_output(handle_, video) &&
                            !prismatic_engine_create_audio_output(&audio) &&
                            !prismatic_engine_attach_output(handle_, audio);
        if (!opened) {
            tell(failure(id, NOT_SUPPORTED_ERROR, "the stream couldn't be opened"));
            return;
        }
        if (paused_) prismatic_engine_media_pause(handle_);
        setVolume(stream.volume, stream.muted);
        selectSubtitle(stream.subtitle);
        watcher_ = std::thread([this] { watch(); });
    }

    ~Session() {
        running_ = false;
        if (watcher_.joinable()) watcher_.join();
        if (handle_) prismatic_engine_media_destroy(handle_);
    }

    void play() {
        paused_ = false;
        // The page waits for this to be answered even when it changes nothing.
        answerPlay_ = true;
        prismatic_engine_media_play(handle_);
    }

    void pause() {
        paused_ = true;
        prismatic_engine_media_pause(handle_);
    }

    void seek(double seconds) {
        std::lock_guard<std::mutex> held(seekLock_);
        target_ = seconds;
        seeking_ = !prismatic_engine_media_seek_tracked(handle_, micros(seconds), &seek_);
    }

    void setVolume(double volume, bool muted) { prismatic_engine_media_set_volume(handle_, muted ? 0 : volume); }
    void setRate(double rate) { prismatic_engine_media_set_rate(handle_, rate); }
    void selectAudio(int32_t index) { prismatic_engine_media_select_audio_track_number(handle_, index); }
    void selectSubtitle(int32_t index) { prismatic_engine_media_select_subtitle_track(handle_, index); }

    int64_t const id;

private:
    double position() {
        int64_t at = 0;
        prismatic_engine_media_position(handle_, &at);
        return at / 1e6;
    }

    double duration() {
        int64_t length = 0;
        prismatic_engine_media_duration(handle_, &length);
        return length / 1e6;
    }

    double buffered() {
        int64_t end = 0;
        prismatic_engine_media_buffered(handle_, &end);
        return end / 1e6;
    }

    // Where the page should think playback is, which is the target while a seek is on its way.
    double place() {
        std::lock_guard<std::mutex> held(seekLock_);
        return seeking_ ? target_ : position();
    }

    bool settles(uint32_t seek) {
        std::lock_guard<std::mutex> held(seekLock_);
        if (!seeking_ || seek != seek_) return false;
        seeking_ = false;
        return true;
    }

    void report(char const* name) { tell({id, name, place(), duration(), buffered()}); }

    void hear(PrismaticEngineEvent const& event) {
        switch (event.kind) {
            case PRISMATIC_MEDIA_EVENT_OPENED:
                opened_ = true;
                return report("opened");
            case PRISMATIC_MEDIA_EVENT_FIRST_PRESENTED:
                started_ = true;
                return;
            case PRISMATIC_MEDIA_EVENT_BUFFERING:
                waiting_ = event.code == 1;
                return;
            case PRISMATIC_MEDIA_EVENT_SEEK_SETTLED:
                started_ = true;
                if (settles(event.code)) report("seeked");
                return;
            case PRISMATIC_MEDIA_EVENT_EXPIRED:
                // Without an answer the engine would wait 30 seconds before it fails.
                prismatic_engine_media_renew(handle_, nullptr);
                return;
            case PRISMATIC_MEDIA_EVENT_ENDED:
                over_ = true;
                return report("ended");
            case PRISMATIC_MEDIA_EVENT_FAILED:
                over_ = true;
                return tell(failure(id, errorCode(event.code), "engine failure " + std::to_string(event.code)));
        }
    }

    void watch() {
        char const* told = nullptr;
        for (int tick = 0; running_; ++tick) {
            std::this_thread::sleep_for(TICK);
            PrismaticEngineEvent events[8];
            uint32_t count = 0;
            prismatic_engine_media_pump(handle_, events, 8, &count);
            for (uint32_t i = 0; i < count; ++i) hear(events[i]);
            if (!opened_ || over_) continue;

            // Sound without a picture has no first picture to go by.
            if (!started_) started_ = position() > start_;
            char const* const state = paused_ ? "paused" : started_ && !waiting_ ? "playing" : "waiting";
            if (answerPlay_.exchange(false) || state != told) report(state);
            else if (!paused_ && tick % TICKS_PER_TIMEUPDATE == 0) report("timeupdate");
            told = state;
        }
    }

    PrismaticMediaHandle handle_ = 0;
    double const start_;
    std::atomic<bool> running_{true};
    std::atomic<bool> paused_;
    std::atomic<bool> answerPlay_{false};
    std::mutex seekLock_;
    uint32_t seek_ = 0;
    double target_ = 0;
    bool seeking_ = false;
    // Only the watcher touches these.
    bool opened_ = false;
    bool started_ = false;
    bool waiting_ = false;
    bool over_ = false;
    std::thread watcher_;
};

// What both views share, all of it used on the UI thread.
struct Stage {
    Ptr<rx::IEventEmitter> emitter;
    // Kept as a Ptr, this would abort the process when it exits.
    View<ui::ISurfaceView> surface;
    PrismaticVegaSubtitleView subtitles;
    std::unique_ptr<Session> session;
    Ptr<apmf::iface::com::amazon::apmf::ISubscription> background;
};

Stage& stage() {
    static Stage one;
    return one;
}

Ptr<ui::IViewModule3> viewModule() { return component<ui::IViewModule3>("/com.amazon.kepler.uitoolkit.view"); }

void emit(View<ui::IView> view, Event event) {
    guarded("sending an event", [&] { stage().emitter->emitWithPayload(view, "playerEvent", Ptr<Payload>::Make(std::move(event))); });
}

struct Telling : ApmfBase<Telling, ug::ITask> {
    explicit Telling(Event event) : event_(std::move(event)) {}
    void execute() {
        if (stage().surface) emit(stage().surface, std::move(event_));
    }
    Event event_;
};

// Sending can wait for the UI thread, which waits for the watcher when it closes a session.
// So the UI thread does it, and the watcher only leaves it the event.
void tell(Event event) {
    guarded("queuing an event", [&] {
        auto const loop = component<ug::IGraphicsModule2>("/com.amazon.kepler.uitoolkit.graphics")->tryGetUIRunLoop();
        if (loop) loop->scheduleTask(Ptr<Telling>::Make(std::move(event)), nullptr, nullptr, false);
    });
}

// The system ends an app that still plays half a second after it left the screen, which
// is before the surface goes and can be before the page's scripts hear of it.
struct Background : ApmfBase<Background, ui::ILifecycleObserver> {
    void onStart(View<ui::ILifecycleOwner>) {}
    void onForeground(View<ui::ILifecycleOwner>) {}
    void onBackground(View<ui::ILifecycleOwner>) { stage().session.reset(); }
    void onStop(View<ui::ILifecycleOwner>) {}
};

struct SurfaceEvents : ApmfBase<SurfaceEvents, ui::ISurfaceViewListener> {
    void onSurfaceCreated(View<ui::ISurfaceView> view) {
        stage().session.reset();
        stage().surface = view;
        if (stage().background) stage().background->unsubscribe();
        auto const owner = viewModule()->getViewTreeLifecycleOwner()->getLifecycleOwner(view);
        stage().background = owner ? owner->getLifecycle()->addObserver(background_) : nullptr;
        tell({0, "surface"});
    }
    void onSurfaceUpdated(View<ui::ISurfaceView>) {}
    void onSurfaceDestroyed(View<ui::ISurfaceView> view) {
        if (stage().surface != view) return;
        stage().session.reset();
        stage().surface = nullptr;
    }
    Ptr<ui::ILifecycleObserver> const background_ = Ptr<Background>::Make();
};

void open(View<ui::IView> view, Stream const& stream) {
    stage().session.reset();
    if (!stage().surface) return emit(view, failure(stream.session, NOT_SUPPORTED_ERROR, "there's no surface"));
    stage().session = std::make_unique<Session>(stream, stage().surface.QueryInterface<ui::ISurfaceView>(), stage().subtitles);
}

// Every command names its session, and one for a session that's gone is dropped.
void run(View<ui::IView> view, StringView command, View<rx::IJsArray> args) {
    auto const id = args->getInt(0);
    if (command == "open") {
        return open(view, {id, args->getString(1).c_str(), args->getDouble(2), args->getBool(3), args->getDouble(4), args->getBool(5),
                           static_cast<int32_t>(args->getInt(6)), args->getBool(7)});
    }
    auto& session = stage().session;
    if (!session || session->id != id) return;
    if (command == "close") session.reset();
    else if (command == "play") session->play();
    else if (command == "pause") session->pause();
    else if (command == "seek") session->seek(args->getDouble(1));
    else if (command == "setVolume") session->setVolume(args->getDouble(1), args->getBool(2));
    else if (command == "setRate") session->setRate(args->getDouble(1));
    else if (command == "selectAudio") session->selectAudio(args->getInt(1));
    else if (command == "selectSubtitle") session->selectSubtitle(args->getInt(1));
}

void startEngine() {
    static bool started = false;
    if (std::exchange(started, true)) return;
    std::string const cache = "/cache";
    auto const* const calls = prismatic_vega_calls([](char const* line) { APMF_LOG(PlayerLogger, INFO) << line; });
    auto const status = prismatic_engine_vega_init(calls, cache.data(), cache.size());
    if (status) APMF_LOG(PlayerLogger, ERROR) << "the engine didn't start: " << status;
}

struct VideoManager : ApmfBase<VideoManager, rx::IViewManager, rx::ILayoutDelegate, rx::IContextDelegate, rx::ICommandDispatchDelegate> {
    Ptr<ui::IView> makeView() {
        startEngine();
        return viewModule()->makeMediaSurfaceView(listener_);
    }
    void updateLayout(View<ui::IView> view, View<rx::ILayout> layout) { view->setSize(layout->getContentFrame()->getSize()); }
    void updateContext(View<rx::IContext> context) { stage().emitter = context->getEventEmitter(); }
    void dispatchCommand(View<ui::IView> view, StringView command, View<rx::IJsArray> args) {
        guarded("a command", [&] { run(view, command, args); });
    }
    Ptr<ui::ISurfaceViewListener> const listener_ = Ptr<SurfaceEvents>::Make();
};

struct SubtitleManager : ApmfBase<SubtitleManager, rx::IViewManager, rx::ILayoutDelegate> {
    Ptr<ui::IView> makeView() {
        startEngine();
        stage().subtitles = prismatic_vega_subtitle_view();
        return stage().subtitles.view;
    }
    void updateLayout(View<ui::IView> view, View<rx::ILayout> layout) { view->setSize(layout->getContentFrame()->getSize()); }
};

struct Factory : ApmfBase<Factory, rx::IViewManagerFactory> {
    Ptr<rx::IViewManager> makeViewManager(StringView name) {
        if (name == "MoonfinVideo") return Ptr<VideoManager>::Make();
        if (name == "MoonfinSubtitles") return Ptr<SubtitleManager>::Make();
        throw apmf::InvalidArgumentError("unknown view");
    }
};

}  // namespace

APMF_COMPONENT("/org.moonfin.player", Factory);
