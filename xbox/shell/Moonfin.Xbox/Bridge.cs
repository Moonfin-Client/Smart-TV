using Windows.Data.Json;

namespace Moonfin.Xbox
{
    // One message from the page, already checked for shape.
    internal sealed class PageMessage
    {
        public string Type;
        // Set when the page wants an answer, and repeated in the reply.
        public double? Id;
        // Null when the page sent none, or sent something that isn't an object.
        public JsonObject Payload;
    }

    // Messages between the web app and this host.
    //
    // The page talks to the host with window.chrome.webview.postMessage, which is
    // given one JSON string. The host talks to the page by running a script that
    // dispatches a moonfin:xbox CustomEvent on window. Both directions carry the same
    // envelope, and the version lets either side refuse what it doesn't understand.
    // The page side is src/platform/xbox/bridge.js.
    //
    // Page to host:
    //   EXIT_APP
    //   KEEP_DISPLAY_ACTIVE  {active}
    //   PLAYBACK_SESSION     {stopUrl, headers, body} or null
    //   ALLOW_INSECURE_HOST  {host}
    //   MEMORY               (answered with {usage, limit, level})
    //   SAVE_REPORT          {text} (answered with {path}), from the probe page
    //   DISPLAY_GET_MODES    (answered with the display as in the boot data)
    //   DISPLAY_SET_FOR_MEDIA {hdr: "hdr10"} (answered with {ok, mode, reason})
    //   DISPLAY_RESTORE      (answered with {ok})
    //   PLAYER_OPEN          {session, url, hls, reader, fallback, hdr10, dolbyVision, passthrough, startSeconds, autoplay, volume, muted, subtitle}
    //                        (answered with {ok}), reader "system" to open a file without FFmpeg, fallback to try FFmpeg
    //                        when that fails, hdr10 for a file that reader can't say is HDR10, dolbyVision the
    //                        film's Dolby Vision profile, and passthrough to hand the sound on as it is
    //   PLAYER_CLOSE         {session} (answered with {ok})
    //   PLAYER_PLAY, PLAYER_PAUSE {session}
    //   PLAYER_SEEK          {session, seconds}
    //   PLAYER_SET_VOLUME    {session, volume, muted}
    //   PLAYER_SELECT_AUDIO  {session, index}
    //   PLAYER_SELECT_SUBTITLE {session, index}
    //   PLAYER_SET_RECT      {session, x, y, width, height}
    //   PLAYER_GET_STATE     (answered with where the player is)
    //
    //   A stream opened with engine set plays in the Prismatic Engine (EnginePlayer), which takes the messages above except
    //   PLAYER_GET_STATE, and the ones here. Its PLAYER_OPEN also has live, and sound for a stream without a picture.
    //   It has no reader, fallback, dolbyVision, hls or subtitle. Its rect is in percent of the screen, and can come
    //   before the stream it is for.
    //   PLAYER_ZOOM          {session, zoom: "fit" | "fill" | "stretch"}
    //   PLAYER_SELECT_SUBTITLE {session, second, index}, counted within the file's subtitles
    //   PLAYER_SUBTITLE_FILE {session, second, url}
    //   PLAYER_SUBTITLE_DELAY {session, second, seconds}
    //   PLAYER_SUBTITLE_STYLE {session, second, font, bold, boxed, size, color, outlineColor, outline, backColor, shadow, blur, margin, scriptScale}
    //   PLAYER_COVERED       {session, clearance}, the share of the picture the page's controls cover from its bottom
    //   PLAYER_FONT          {name, data}, a subtitle face as base64
    //
    //   SOCKET_OPEN          {id, url, protocols}, a WebSocket the host opens (SocketRelay)
    //   SOCKET_SEND          {id, data}
    //   SOCKET_CLOSE         {id, code, reason}
    //   HTTP_REQUEST         {id, url, method, headers, body, timeoutMs, quiet, redirect}, a request the host makes (HttpRelay),
    //                        where quiet suppresses scan errors and redirect "error" returns the first response
    //
    // Host to page:
    //   APP_STATE    {state: "active" | "background"}
    //   NETWORK      {connected, ip}
    //   KEY          {key}
    //   PLAYER_EVENT {session, event, ...} for opened, playing, paused, waiting, timeupdate,
    //                seeked, ended, audioTracks, natural, display, error and closed, and from the engine
    //                loadeddata, subtitleFailed, audioUnsupported, audioWaiting and audioResumed too.
    //                audioUnsupported ahead of opened means the film plays without sound, and after that
    //                it means a switch was turned down and the old track plays on. audioWaiting comes when
    //                the sound device takes no sound, and audioResumed when it does again.
    //   SOCKET_OPENED  {id, protocol}
    //   SOCKET_MESSAGE {id, data}
    //   SOCKET_CLOSED  {id, code, reason}, also for a socket that failed to open (1006)
    //   HTTP_RESPONSE  {id, status, body, headers, failure, redirected}, status 0 when nothing answered,
    //                  failure "certificate" or "timeout" when that's why, and redirected when a server
    //                  already answered with a redirect
    //   REPLY        the answer to a message that carried an id
    internal static class Bridge
    {
        public const int Version = 1;
        public const string PageEvent = "moonfin:xbox";

