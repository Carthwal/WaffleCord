# Stereo voice patch for Discord Legacy on Windows x64

[Download the two-file ZIP (v1.0.1)](https://github.com/Carthwal/WaffleCord/releases/download/legacy-stereo-v1.0.1/WaffleCord-Legacy-Stereo-Patch-1.0.1.zip). The patch enables stereo Opus for voice calls using WaffleCord's Legacy engine. Discord provides the runtime. No separate Node.js installation, Vencord, launcher or WaffleCord panel is needed. A mono microphone still produces mono audio.

## Apply to Discord Legacy 1.0.9275

1. Quit Discord from the Windows notification area. In Task Manager, confirm that the Discord desktop process has exited.
2. Open `%LOCALAPPDATA%\Discord\app-1.0.9275\modules\discord_voice-1\discord_voice`. This is the supported Windows x64 version and module revision.
3. Confirm the existing file hashes match the values below. Use PowerShell's `Get-FileHash -Algorithm SHA256 -LiteralPath index.js,discord_voice.node` from that folder. If the files differ, stop. The patch was built for this specific pair.
4. Copy the existing `index.js` and `discord_voice.node` to a backup folder outside Discord's installation.
5. Copy the two files from the ZIP's `discord_voice` folder into the Discord voice module folder. Replace the two matching files.
6. Open Discord from the usual shortcut. Select your stereo input under **Voice & Video**. Use a private call with a receiving account to check left-only and right-only audio.

| Expected original file | SHA-256 |
| --- | --- |
| `index.js` | `1fcc8d88ee817a56d47ef5f0965bad4b93bdb1dc0fb37fa8a76053a851c51fc4` |
| `discord_voice.node` | `7bd964fc979c89e3b3029029a8f2efdab4041d4d4792819cad71967997d270b9` |

To restore the original module, fully quit Discord and copy your two backed-up files over the patch. A Discord update can replace the module or change its compatibility. Phoenix uses a different voice engine.

## Optional offline build and check

From the full source checkout, run `Verify.cmd` in this folder before applying the patch. It uses [Node.js v26.13.1 for Windows x64](https://nodejs.org/dist/v26.13.1/SHASUMS256.txt) from `tools/node` (see [license](tools/node/LICENSE)) and Windows' built-in `tar.exe`. No downloads, package manager or administrator rights are required.

The check builds the ZIP, verifies both entries, then runs a muted loopback connection on a temporary copy of the supported Discord module with Discord's own FFmpeg library. It checks the native send configuration and statistics. A passing run writes the ZIP to `dist`. Only a receiving client can confirm left/right separation in an actual call.
