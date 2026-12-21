# WaffleCord for Windows x64

WaffleCord provides stereo voice for Discord's Windows desktop client. Phoenix supports stereo voice activation from either input channel. Legacy adds bitrate controls and an outgoing voice monitor.

## Install Phoenix

1. Install Node.js and have Discord Phoenix 2.0.101989 installed under your Windows account. Phoenix setup uses that exact installed version.
2. From the extracted release folder, run the following in PowerShell.

   ```powershell
   .\WaffleCord-Phoenix\install.ps1
   ```

3. Open **WaffleCord Phoenix.lnk**. To check stereo voice activation, select Voice Activity and use **WaffleCord Right First.wav**. The recording plays right-only speech, four seconds of silence, then the same speech on the left.

## Install Legacy

1. Install Node.js 26 and pnpm 12.
2. Run these commands from the extracted release folder.

   ```powershell
   Set-Location WaffleCord-Native
   pnpm install --frozen-lockfile
   pnpm update:desktop
   ```

3. Open **WaffleCord.lnk** from the release folder. Use Ctrl+Shift+F9 to open the transmit panel.

The Windows release includes the compiled WaffleCord chooser and both setup paths. Phoenix builds from your installed Discord runtime. Legacy obtains its Windows runtime from Discord's stable release feed. Each edition creates its own profile locally.

See the [Phoenix guide](WaffleCord-Phoenix/README.md) and [Legacy guide](WaffleCord-Native/README.md) for compatibility and testing details.

## VirusTotal

Look up existing reports by SHA-256. A report is available when VirusTotal has already analyzed that exact file.

- [Windows release launcher](https://www.virustotal.com/gui/file/cded1f822f5bed0750d1acc19e9b3aae0006ae380665a8759e2d7eb7cf95633a/detection)
- [Legacy voice module](https://www.virustotal.com/gui/file/e0dfcd5ef3ef0c2ac8042204be8758e109035c62dfe1ff1465c7697fbf7503e3/detection)
