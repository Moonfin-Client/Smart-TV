# Review notes for Sourcery

Most contributors are volunteers. Be direct and friendly, explain why a change matters, and point to the existing code to follow. Use plain American English.

Don't comment on generated files: `**/package-lock.json` and the MSDF font atlases in `public/fonts/*.msdf.json`, which `npm run fonts` writes.

## App source (`src/**`)

Moonfin for Smart TVs is one SolidJS app on the SolidTV renderer (a fork of the LightningJS renderer), built for LG webOS, Samsung Tizen, Amazon Fire TV (Vega), Xbox and rooted Hisense VIDAA sets. Every screen draws into one WebGL canvas, so the interface has no DOM and no CSS. src/services, src/utils and src/platform/<platform> are the data layer and the per platform code, src/pages and src/ui the screens, and vega/, xbox/ and packaging/ do the packaging.

- The browser floor is Chrome 38 (webOS 3). The legacy bundle is ES5 with only the polyfills listed in vite.config.js and src/fastPolyfills.js, so a built-in or DOM API outside those needs a fallback. Don't suggest newer browser APIs or dependency swaps for built-ins as a cleanup.
- Never use Solid stores (createStore, createMutable), since they need Proxy, which Chrome 38 lacks. Use signals, or reactive() from src/state/reactive.js.
- A packaged file loaded anywhere but a node's src (a font, a script, a sound, a worker, a url() in a DOM stylesheet) goes through assetUrl() from src/utils/assetUrl.js, so a TV running an in-app update uses that update's copy. Images on nodes get this from the renderer patch.
- Chrome 38 has no KeyboardEvent.key, so src/app/keys.js lists every key by its code. A new key goes there before anything handles it.
- A key handler stops a key only by returning exactly `true`. Anything else lets it bubble up the focus path, and what nothing handles reaches App, where Back goes back or asks to exit.
- Every dynamic child (`<For>`, `<Index>`, `<Show>`) gets a container of its own, because the renderer draws children in the order their nodes were created, not their place in the JSX.
- A `transition` object that reads a signal comes from tx() or fx() in src/ui/fx.js. A literal is rebuilt whenever the element's props change, and the renderer restarts the animation.
- A view with no width or height takes its parent's size when it's created and is culled once those bounds leave the screen, so a scrolling track needs its content's size.
- One unknown enum value or property in the device profile makes Jellyfin answer PlaybackInfo with a 400 for every video. New profile conditions, properties or enum values have to exist in Jellyfin 10.10, or be gated through src/services/profileForServer.js.
- The Auto max bitrate values in getAutoMaxBitrate come from LG's published AV format limits. Don't suggest raising them to match other clients.
- TVs ignore object-fit on video, because the hardware plane fills the element's box. Size the element itself to get cover or contain.
- On Fire TV (Vega), never put HEVC in a TS based HLS profile, since the WebView can't demux it. fMP4 carries HEVC. Keep a TS HLS entry too, or Jellyfin has nothing to send live TV.
- Changes to which libraries exist or their order call browseRefresh({libraries: true}) from src/state/browseCache.js, or Home keeps its cached rows for up to 30 minutes.
- New UI strings use $L and go only in public/resources/strings.json. The per locale strings.json files come from Weblate.
- EmulatorJS: do game state and gameManager work on the `start` event, not `ready`, since gameManager doesn't exist yet on ready. Treat startGameError as the failure signal, because `exit` doesn't fire for most failures. Page teardown has to clear the listeners, timers, script tag and joysticks EmulatorJS leaves behind.
- Say Seerr, not Jellyseerr.

## Renderer patches (`scripts/patch-renderer.mjs`)

These patches rewrite the renderer in node_modules on every install and fail loudly when upstream code moves. A renderer upgrade has to carry every patch, and scripts/patch-renderer.check.mjs checks them. Components never compensate for a patched behavior on their own.
