using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using Windows.ApplicationModel;
using Windows.Data.Json;
using Windows.Foundation;
using Windows.Storage;
using Windows.UI.Xaml;
using Windows.UI.Xaml.Controls;

namespace Moonfin.Xbox
{
    // One stream in the Prismatic Engine, from its opening until Dispose. What becomes of it
    // goes to report, as the events of the page's PLAYER_EVENT.
    internal sealed class EngineStream : IDisposable
    {
        private static readonly TimeSpan TickInterval = TimeSpan.FromMilliseconds(50);
        private const int TicksPerTimeUpdate = 5;

        private readonly Action<string, JsonObject> report;
        private readonly Func<string, bool> acceptsUntrusted;
        private readonly DispatcherTimer watcher = new DispatcherTimer();
        private readonly Engine.Event[] events = new Engine.Event[8];
        private readonly byte[] line = new byte[1024];
        private readonly double startSeconds;

        private ulong media;
        // Only a stream with a picture has these.
        private ulong place;
        private SwapChainPanel panel;
        private Rect rect;
        private uint fit;
        private int scale;

        private bool paused;
        private int held;
        private bool answersPlay;
        private uint seek;
        private double seekTarget;
        private bool seeking;
        private bool opened;
        private bool started;
        private bool shown;
        private bool waiting;
        private bool over;
        private string told;
        private int tick;

        public EngineStream(JsonObject options, Action<string, JsonObject> report, Func<string, bool> acceptsUntrusted)
        {
            this.report = report;
            this.acceptsUntrusted = acceptsUntrusted;
            paused = !options.GetNamedBoolean("autoplay", false);
            startSeconds = options.GetNamedNumber("startSeconds", 0);
            watcher.Interval = TickInterval;
            watcher.Tick += (sender, args) => Watch();
        }

        // False when the engine wouldn't take it. The picture goes right under above, and a
        // stream without one gets null.
        public bool Open(JsonObject options, Panel above, Rect at)
        {
            string url = Bridge.NamedString(options, "url");
            // The page cuts a trailer's playlist down and hands it over as a data address.
            if (!Uri.TryCreate(url, UriKind.Absolute, out Uri uri) || (uri.Scheme != "http" && uri.Scheme != "https" && uri.Scheme != "data")) return false;
            using (var text = new Engine.Text(url))
            {
                Engine.HttpRequest request = RequestFor(text, acceptsUntrusted(uri.Authority));
                if (options.GetNamedBoolean("live", false)) request.Flags |= Engine.Endless;
                if (Engine.prismatic_engine_media_open_url_at_track(ref request, Micros(startSeconds), -1, out media) != 0) return false;
            }
            if (above != null && !AddPicture(above, at)) return false;
            if (options.GetNamedBoolean("passthrough", false)) Engine.prismatic_engine_media_set_passthrough(media, Engine.EveryPassthroughCodec);
            if (Engine.prismatic_engine_create_audio_output(out ulong sound) != 0 || Engine.prismatic_engine_attach_output(media, sound) != 0) return false;
            if (paused) Engine.prismatic_engine_media_pause(media);
            SetVolume(options);
            watcher.Start();
            return true;
        }

        private bool AddPicture(Panel above, Rect at)
        {
            var parent = (Panel)above.Parent;
            panel = new SwapChainPanel { IsHitTestVisible = false, HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Top };
            parent.Children.Insert(parent.Children.IndexOf(above), panel);
            IntPtr native = Marshal.GetIUnknownForObject(panel);
            ulong picture;
            try
            {
                if (Engine.prismatic_engine_create_surface_video_output(0, (ulong)native.ToInt64(), 0, 0, out picture, out place) != 0) return false;
            }
            finally
            {
                Marshal.Release(native);
            }
            scale = DisplayModes.PixelsPerUnit(parent.ActualWidth);
            Lay(at);
            return Engine.prismatic_engine_attach_output(media, picture) == 0;
        }

        // Ends the stream right away. The engine draws in the panel until it's destroyed.
        public void Dispose()
        {
            watcher.Stop();
            if (media != 0) Engine.prismatic_engine_media_destroy(media);
            if (place != 0) Engine.prismatic_engine_release_surface(place);
            if (panel != null) ((Panel)panel.Parent).Children.Remove(panel);
            media = place = 0;
            panel = null;
        }

        // Puts the picture at this part of the screen, in shares of it.
        public void Lay(Rect at)
        {
            rect = at;
            if (panel == null) return;
            var parent = (FrameworkElement)panel.Parent;
            panel.Margin = new Thickness(rect.X * parent.ActualWidth, rect.Y * parent.ActualHeight, 0, 0);
            panel.Width = Math.Round(rect.Width * parent.ActualWidth);
            panel.Height = Math.Round(rect.Height * parent.ActualHeight);
            Engine.prismatic_engine_place_surface(place, 0, 0, (int)panel.Width, (int)panel.Height, scale, fit);
        }

