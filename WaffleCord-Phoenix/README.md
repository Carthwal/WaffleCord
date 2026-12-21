# WaffleCord Phoenix for Windows x64

Open **Choose WaffleCord** in the parent folder to select Phoenix or Legacy. **WaffleCord Phoenix** opens the native Rust client directly. The existing **WaffleCord** shortcut continues to open Legacy.

Use the shortcut so Phoenix gets its own profile under `%APPDATA%\WaffleCord\Phoenix`. Sign in through the Discord window. The client window is still titled Discord. Discord manages sign-in and account settings.

## Audio

This build requests two channels at 48 kHz when Phoenix creates the Windows capture bridge and processing chain. It sets the native SetCodecs stereo_send field before Phoenix copies it into its encoder configuration. It uses the desktop media library from Phoenix 2.0.101989. The edited local DLL differs from the Discord-signed original, so its original signature no longer verifies. The main Discord installation remains separate.

The revised client keeps both input channels from a stereo mixer. Phoenix still evaluates voice activity, but on successful two-channel capture WaffleCord keeps the original samples in place of the processed speech output. That means noise suppression, automatic gain and echo cancellation from that stage will not be audible on this path. Set levels and filtering in the mixer. Opus retains the encoder input channel count when bitrate changes. A mono source or a mixer sending identical signals on both sides still sounds centered. The Legacy bitrate control and transmit monitor remain exclusive to Legacy.

For voice activation, WaffleCord compares the energy in the two analysis channels every 10 ms. It copies the stronger side into both channels of the speech processor's temporary buffer. The encoder still receives separate left and right samples. Input sensitivity, push-to-talk and mute continue to apply.

### Live stereo check

1. Route the player to a stereo strip in Voicemeeter. Send that strip to B1 with Mono off. Check that B1's left and right meters move independently.
2. Select Voicemeeter Out B1 in Phoenix. Use headphones on the receiving account and turn off mono playback on that device.
3. In a private test call, play **WaffleCord Stereo Check.wav** from the parent directory. Hold push-to-talk if enabled. The voice should move from left to right and then to the center. Keep the return audio off the B1 bus to avoid feedback.
4. If everything is centered, compare the B1 meters against the receiving account. The receiver's 48 kHz sample rate alone cannot confirm channel separation.

To test voice activation, select Voice Activity and play **WaffleCord Right First.wav** from the parent folder after the speaking indicator goes dark. It plays the same spoken phrase on the right, pauses for four seconds, then plays it on the left. Listen for two separate starts on the receiving account. Each should come through on its own side. If only one triggers, compare the B1 meters and repeat with push-to-talk held to isolate activation from routing.

Open **Check Phoenix Audio.cmd** in the parent directory after joining a call. It reads the latest Phoenix desktop log and shows the last Windows input format and the Phoenix processing channel count. If a session has just started, allow a few seconds for the log to update. Both counts should be two. A mono input or centered mixer strip cannot supply distinct left and right audio. The checker reads no audio and sends no data.

## Build and checks

From this directory in Windows PowerShell with Node.js and .NET Framework 4.x available, run `.\install.ps1`. The installer can use the matching local Phoenix runtime. To download it from Discord, install dependencies in WaffleCord-Native first and run `.\install.ps1 -DownloadRuntime`. It checks Discord's publisher and file hashes on initial copy, builds the local stereo DLL, runs the startup check, compiles the chooser and creates both shortcuts. Repeating the command verifies an existing build. The launcher checks the host, helper and modified media engine before starting Phoenix. The Legacy update command does not update this pinned Phoenix build. A later version needs its own review and tests.

Run `node start.cjs --check` for a separate startup self-test. For the offline regression test with Python 3.13, the original Phoenix version must still be installed. Test dependencies are local to this folder.

```powershell
py -3 -m pip install --target work/python pefile==2024.8.26 unicorn==2.1.4
py -3 verify-stereo.py
```

Run `py -3 audio_test.py` for the sample-level test. This uses the local Audacity installation's opus.dll as an independent decoder. It follows the initial format through the device configuration and capture worker queue. It compares how stock and modified Phoenix convert the same interleaved 16-bit stereo samples. It compares the temporary speech processor inputs for one-sided tones, silence, inverted channels, different levels and peaks. It checks that the original stereo samples survive unchanged. It then exercises the capture result handler, frame routing, silence branch and Opus encoder with generated signals. It checks signal separation at 64 kb/s and comparison with the original fallback for other channel counts. The test supplies a synthetic capture status and selected buffers. It does not include a live audio device, the entire processing chain, a Discord call or the receiving client's playback.
