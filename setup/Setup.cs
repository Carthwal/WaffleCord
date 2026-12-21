using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;

internal static class Setup
{
    private static int Main(string[] args)
    {
        bool prepareOnly = Array.IndexOf(args, "--prepare") >= 0;
        try
        {
#if PHOENIX_OFFLINE
            string edition = "Phoenix";
#elif LEGACY_OFFLINE
            string edition = "Legacy";
#else
            string executable = Path.GetFileName(Assembly.GetExecutingAssembly().Location);
            string edition = executable.StartsWith("WaffleCord-Phoenix-", StringComparison.OrdinalIgnoreCase)
                ? "Phoenix"
                : "Legacy";
#endif
            foreach (string arg in args)
            {
                switch (arg)
                {
                    case "--legacy": edition = "Legacy"; break;
                    case "--phoenix": edition = "Phoenix"; break;
                    case "--prepare": break;
                    default: throw new ArgumentException("Use --legacy or --phoenix.");
                }
            }

            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
#if PHOENIX_OFFLINE
            if (edition != "Phoenix") throw new ArgumentException("This executable contains Phoenix.");
#elif LEGACY_OFFLINE
            if (edition != "Legacy") throw new ArgumentException("This executable contains Legacy.");
#endif
            string root = Path.Combine(local, "WaffleCord", "1.3.1");
            Directory.CreateDirectory(root);
            using (var installLock = new FileStream(Path.Combine(root, "setup.lock"),
                   FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None))
            {
                string fingerprint;
                using (Stream resource = Assembly.GetExecutingAssembly().GetManifestResourceStream("release.zip"))
                using (var hash = SHA256.Create())
                    fingerprint = BitConverter.ToString(hash.ComputeHash(resource)).Replace("-", "").ToLowerInvariant();
                string payload = Path.Combine(root, fingerprint.Substring(0, 12));
                if (!Directory.Exists(payload))
                {
                    string pending = Path.Combine(root, "t-" + Guid.NewGuid().ToString("N").Substring(0, 10));
                    Directory.CreateDirectory(pending);
                    using (Stream resource = Assembly.GetExecutingAssembly().GetManifestResourceStream("release.zip"))
                    using (var archive = new ZipArchive(resource, ZipArchiveMode.Read))
                        archive.ExtractToDirectory(pending);
                    Directory.Move(pending, payload);
                }
                string shortcut = Path.Combine(payload, edition == "Phoenix" ? "WaffleCord Phoenix.lnk" : "WaffleCord.lnk");
                if (File.Exists(shortcut))
                {
                    if (!prepareOnly) Process.Start(new ProcessStartInfo(shortcut) { UseShellExecute = true });
                    return 0;
                }

                string script = Path.Combine(payload, "setup", "Install.ps1");
                string powershell = Path.Combine(Environment.SystemDirectory, "WindowsPowerShell", "v1.0", "powershell.exe");
                var launch = new ProcessStartInfo
                {
                    FileName = powershell,
                    Arguments = "-NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File \"" + script + "\" -Edition " + edition,
                    WorkingDirectory = payload,
                    UseShellExecute = false
                };
                launch.EnvironmentVariables.Remove("PSModulePath");
                using (Process child = Process.Start(launch))
                {
                    child.WaitForExit();
                    if (child.ExitCode != 0)
                        throw new InvalidOperationException("WaffleCord preparation failed with exit code " + child.ExitCode + ".");
                }
                if (!File.Exists(shortcut)) throw new FileNotFoundException("WaffleCord launch shortcut is missing.", shortcut);
                if (!prepareOnly) Process.Start(new ProcessStartInfo(shortcut) { UseShellExecute = true });
                return 0;
            }
        }
        catch (Exception error)
        {
            Console.Error.WriteLine(error.Message);
            if (args.Length == 0) System.Windows.Forms.MessageBox.Show(error.Message, "WaffleCord");
            return 1;
        }
    }
}