        public void Run(string type, JsonObject payload)
        {
            bool second = payload.GetNamedBoolean("second", false);
            switch (type)
            {
                case "PLAYER_PLAY":
                    paused = false;
                    // The page waits for this to be answered even when it changes nothing.
                    answersPlay = true;
                    Engine.prismatic_engine_media_play(media);
                    break;
                case "PLAYER_PAUSE":
                    paused = true;
                    Engine.prismatic_engine_media_pause(media);
                    break;
                case "PLAYER_SEEK":
                    seekTarget = Math.Max(0, payload.GetNamedNumber("seconds", 0));
                    seeking = Engine.prismatic_engine_media_seek_tracked(media, Micros(seekTarget), out seek) == 0;
                    break;
                case "PLAYER_SET_VOLUME":
                    SetVolume(payload);
                    break;
                case "PLAYER_SELECT_AUDIO":
                    Engine.prismatic_engine_media_select_audio_track_number(media, (int)payload.GetNamedNumber("index", -1));
                    break;
                case "PLAYER_SELECT_SUBTITLE":
                    int index = (int)payload.GetNamedNumber("index", -1);
                    if (second) Engine.prismatic_engine_media_select_second_subtitle_track(media, index);
                    else Engine.prismatic_engine_media_select_subtitle_track(media, index);
                    break;
                case "PLAYER_SUBTITLE_FILE":
                    OpenSubtitle(second, payload.GetNamedString("url"));
                    break;
                case "PLAYER_SUBTITLE_DELAY":
                    long delay = Micros(payload.GetNamedNumber("seconds", 0));
                    if (second) Engine.prismatic_engine_media_set_second_subtitle_delay(media, delay);
                    else Engine.prismatic_engine_media_set_subtitle_delay(media, delay);
                    break;
                case "PLAYER_SUBTITLE_STYLE":
                    SetSubtitleStyle(second, payload);
                    break;
                case "PLAYER_COVERED":
                    Engine.prismatic_engine_media_set_subtitle_clearance(media, payload.GetNamedNumber("clearance", 0));
                    break;
                case "PLAYER_ZOOM":
                    string zoom = Bridge.NamedString(payload, "zoom");
                    fit = zoom == "fill" ? 1u : zoom == "stretch" ? 2u : 0u;
                    Lay(rect);
                    break;
            }
        }

        private void SetVolume(JsonObject payload)
        {
            double volume = payload.GetNamedBoolean("muted", false) ? 0 : payload.GetNamedNumber("volume", 1);
            Engine.prismatic_engine_media_set_volume(media, (float)volume);
        }

        private void OpenSubtitle(bool second, string url)
        {
            bool untrusted = Uri.TryCreate(url, UriKind.Absolute, out Uri uri) && acceptsUntrusted(uri.Authority);
            using (var text = new Engine.Text(url))
            {
                Engine.HttpRequest request = RequestFor(text, untrusted);
                if (second) Engine.prismatic_engine_media_open_second_subtitle_url(media, ref request);
                else Engine.prismatic_engine_media_open_subtitle_url(media, ref request);
            }
        }

        private static Engine.HttpRequest RequestFor(Engine.Text url, bool untrusted)
        {
            return new Engine.HttpRequest
            {
                Size = (uint)Marshal.SizeOf<Engine.HttpRequest>(),
                Url = url.At,
                UrlLength = url.Length,
                Flags = untrusted ? Engine.AllowUntrusted : 0
            };
        }

        private void SetSubtitleStyle(bool second, JsonObject from)
        {
            string face = Bridge.NamedString(from, "font");
            bool bold = from.GetNamedBoolean("bold", false);
            // The app's own faces, which build.mjs puts there, until the page has sent the picked one
            bool own = string.IsNullOrEmpty(face);
            string folder = own ? Path.Combine(Package.Current.InstalledLocation.Path, "engine-fonts") : FontFolder(face + (bold ? " bold" : " regular"));
            using (var font = new Engine.Text(own ? (bold ? "Roboto" : "Roboto Medium") : face))
            using (var fonts = new Engine.Text(folder))
            {
                var style = new Engine.SubtitleStyle
                {
                    Size = (uint)Marshal.SizeOf<Engine.SubtitleStyle>(),
                    Flags = (bold ? Engine.Bold : 0) | (from.GetNamedBoolean("boxed", false) ? Engine.Boxed : 0),
                    Font = font.At,
                    FontLength = font.Length,
                    FontsFolder = fonts.At,
                    FontsFolderLength = fonts.Length,
                    TextSize = from.GetNamedNumber("size"),
                    Color = (uint)from.GetNamedNumber("color"),
                    OutlineColor = (uint)from.GetNamedNumber("outlineColor"),
                    Outline = from.GetNamedNumber("outline"),
                    BackColor = (uint)from.GetNamedNumber("backColor"),
                    Shadow = from.GetNamedNumber("shadow"),
                    Blur = from.GetNamedNumber("blur"),
                    Margin = from.GetNamedNumber("margin"),
                    ScriptScale = from.GetNamedNumber("scriptScale")
                };
                if (second) Engine.prismatic_engine_media_set_second_subtitle_style(media, ref style);
                else Engine.prismatic_engine_media_set_subtitle_style(media, ref style);
            }
        }

