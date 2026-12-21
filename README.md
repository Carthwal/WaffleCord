# WaffleCord for Windows x64

WaffleCord provides stereo voice for Discord's Windows desktop client. Phoenix supports stereo voice activation from either input channel. Legacy adds bitrate controls and an outgoing voice monitor.

## Run on Windows

Download an EXE from the [release page](https://github.com/Carthwal/WaffleCord/releases/tag/v1.2.0) and double-click it.

- **WaffleCord-Legacy-1.2.0-x64.exe** opens Legacy with Vencord.
- **WaffleCord-Phoenix-1.2.0-x64.exe** opens Phoenix with stereo voice. Vencord's maintainers [closed Phoenix support as unplanned](https://github.com/Vendicated/Vencord/issues/4890).

Both EXEs bundle portable Node.js and pnpm. First launch retrieves dependencies and the official Discord runtime, then opens WaffleCord. Phoenix downloads the pinned 2.0.101989 runtime directly from Discord. Later launches open the prepared edition directly.

## Manual Phoenix setup

1. Install Node.js and pnpm. If Discord Phoenix 2.0.101989 is already installed, manual setup can use that copy.
2. From the extracted release folder, run the following in PowerShell.

   ```powershell
   pnpm --dir WaffleCord-Native install --frozen-lockfile
   .\WaffleCord-Phoenix\install.ps1
   ```

3. Open **WaffleCord Phoenix.lnk**. To check stereo voice activation, select Voice Activity and use **WaffleCord Right First.wav**. The recording plays right-only speech, four seconds of silence, then the same speech on the left.

## Manual Legacy setup

1. Install Node.js 26 and pnpm 12.
2. Run these commands from the extracted release folder.

   ```powershell
   Set-Location WaffleCord-Native
   pnpm install --frozen-lockfile
   pnpm update:desktop
   ```

3. Open **WaffleCord.lnk** from the release folder. Use Ctrl+Shift+F9 to open the transmit panel.

The ZIP includes both manual setup paths. Phoenix downloads its pinned runtime if the matching Discord build is absent. Legacy obtains its Windows runtime from Discord's stable release feed. Each edition creates its own profile locally.

See the [Phoenix guide](WaffleCord-Phoenix/README.md) and [Legacy guide](WaffleCord-Native/README.md) for compatibility and testing details.

## VirusTotal

Look up existing reports by SHA-256. A report is available when VirusTotal has already analyzed that exact file.

- [v1.0.0 Windows release launcher](https://www.virustotal.com/gui/file/cded1f822f5bed0750d1acc19e9b3aae0006ae380665a8759e2d7eb7cf95633a/detection)
- [Legacy voice module](https://www.virustotal.com/gui/file/e0dfcd5ef3ef0c2ac8042204be8758e109035c62dfe1ff1465c7697fbf7503e3/detection)
