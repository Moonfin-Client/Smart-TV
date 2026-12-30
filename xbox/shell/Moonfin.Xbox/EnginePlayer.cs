using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Windows.Data.Json;
using Windows.Foundation;
using Windows.UI.Xaml;
using Windows.UI.Xaml.Controls;

namespace Moonfin.Xbox
{
    // The Prismatic Engine, drawn behind the WebView.
    //
    // The page drives it with the same PLAYER_* messages as the console's own player, and
    // takes it by opening a stream with engine set. It draws the subtitles too, and gets
    // them, their look and the picture's place from the messages Bridge.cs lists for it.
    // One stream has a picture, and any number of others play sound beside it.
    // Everything here runs on the UI thread. The engine reads, decodes and draws on
    // threads of its own.
    internal sealed class EnginePlayer
    {
        private readonly Panel above;
        private readonly UIElement backdrop;
        private readonly Action<string, IJsonValue> send;
        private readonly Func<string, bool> acceptsUntrusted;
        private readonly Dictionary<double, EngineStream> sounds = new Dictionary<double, EngineStream>();
        // What the page asked of a film while the display was still switching for it
        private readonly List<PageMessage> early = new List<PageMessage>();

        private double session = -1;
        private EngineStream film;
        // Where the picture goes, in shares of the screen
        private Rect rect = new Rect(0, 0, 1, 1);

        // The picture goes right under above, which holds the WebView.
        public EnginePlayer(Panel above, UIElement backdrop, Action<string, IJsonValue> send, Func<string, bool> acceptsUntrusted)
        {
            this.above = above;
            this.backdrop = backdrop;
            this.send = send;
            this.acceptsUntrusted = acceptsUntrusted;
        }

        // True when the message was for the engine.
        public bool Handle(PageMessage message)
        {
            JsonObject payload = message.Payload;
            if (payload == null) return false;
            double of = payload.GetNamedNumber("session", -1);
            bool current = session >= 0 && of == session;
            switch (message.Type)
            {
                case "PLAYER_FONT":
                    EngineStream.AddFont(payload.GetNamedString("name"), payload.GetNamedString("data"));
                    return true;
                case "PLAYER_OPEN":
                    if (!payload.GetNamedBoolean("engine", false)) return false;
                    if (payload.GetNamedBoolean("sound", false)) OpenSound(of, payload);
                    else OpenFilm(of, payload);
                    MainPage.Current?.Reply(message, Bridge.Ok(), null);
                    return true;
                case "PLAYER_SET_RECT":
                    // The page lays a picture out just before it opens the stream.
                    rect = new Rect(payload.GetNamedNumber("x", 0) / 100, payload.GetNamedNumber("y", 0) / 100, payload.GetNamedNumber("width", 100) / 100, payload.GetNamedNumber("height", 100) / 100);
                    if (!current) return false;
                    film?.Lay(rect);
                    return true;
            }
            if (!current && !sounds.ContainsKey(of)) return false;
            if (message.Type == "PLAYER_CLOSE") Close(of, message);
            else if (!current) sounds[of].Run(message.Type, payload);
            else if (film != null) film.Run(message.Type, payload);
            else early.Add(message);
            return true;
        }

        private void OpenSound(double opening, JsonObject payload)
        {
            var sound = new EngineStream(payload, (kind, news) => Push(opening, kind, news), acceptsUntrusted);
            sounds[opening] = sound;
            if (!sound.Open(payload, null, rect)) Push(opening, "error", Bridge.PlayerError(4, "The engine could not open the sound"));
        }

        private async void OpenFilm(double opening, JsonObject payload)
        {
            ReleaseFilm();
            session = opening;
            backdrop.Visibility = Visibility.Visible;
            try
            {
                if (payload.GetNamedBoolean("hdr10", false) && DisplayModes.DisplayHasHdr10())
                {
                    JsonObject answer = await DisplayModes.SetForHdr10Async();
                    answer.SetNamedValue("hdr", JsonValue.CreateStringValue("hdr10"));
                    if (session == opening) Push(opening, "display", answer);
                }
                else
                {
                    await DisplayModes.RestoreAsync();
                }
                if (session != opening)
                {
                    // The page closed it while the display was switching
                    if (session < 0) await DisplayModes.RestoreAsync();
                    return;
                }
                film = new EngineStream(payload, (kind, news) => Push(opening, kind, news), acceptsUntrusted);
                if (!film.Open(payload, above, rect))
                {
                    Push(opening, "error", Bridge.PlayerError(4, "The engine could not open the stream"));
                    return;
                }
                foreach (PageMessage waited in early) film.Run(waited.Type, waited.Payload);
                early.Clear();
            }
            catch (Exception ex)
            {
                HostLog.Write("engine", "Could not open the stream: " + ex.Message);
                if (session == opening) Push(opening, "error", Bridge.PlayerError(4, ex.Message));
            }
        }

        private async void Close(double closing, PageMessage message)
        {
            if (closing == session) await CloseFilmAsync();
            else CloseSound(closing);
            MainPage.Current?.Reply(message, Bridge.Ok(), null);
        }

        // Lets go of whatever is open, puts the display back and tells the page.
        public async Task CloseAsync()
        {
            foreach (double sound in sounds.Keys.ToList()) CloseSound(sound);
            await CloseFilmAsync();
        }

        private void CloseSound(double closing)
        {
            sounds[closing].Dispose();
            sounds.Remove(closing);
            Push(closing, "closed", new JsonObject());
        }

        private async Task CloseFilmAsync()
        {
            if (session < 0) return;
            double closing = session;
            ReleaseFilm();
            await DisplayModes.RestoreAsync();
            Push(closing, "closed", new JsonObject());
        }

        private void ReleaseFilm()
        {
            if (session >= 0) backdrop.Visibility = Visibility.Collapsed;
            session = -1;
            early.Clear();
            film?.Dispose();
            film = null;
        }

        private void Push(double of, string kind, JsonObject payload)
        {
            send("PLAYER_EVENT", Bridge.PlayerEvent(of, kind, payload));
        }
    }
}
