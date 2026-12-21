# WaffleCord for Windows x64

1. Open **WaffleCord.lnk** next to the two supplied files. The shortcut points to the latest tested build. Keep the project folder, the shortcut and both original voice files together. The application stores its own profile under `%APPDATA%\WaffleCord`.
2. Sign in through the native Discord desktop window. Select your input in Voice & Video. Use an input with two distinct channels to test stereo separation.
3. Join a voice channel. The separate WaffleCord window opens at startup. Press **Ctrl + Shift + F9** inside WaffleCord to reopen it. Select **Always on top** to keep the monitor visible.
4. Choose Auto, Mono or Stereo and a requested bitrate. The initial settings request stereo at 512 kb/s. Changes apply to active voice connections and persist for future launches. **Clear overrides** passes Discord's audio settings through to the supplied engine. The engine can still enforce its own target.
5. Watch **Outgoing voice** for the actual audio byte rate. It needs two consecutive samples. While muted, a zero reading is normal. The 30-sample graph scales to the larger of the request and recent measurements. It excludes video and does not measure what listeners receive.
6. Use the desktop client's usual Share Your Screen control for Go Live. WaffleCord leaves own-stream creation on the original factory in the supplied wrapper.

## Vencord

Legacy loads [Vencord DevBuild 6955774](https://github.com/Vendicated/Vencord/tree/6955774) from the official release assets. The build verifies those files and loads them alongside WaffleCord's desktop entry point. Vencord settings are stored in the Legacy profile. Open Discord Settings to access Vencord. Start Legacy with `--vanilla` to troubleshoot with Vencord disabled.

## Discord updates

The transmit panel checks Discord's Windows x64 stable release feed on startup and every six hours. **Check for updates** runs the same check immediately. When a host or module changes, choose **Install update**. The updater downloads full packages, verifies each package and file against Discord's checksums and checks the Windows host publisher. Reserve 2 GB of free space for staging.

The updater builds a separate desktop with the two supplied voice files and tests the native bridge, a muted loopback connection, mono and stereo switching, and the presence of screen-share controls. A test window can appear briefly. It uses an isolated profile. If the checks pass, quit WaffleCord completely from its tray menu and reopen **WaffleCord.lnk**. The updater leaves the running client alone. Your usual profile and settings remain in place.

If Discord requires an update before opening, double-click **Update WaffleCord.cmd** beside the shortcut. The same updater runs from the project directory with `pnpm update:desktop`. For a check without installing, use `pnpm updates`. Both need the local Node installation and project dependencies. Neither requires the stock Discord app to be running.

A failed download or compatibility test leaves the shortcut pointing at the previous build. The previous executable remains under `dist`. Each successful update keeps a separate client folder and the updater caches downloaded packages under `work/packages`. Older builds and cached downloads use disk space. A future Discord release can require changes to the native adapter or the supplied binary. The compatibility test cannot verify a real call or a live screen share.

## What the panel measures

- **Encoder** reads the latest matching native Opus send configuration in WaffleCord's local WebRTC log when channel count is absent from stats. The match uses the audio SSRC and the stereo parameter. An em dash means no matching observation. Stereo encoding alone cannot turn a mono microphone into a stereo source.
- **Engine target** reads `outbound.audio.targetMediaBitrate`. **Requested bitrate** controls the voice bitrate and Opus configuration passed to the engine. The supplied binary reported a 512 kb/s target even after it logged accepting 128 kb/s. The requested setting is not a guaranteed cap.
- **Outgoing voice** uses changes in `outbound.audio.bytesSent` over elapsed time. A new source, reset counter or long sample gap clears the rate. The monitor forwards only selected measurements to its window and does not record audio.

## Desktop sources and build

The [Discord-Source snapshot](https://github.com/KeithyTheMan/Discord-Source/tree/8f0a059c4efe764cc63eaf8db4747c3dcc217d48) contains packaged Discord 0.0.298. Its archived JavaScript supplies the settings store and window placement logic. The snapshot does not contain buildable source for the current Windows runtime, Discord desktop core, or the native voice engine.

The build packages the modern desktop bootstrap, core, capture helpers and dependencies from Discord's Windows x64 stable packages. The original development build uses a cached 1.0.9275 snapshot. The executable is a byte-identical copy of the signed Windows host named WaffleCord.exe. The custom entry point and transmit panel are built into resources/app.asar. The two supplied files are copied unchanged into the standalone voice module as engine.js and discord_voice.node. A separate adapter handles voice controls and statistics. This uses native Discord desktop modules, with no Vesktop or Vencord dependency. Discord continues to serve the interface and online services. Discord's stock in-place updater stays disabled so it cannot replace the custom voice integration.

The following commands rebuild and test the original development snapshot in dist/WaffleCord. Close that build first. They leave the update shortcut unchanged. Run from this directory with Node 26 and pnpm 12.

```powershell
pnpm install --frozen-lockfile
pnpm test
pnpm build
pnpm check
```

The build uses the cached files in upstream. On a fresh checkout it needs the two original inputs in the parent folder, the pinned installed Discord version and access to the linked archive. The desktop check starts an isolated profile, loads the native engine, opens a muted loopback connection, switches stereo to mono and back through the panel and verifies its counters. It does not sign in, contact a voice channel or share the screen. The development report and panel image are under work/smoke. Each updated build has a report under work/<build-name>/smoke.
