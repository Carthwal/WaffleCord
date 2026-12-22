# Stereo voice patch for Discord Legacy on Windows x64

This patch replaces two files in Discord's existing voice module. It adds stereo Opus for voice calls using WaffleCord's Legacy audio engine. It needs a stereo input to transmit different audio on the left and right. It uses the usual Discord shortcut and has no Vencord dependency.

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
