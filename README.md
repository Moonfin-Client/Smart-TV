<h1 align="center">Moonfin for Smart-TVs</h1>
<h3 align="center">Premium Jellyfin, Emby, Plex and Silo client for webOS and Tizen TVs, Fire TV and Xbox</h3>

---

<p align="center">
   <img width="1920" height="1080" alt="splash-background" src="https://github.com/Moonfin-Client/.github/blob/main/logo.png" />
</p>

[![License](https://img.shields.io/github/license/Moonfin-Client/Smart-TV.svg)](https://github.com/Moonfin-Client/Smart-TV)
[![Release](https://img.shields.io/github/release/Moonfin-Client/Smart-TV.svg)](https://github.com/Moonfin-Client/Smart-TV/releases)
[![github](https://img.shields.io/github/downloads/Moonfin-Client/Smart-TV/total?logo=github&label=Downloads)](https://github.com/Moonfin-Client/Smart-TV/releases)
[![Amazon Appstore](https://img.shields.io/badge/Amazon%20Appstore-FF9900?logo=amazon&logoColor=white)](https://www.amazon.com/Moonfin/dp/B0H76BG3DW)
[![Microsoft Store](https://img.shields.io/badge/Microsoft%20Store-107C10?logo=data:image/svg%2Bxml;base64,PHN2ZyByb2xlPSJpbWciIHZpZXdCb3g9IjAgMCAyNCAyNCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cGF0aCBmaWxsPSIjZmZmIiBkPSJNNC4xMDIgMjEuMDMzQzYuMjExIDIyLjg4MSA4Ljk3NyAyNCAxMiAyNGMzLjAyNiAwIDUuNzg5LTEuMTE5IDcuOTAyLTIuOTY3IDEuODc3LTEuOTEyLTQuMzE2LTguNzA5LTcuOTAyLTExLjQxNy0zLjU4MiAyLjcwOC05Ljc3OSA5LjUwNS03Ljg5OCAxMS40MTd6bTExLjE2LTE0LjQwNmMyLjUgMi45NjEgNy40ODQgMTAuMzEzIDYuMDc2IDEyLjkxMkMyMy4wMDIgMTcuNDggMjQgMTQuODYxIDI0IDEyLjAwNGMwLTMuMzQtMS4zNjUtNi4zNjItMy41Ny04LjUzNiAwIDAtLjAyNy0uMDIyLS4wODItLjA0Mi0uMDYzLS4wMjItLjE1Mi0uMDQ1LS4yODEtLjA0NS0uNTkyIDAtMS45ODUuNDM0LTQuODA1IDMuMjQ2ek0zLjY1NCAzLjQyNmMtLjA1Ny4wMi0uMDgyLjA0MS0uMDg2LjA0MkMxLjM2NSA1LjY0MiAwIDguNjY0IDAgMTIuMDA0YzAgMi44NTQuOTk4IDUuNDczIDIuNjYxIDcuNTMzLTEuNDAxLTIuNjA1IDMuNTc5LTkuOTUxIDYuMDgtMTIuOTEtMi44Mi0yLjgxMy00LjIxNi0zLjI0NS00LjgwNi0zLjI0NS0uMTMxIDAtLjIyMy4wMjEtLjI4MS4wNDZ2LS4wMDJ6TTEyIDMuNTUxUzkuMDU1IDEuODI4IDYuNzU1IDEuNzQ2Yy0uOTAzLS4wMzMtMS40NTQuMjk1LTEuNTIxLjMzOUM3LjM3OS42NDYgOS42NTkgMCAxMS45ODQgMEgxMmMyLjMzNCAwIDQuNjA1LjY0NiA2Ljc2NiAyLjA4NS0uMDY4LS4wNDYtLjYxNS0uMzcyLTEuNTItLjMzOUMxNC45NDYgMS44MjggMTIgMy41NDUgMTIgMy41NDV2LjAwNnoiLz48L3N2Zz4%3D)](https://apps.microsoft.com/detail/9plb327dd51d)
[![BuyMeACoffee](https://raw.githubusercontent.com/pachadotdev/buymeacoffee-badges/main/bmc-yellow.svg)](https://www.buymeacoffee.com/moonfin) 
[![Discord](https://img.shields.io/badge/Discord-Join%20Us-5865F2?logo=discord&logoColor=white)](https://discord.gg/moonfin)

> **[Back to main Moonfin project](https://github.com/Moonfin-Client)**

## What is Moonfin for Smart TVs?

Moonfin is a Jellyfin, Emby, Plex and Silo client for Samsung Smart TVs (Tizen), LG Smart TVs (webOS), Fire TV sticks running Vega OS and Xbox consoles. One shared codebase powers every platform, with a video pipeline tuned for each, so you get hardware-accelerated playback, a UI designed around a remote instead of a mouse, and features that most TV clients leave out.

The interface is built with [SolidTV](https://github.com/solid-tv/solid), SolidJS on a fork of the LightningJS renderer, and draws every screen into one WebGL canvas, with the video playing underneath it.

## Features

- **Hardware-accelerated playback** through Samsung AVPlay, webOS Starfish, the Fire TV WebView and the Xbox console's own player, with direct play first and a transcode fallback only when needed.
- **Lossless audio passthrough** for DTS, DTS-HD, and Dolby TrueHD to a capable receiver on Samsung TVs, and for DTS and DTS-HD on LG TVs that support them. LG doesn't pass TrueHD through from an app, so there Moonfin plays another track or has the server convert it, unless it's a rooted TV that was changed to allow it. On Xbox, an experimental Passthrough setting does the same for TrueHD, DTS and Dolby Digital. Without it, the console decodes the sound and sends it to the receiver as PCM.
- **Multi-server, Emby and Plex support**, including Emby Connect, Plex sign-in through plex.tv with Plex Home users and Live TV, Moonbase features on Plex through Moonbase for Plex, Quick Connect with a QR code for your phone, and a unified library view across all your Jellyfin servers that can merge their movie and show libraries into one of each.
- **Silo support**, through Silo's own API: the household's profiles with their PINs, signing in with a code approved on another device, Silo's playback plans, markers and seek previews, Silo's own home sections, requests and calendar, and Watch Party for watching together. See [Connecting to Silo](#connecting-to-silo).
- **A setup wizard on first run** that walks you through the look of the app with live previews built from your own artwork, including ten detail screen styles, with Frost as the default, and four extra looks for the top bar and sidebar. Settings show a live preview of what each setting changes.
- **Kids Mode and Blocked Ratings.** Kids Mode gives a child their own Home, simple show and movie pages and a player with big buttons, and locks the way out with a PIN. With Moonbase they can also ask a grown-up, who answers from their own device. Blocked ratings apply everywhere, from home rows and search to detail screens and playback. Sign-in PINs can be kept on the server through the Moonfin plugin, so one PIN works on every device.
- **A proper on-screen keyboard** in four styles with layouts that follow your language, plus sign-in that finds servers on your network by itself.
- **Native Seerr integration** for browsing, discovering, and requesting content in HD or 4K from your TV, with requests, issue reporting, and a watchlist button built into the detail screen. Season and collection requests start in HD. If only 4K is available, turn on 4K before submitting.
- **A Calendar** of upcoming episodes and movies from Sonarr and Radarr, and **smart search** that finds titles from a few words describing them, through the Moonbase plugin or Moonbase for Plex.
- **Retro games** played right on the TV from a server game library or your own RomM account, with save states and battery saves synced through the server. Needs webOS 5 or Tizen 5 and newer. See [Retro Games](https://github.com/Moonfin-Client/Plugin/wiki/Retro-Games).
- **Live TV and DVR** with a program guide that opens on your last channel, a quick channel changer, rewind and Jump to Live during live playback, and recording right from the player.
- **Advanced subtitles**, including PGS image subtitles, styled ASS/SSA through libass, dual subtitles, and in-app subtitle downloads in up to five languages at once.
- **Music, books and comics**, with a music player that keeps playing while you browse, a paginated EPUB reader that syncs your place with jellyfin-web, and CBZ and CBT comics, plus CBR, CB7 and PDF on newer TVs, each library with a choice of styles.
- **Watch Parties** on Jellyfin, Emby and Plex through Moonbase, with chat, reactions and voting on what to watch, plus SyncPlay on Jellyfin and Silo's own Watch Party on Silo. **Remote control** lets other Jellyfin apps drive the TV, including typing a search from your phone.
- **Themes** with four built-in looks including Glass and 8-bit Hero, a Theme Store for community themes, and accent color customization. A theme can change the fonts, the cards, the media bar and how the details pages are laid out, and you can preview one before you pick it. Build your own in the [theme editor](https://moonfin.io/theme-editor). Loading animations and the screensaver's backdrop, clock or logo are yours to customize with a live preview, and screens show skeleton placeholders while they load.
- **A featured media bar** with six layouts, including the rounded Aya hero, over **Carousel home rows** that show the focused title's details in a panel under each row. Each row can also have its own look, Carousel, Modern or Classic. Rows can also come from IMDb, TMDB, MDBList and JustWatch charts, Seerr, Sonarr and Radarr, and your own lists, see [Home Rows](https://github.com/Moonfin-Client/Plugin/wiki/Home-Rows).
- **Personal ratings** as a like, stars, or a score out of ten, with half and quarter steps on Jellyfin and Emby, usable as a library filter.
- **Surprise Me** for when you can't decide. Answer a few quick questions and Moonfin picks something from your library.
- **Notifications and avatars** through Moonbase: choose your alerts and look back at old ones, and pick a profile picture from a big set of people and animals.
- **Live playback stats** over the video, with buffer and bitrate info, on every TV except Samsung.
- **Achievement Badges** on Jellyfin servers that run the Achievement Badges plugin, and **anime markers** like Filler, Manga Canon, and Subbed/Dubbed on cards and detail screens from the Moonbase plugin.
- **Automatic performance tuning** that matches visual effects to how capable your TV is, with a manual override.
- **Wide device support**, from Samsung 2017 sets (Tizen 3.0) and LG webOS 3.0 through the latest models, including Let's Encrypt support on older webOS models whose built-in certificate stores are out of date.

The full list is on the [Features](https://github.com/Moonfin-Client/Smart-TV/wiki/Features) wiki page.

## Screenshots

<p align="center">
  <img src="images/1-home.webp" width="100%" alt="Home screen with the featured media bar" />
</p>
<p align="center">
  <img src="images/2-playback.webp" width="49%" alt="Player with trickplay thumbnails and the subtitle menu" />
  <img src="images/5-livetv.webp" width="49%" alt="Live TV guide, channel changer and player" />
</p>
<p align="center">
  <img src="images/3-details.webp" width="49%" alt="The five detail screen styles" />
  <img src="images/4-mediabars.webp" width="49%" alt="The six media bar styles" />
</p>
<p align="center">
  <img src="images/8-home-rows.webp" width="49%" alt="Modern and Classic home rows" />
  <img src="images/6-navigation.webp" width="49%" alt="Top and Sidebar navigation" />
</p>
<p align="center">
  <img src="images/7-books-games.webp" width="49%" alt="Books library and retro game library" />
  <img src="images/9-music.webp" width="49%" alt="Music player with synced lyrics" />
</p>

**Disclaimer:** Screenshots shown in this documentation feature media content, artwork, and actor likenesses for demonstration purposes only. None of the media, studios, actors, or other content depicted are affiliated with, sponsored by, or endorsing the Moonfin client or the Jellyfin project. All rights to the portrayed content belong to their respective copyright holders. These screenshots are used solely to demonstrate the functionality and interface of the application.

## Installation

Fire TV sticks running Vega OS can get Moonfin from the [Amazon Appstore](https://www.amazon.com/Moonfin/dp/B0H76BG3DW), and Xbox consoles from the [Microsoft Store](https://apps.microsoft.com/detail/9plb327dd51d). Samsung and LG don't carry it in their TV app stores (yet), so there it's installed by sideloading. On LG the closest thing to a store is the **Homebrew Channel**, which lists Moonfin and updates it like any other app, no root needed. Everyone else downloads a package from the [Releases page](https://github.com/Moonfin-Client/Smart-TV/releases) and picks the file that matches the TV:

| Platform | File | Supported Devices |
|---|---|---|
| **Tizen Regular** | `Moonfin_Tizen_Regular_v*.wgt` | Samsung Smart TVs (2017+, square icon) |
| **Tizen Oblong** | `Moonfin_Tizen_Oblong_v*.wgt` | Samsung Smart TVs (2017+, oblong icon) |
| **webOS** | `Moonfin_webOS_v*.ipk` | LG Smart TVs (2016+, webOS 3.0+) |
| **Vega** | `Moonfin_Vega_v*.vpkg` | Fire TV sticks on Vega OS 2.0 or newer (Fire TV Stick 4K Select and newer) |

3.1.1 is the last version for 2016 Samsung TVs (Tizen 2.4).

The easiest route on each brand:

- **LG:** the Homebrew Channel if your TV has it. Otherwise LG's Developer Mode app plus [Dev Manager Desktop](https://github.com/webosbrew/dev-manager-desktop), a free desktop program that installs the `.ipk` in a few clicks. The webOS CLI (`ares-install`) works too.
- **Samsung:** the [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) tool, which signs and installs the `.wgt` for you.
- **Fire TV (Vega OS):** the [Amazon Appstore](https://www.amazon.com/Moonfin/dp/B0H76BG3DW). The `.vpkg` from the Releases page can still be sideloaded with Developer Mode on the stick and the Vega SDK's `vega device install-app` on a computer.
- **Xbox:** the [Microsoft Store](https://apps.microsoft.com/detail/9plb327dd51d). The `.zip` from the Releases page can still be sideloaded on a console in Developer Mode through the Xbox Device Portal.
  - The console draws every app's interface at 1080p and scales it up to the TV, so on a 4K set the text and posters look a little softer than the TV's own apps. That's how Xbox runs apps, Plex and Jellyfin look the same, and video isn't affected: it goes through the console's own player at 4K and in HDR or Dolby Vision.

Sideloaded LG and Samsung installs update themselves: when a new release is out, its What's New dialog offers Download Update, and the app restarts into the new version. Updates bring the new code, translations, images, fonts and engines, so only a release that changes what the TV sets up at install, like the app's permissions or startup page, is a normal reinstall. Coming from 3.1.1 or older, install the new package by hand once, the same way as the first time, since the app was rebuilt in 3.2.0. It installs over the old app and keeps your sign-in and settings.

Step-by-step instructions for all of them, including turning on Developer Mode, are on the [Installation and Sideloading](https://github.com/Moonfin-Client/Smart-TV/wiki/Installation-and-Sideloading) page. Once installed, [Getting Started](https://github.com/Moonfin-Client/Smart-TV/wiki/Getting-Started) walks through connecting to your server.

Seerr is optional and connects through the [Moonfin server plugin](https://github.com/Moonfin-Client/Plugin), or Moonbase for Plex on a Plex server, rather than directly, so nothing needs to be entered on the TV. See [Seerr Setup](https://github.com/Moonfin-Client/Smart-TV/wiki/Seerr-Setup).

### Connecting to Silo

Moonfin talks to [Silo](https://github.com/Silo-Server/silo-server) through its native API (`/api/v2`), not its Jellyfin-compatible service. Add the server by its native address, which is usually port 8090 with Silo's Docker setup (8080 otherwise), not the Jellyfin-compatible one on port 8096. Silo servers on your local network also show up during sign-in.

Requests use Silo's own requests feature in place of Seerr, and Watch Together uses Silo's Watch Party in place of SyncPlay. Settings sync, admin defaults, custom themes, server messages, extra ratings, reviews and log uploads need the [Moonbase plugin](https://github.com/Moonfin-Client/Plugin) installed in Silo.

Silo has no Live TV, music, playlists or retro games, and it doesn't take remote control from other apps, so those aren't available while a Silo server is active. If a Silo server's API doesn't match your version of Moonfin, Moonfin won't connect to it and says whether to update Moonfin or Silo. Live updates and the Watch Party on LG and Samsung need a recent Silo build.

## Documentation

The deeper reference material lives in the [Wiki](https://github.com/Moonfin-Client/Smart-TV/wiki):

| Page | What it covers |
|------|----------------|
| [Features](https://github.com/Moonfin-Client/Smart-TV/wiki/Features) | The full feature list, section by section |
| [Playback and Codecs](https://github.com/Moonfin-Client/Smart-TV/wiki/Playback-and-Codecs) | Video pipelines, direct play and fallback, audio passthrough, and subtitles |
| [Installation and Sideloading](https://github.com/Moonfin-Client/Smart-TV/wiki/Installation-and-Sideloading) | Which release file to pick, and how to sideload on Samsung and LG |
| [Getting Started](https://github.com/Moonfin-Client/Smart-TV/wiki/Getting-Started) | Connecting to your server, Quick Connect, the setup wizard, and the settings worth a look on day one |
| [User Guide](https://github.com/Moonfin-Client/Smart-TV/wiki/User-Guide) | The remote inside the player, typing on a TV, themes, home rows, and parental controls |
| [Common Problems](https://github.com/Moonfin-Client/Smart-TV/wiki/Common-Problems) | Plain fixes for connection, login, install, playback, sound and subtitle trouble |
| [Seerr Setup](https://github.com/Moonfin-Client/Smart-TV/wiki/Seerr-Setup) | Connecting Seerr through the Moonfin server plugin |
| [Building from Source](https://github.com/Moonfin-Client/Smart-TV/wiki/Building-from-Source) | Build scripts, the Tizen variants, and dev servers |
| [Development](https://github.com/Moonfin-Client/Smart-TV/wiki/Development) | Project structure, platform abstraction, and developer notes |
| [Collecting Logs](https://github.com/Moonfin-Client/Smart-TV/wiki/Collecting-Logs) | Diagnostic logging and what to attach to an issue |

## Building

```bash
npm install
npm run package:tizen     # Samsung
npm run package:webos     # LG
npm run package:xbox      # Xbox, on Windows with the Visual Studio Build Tools
```

A current Node.js LTS release (22.15 or newer) with npm builds the app. Packaging also needs each platform's own tools: the webOS CLI for LG, the Tizen CLI and a signing profile for Samsung, the Vega SDK for Fire TV and the Visual Studio Build Tools for Xbox. The packages land in `out/`.

<details>
<summary><b>Advanced:</b> the two bundles and test builds</summary>

Each LG and Samsung package carries two bundles, and the app picks the one the TV can run when it starts. Full details, including the individual bundle builds, the side-by-side test builds and the dev server, are on [Building from Source](https://github.com/Moonfin-Client/Smart-TV/wiki/Building-from-Source).

</details>

## Contributing

Contributions are welcome. Check the existing issues first, open an issue before starting a large change, match the existing code style, and test on real Samsung or LG hardware where you can. See [Development](https://github.com/Moonfin-Client/Smart-TV/wiki/Development) for how the codebase is laid out and how platform-specific code is kept isolated.

To submit a change, fork the repo, create a feature branch, make your changes with clear commit messages, and open a pull request with a clear description.

## Help translate Moonfin [here](https://translate.moonfin.io/projects/moonfin/smart-tv/)

<a href="https://translate.moonfin.io/projects/moonfin/smart-tv/">
  <img
    src="https://translate.moonfin.io/widget/moonfin/smart-tv/multi-auto.svg"
    alt="Moonfin SmartTV translation status by language"
  />
</a>

## Support and Community

- **Issues** for bugs and feature requests: [GitHub Issues](https://github.com/Moonfin-Client/Smart-TV/issues)
- **Discussions** for questions and ideas: [GitHub Discussions](https://github.com/Moonfin-Client/Smart-TV/discussions)
- **Jellyfin** for server-related questions: [jellyfin.org](https://jellyfin.org)
- **Silo** for Silo server questions: [Silo on GitHub](https://github.com/Silo-Server/silo-server)

## Credits

Moonfin is built on the work of others:

- **[Jellyfin Project](https://jellyfin.org)** for the media server
- **[SolidTV](https://github.com/solid-tv/solid)**, **[SolidJS](https://www.solidjs.com)** and **[LightningJS](https://lightningjs.io)** for the framework and the renderer it draws with
- **Jellyfin Tizen and webOS Contributors** for the original clients
- **Moonfin Contributors** for everything they have added to the project

## License

This project is licensed under the MPL 2.0 license. Some parts incorporate content licensed under the Apache 2.0 license. All images are taken from and licensed under the same license as https://github.com/jellyfin/jellyfin-ux. See the [LICENSE](LICENSE) file for details.

---
<p align="center">
   <strong>Moonfin for Smart TVs</strong> is an independent client and isn't affiliated with the Jellyfin, Emby or Silo projects or with Plex.<br>
   <a href="https://github.com/Moonfin-Client">Back to main Moonfin project</a>
</p>