        // Each face has a folder of its own, since the engine only reads a folder again when a
        // style names another one.
        private static string FontFolder(string name)
        {
            return Path.Combine(ApplicationData.Current.TemporaryFolder.Path, "subtitle-fonts", name);
        }

        public static void AddFont(string name, string data)
        {
            if (name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || name.Trim('.', ' ').Length == 0) throw new ArgumentException("A font's name is no path");
            string folder = FontFolder(name);
            Directory.CreateDirectory(folder);
            File.WriteAllBytes(Path.Combine(folder, "font.ttf"), Convert.FromBase64String(data));
        }

        private void Watch()
        {
            TakeLog();
            int before = held;
            Engine.prismatic_engine_media_is_paused(media, out held);
            Engine.prismatic_engine_media_pump(media, events, (uint)events.Length, out uint count);
            for (int i = 0; i < count; i++) Hear(events[i]);
            if (!opened || over) return;

            // The engine can pause by itself. Only a change counts, because it takes a play or a pause from the page a
            // moment later.
            if (held != before && !answersPlay) paused = held == 1;

            // Sound without a picture has no first picture to go by.
            if (!started) started = Position() > startSeconds;
            if (started && !shown)
            {
                shown = true;
                Report("loadeddata");
            }
            string state = paused ? "paused" : started && !waiting ? "playing" : "waiting";
            if (answersPlay || state != told) Report(state);
            else if (!paused && tick % TicksPerTimeUpdate == 0) Report("timeupdate");
            answersPlay = false;
            told = state;
            tick++;
        }

        private void Hear(Engine.Event heard)
        {
            switch (heard.Kind)
            {
                case Engine.EventOpened:
                    opened = true;
                    Report("opened");
                    break;
                case Engine.EventFirstPresented:
                    started = true;
                    break;
                case Engine.EventBuffering:
                    waiting = heard.Code == 1;
                    break;
                case Engine.EventSeekSettled:
                    started = true;
                    if (!seeking || heard.Code != seek) break;
                    seeking = false;
                    Report("seeked");
                    break;
                case Engine.EventSubtitleLoaded:
                    // The first track's file reports 0 when it couldn't be read, and the second one's 2.
                    if (heard.Code == 0 || heard.Code == 2) Report("subtitleFailed");
                    break;
                case Engine.EventAudioUnsupported:
                    Report("audioUnsupported");
                    break;
                case Engine.EventAudioWaiting:
                    Report(heard.Code == 1 ? "audioWaiting" : "audioResumed");
                    break;
                case Engine.EventExpired:
                    // Without an answer the engine would wait 30 seconds before it fails.
                    Engine.prismatic_engine_media_renew(media, IntPtr.Zero);
                    break;
                case Engine.EventEnded:
                    over = true;
                    Report("ended");
                    break;
                case Engine.EventFailed:
                    over = true;
                    report("error", Bridge.PlayerError(ErrorCode(heard.Code), "engine failure " + heard.Code));
                    break;
            }
        }

        // The codes of a page's MediaError: 2 for the network, 3 for decoding, 4 for a stream it can't play.
        private static int ErrorCode(uint failure)
        {
            switch (failure)
            {
                case Engine.ErrorNetwork:
                case Engine.ErrorExpired:
                case Engine.ErrorUntrusted:
                case Engine.ErrorCertificateRefused:
                    return 2;
                case Engine.ErrorOpen:
                case Engine.ErrorUnsupported:
                    return 4;
                default:
                    return 3;
            }
        }

        private void TakeLog()
        {
            while (Engine.prismatic_engine_take_log(line, (uint)line.Length, out uint length) == 0 && length > 0)
            {
                HostLog.Write("engine", Encoding.UTF8.GetString(line, 0, (int)length));
            }
        }

        private static long Micros(double seconds)
        {
            return (long)(seconds * 1e6);
        }

        private double Position()
        {
            Engine.prismatic_engine_media_position(media, out long at);
            return at / 1e6;
        }

        private void Report(string kind)
        {
            Engine.prismatic_engine_media_duration(media, out long length);
            Engine.prismatic_engine_media_buffered(media, out long end);
            var payload = new JsonObject();
            // While a seek is on its way the page thinks playback is at its target.
            payload.SetNamedValue("position", JsonValue.CreateNumberValue(seeking ? seekTarget : Position()));
            payload.SetNamedValue("buffered", JsonValue.CreateNumberValue(end / 1e6));
            payload.SetNamedValue("duration", length > 0 ? JsonValue.CreateNumberValue(length / 1e6) : JsonValue.CreateNullValue());
            report(kind, payload);
        }
    }
}
