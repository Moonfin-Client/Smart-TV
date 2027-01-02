using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using Windows.ApplicationModel;

namespace Moonfin.Xbox
{
    // The calls of the Prismatic Engine this host makes, as prismatic_engine.h has them.
    // Text goes to the engine as UTF-8 that it copies, and times are in microseconds.
    internal static class Engine
    {
        private const string Library = "prismatic_ffi.dll";

        public const uint EventOpened = 3;
        public const uint EventFirstPresented = 4;
        public const uint EventSeekSettled = 5;
        public const uint EventEnded = 6;
        public const uint EventFailed = 7;
        public const uint EventExpired = 9;
        public const uint EventBuffering = 10;
        public const uint EventSubtitleLoaded = 11;
        public const uint EventAudioUnsupported = 14;
        public const uint EventAudioWaiting = 16;

        public const uint ErrorOpen = 1;
        public const uint ErrorUnsupported = 2;
        public const uint ErrorNetwork = 7;
        public const uint ErrorExpired = 8;
        public const uint ErrorUntrusted = 9;
        public const uint ErrorCertificateRefused = 10;

        public const ulong AllowUntrusted = 1;
        public const ulong Endless = 2;

        public const uint Bold = 1;
        public const uint Boxed = 2;

        // AC-3, E-AC-3, DTS, DTS-HD and TrueHD
        public const uint EveryPassthroughCodec = 31;

        // Only a package that was built with the engine has it.
        public static readonly bool IsPackaged = File.Exists(Path.Combine(Package.Current.InstalledLocation.Path, Library));

        [StructLayout(LayoutKind.Sequential)]
        public struct Event
        {
            public uint Size;
            public uint Kind;
            public uint Code;
            public ulong Seq;
            public ulong TimestampMicros;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct HttpRequest
        {
            public uint Size;
            public IntPtr Url;
            public uint UrlLength;
            public IntPtr Headers;
            public uint HeaderCount;
            public ulong Flags;
            public IntPtr ClientChain;
            public uint ClientChainLength;
            public IntPtr ClientKey;
            public uint ClientKeyLength;
            public IntPtr AcceptedCertificate;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct SubtitleStyle
        {
            public uint Size;
            public uint Flags;
            public IntPtr Font;
            public uint FontLength;
            public IntPtr FontsFolder;
            public uint FontsFolderLength;
            public double TextSize;
            public uint Color;
            public uint OutlineColor;
            public double Outline;
            public uint BackColor;
            public double Shadow;
            public double Blur;
            public double Margin;
            public double ScriptScale;
        }

        // Text the engine reads during a call.
        public sealed class Text : IDisposable
        {
            public readonly IntPtr At;
            public readonly uint Length;

            public Text(string text)
            {
                byte[] bytes = Encoding.UTF8.GetBytes(text);
                At = Marshal.AllocHGlobal(bytes.Length);
                Marshal.Copy(bytes, 0, At, bytes.Length);
                Length = (uint)bytes.Length;
            }

            public void Dispose()
            {
                Marshal.FreeHGlobal(At);
            }
        }

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_open_url_at_track(ref HttpRequest request, long start, int audio, out ulong media);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_renew(ulong media, IntPtr noRequest);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_destroy(ulong media);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_create_surface_video_output(ulong display, ulong surface, ulong redraw, ulong redrawArgument, out ulong output, out ulong place);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_place_surface(ulong place, int x, int y, int width, int height, int scale, uint fit);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_release_surface(ulong place);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_create_audio_output(out ulong output);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_attach_output(ulong media, ulong output);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_play(ulong media);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_pause(ulong media);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_is_paused(ulong media, out int paused);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_seek_tracked(ulong media, long target, out uint seek);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_set_volume(ulong media, float volume);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_set_passthrough(ulong media, uint codecs);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_select_audio_track_number(ulong media, int number);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_select_subtitle_track(ulong media, int index);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_select_second_subtitle_track(ulong media, int index);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_open_subtitle_url(ulong media, ref HttpRequest request);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_open_second_subtitle_url(ulong media, ref HttpRequest request);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_set_subtitle_delay(ulong media, long delay);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_set_second_subtitle_delay(ulong media, long delay);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_set_subtitle_style(ulong media, ref SubtitleStyle style);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_set_second_subtitle_style(ulong media, ref SubtitleStyle style);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_set_subtitle_clearance(ulong media, double share);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_pump(ulong media, [Out] Event[] events, uint max, out uint count);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_position(ulong media, out long at);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_duration(ulong media, out long length);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_media_buffered(ulong media, out long end);

        [DllImport(Library, ExactSpelling = true)]
        public static extern int prismatic_engine_take_log([Out] byte[] line, uint capacity, out uint length);
    }
}