        // The longest thing the page sends is a diagnostic report through HttpRelay. Moonbase takes
        // up to 1 MiB, and this leaves room for the JSON escaping. A longer message is dropped unread.
        public const int MaxMessageLength = 4 * 1024 * 1024;

        public static PageMessage Parse(string raw)
        {
            if (string.IsNullOrEmpty(raw) || raw.Length > MaxMessageLength) return null;
            if (!JsonObject.TryParse(raw, out JsonObject envelope)) return null;

            IJsonValue version = Named(envelope, "v");
            if (version == null || version.ValueType != JsonValueType.Number || version.GetNumber() != Version) return null;

            IJsonValue type = Named(envelope, "type");
            if (type == null || type.ValueType != JsonValueType.String) return null;

            var message = new PageMessage { Type = type.GetString() };

            IJsonValue id = Named(envelope, "id");
            if (id != null && id.ValueType == JsonValueType.Number) message.Id = id.GetNumber();

            IJsonValue payload = Named(envelope, "payload");
            if (payload != null && payload.ValueType == JsonValueType.Object) message.Payload = payload.GetObject();

            return message;
        }

        // A script for ExecuteScriptAsync that hands the page one message.
        public static string ToPageScript(string type, IJsonValue payload)
        {
            return DispatchScript(Envelope(type, payload));
        }

        // The answer to a page message that carried an id. A null error means it went well.
        public static string ReplyScript(double id, IJsonValue payload, string error)
        {
            JsonObject envelope = Envelope("REPLY", payload);
            envelope.SetNamedValue("id", JsonValue.CreateNumberValue(id));
            if (error != null) envelope.SetNamedValue("error", JsonValue.CreateStringValue(error));
            return DispatchScript(envelope);
        }

        // Runs before any page code, so the app can read the console and its address
        // synchronously at boot instead of waiting on a message round trip.
        public static string BootScript(JsonObject data)
        {
            data.SetNamedValue("v", JsonValue.CreateNumberValue(Version));
            return "window.__MOONFIN_XBOX__ = " + data.Stringify() + ";";
        }

        // The named value, or null when the object has none by that name.
        public static IJsonValue Named(JsonObject source, string name)
        {
            return source != null && source.ContainsKey(name) ? source.GetNamedValue(name) : null;
        }

        public static string NamedString(JsonObject source, string name)
        {
            IJsonValue value = Named(source, name);
            return value != null && value.ValueType == JsonValueType.String ? value.GetString() : null;
        }

        public static JsonObject Ok()
        {
            var payload = new JsonObject();
            payload.SetNamedValue("ok", JsonValue.CreateBooleanValue(true));
            return payload;
        }

        // What a player's error event says. The code is one of the page's MediaError.
        public static JsonObject PlayerError(int code, string message)
        {
            var payload = new JsonObject();
            payload.SetNamedValue("code", JsonValue.CreateNumberValue(code));
            payload.SetNamedValue("message", JsonValue.CreateStringValue(message ?? ""));
            return payload;
        }

        // Makes payload that of a PLAYER_EVENT.
        public static JsonObject PlayerEvent(double session, string kind, JsonObject payload)
        {
            payload.SetNamedValue("session", JsonValue.CreateNumberValue(session));
            payload.SetNamedValue("event", JsonValue.CreateStringValue(kind));
            return payload;
        }

        private static JsonObject Envelope(string type, IJsonValue payload)
        {
            var envelope = new JsonObject();
            envelope.SetNamedValue("v", JsonValue.CreateNumberValue(Version));
            envelope.SetNamedValue("type", JsonValue.CreateStringValue(type));
            if (payload != null) envelope.SetNamedValue("payload", payload);
            return envelope;
        }

        private static string DispatchScript(JsonObject envelope)
        {
            return "window.dispatchEvent(new CustomEvent(" + JsonValue.CreateStringValue(PageEvent).Stringify() + ", {detail: " + envelope.Stringify() + "}));";
        }
    }
}
