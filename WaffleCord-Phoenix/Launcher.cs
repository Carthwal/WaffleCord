using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Windows.Forms;

internal static class WaffleCord
{
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;

    static void Launch(bool phoenix)
    {
        if (!phoenix)
        {
            string legacy = Path.GetFullPath(Path.Combine(Root, "..", "WaffleCord.lnk"));
            if (!File.Exists(legacy)) throw new FileNotFoundException("The WaffleCord Legacy shortcut is missing.", legacy);
            Process.Start(new ProcessStartInfo(legacy) { UseShellExecute = true });
            return;
        }
        var start = new ProcessStartInfo(File.ReadAllText(Path.Combine(Root, "node.path")).Trim(), "start.cjs") {
            WorkingDirectory = Root, UseShellExecute = false, CreateNoWindow = true, RedirectStandardError = true
        };
        using (var child = Process.Start(start))
        {
            if (!child.WaitForExit(30000))
                throw new TimeoutException("Timed out waiting for Phoenix file verification.");
            if (child.ExitCode != 0) throw new InvalidOperationException(child.StandardError.ReadToEnd());
        }
    }

    static void AddChoice(Form form, int top, bool phoenix, string title, string description)
    {
        var button = new Button {
            Text = title, TextAlign = ContentAlignment.MiddleLeft,
            Padding = new Padding(12, 0, 0, 0), FlatStyle = FlatStyle.Flat,
            BackColor = phoenix ? Color.FromArgb(255, 192, 87) : Color.FromArgb(55, 59, 74),
            ForeColor = phoenix ? Color.FromArgb(32, 26, 16) : Color.White,
            Font = new Font("Segoe UI", 11, FontStyle.Bold),
            Bounds = new Rectangle(24, top, 360, 46), Cursor = Cursors.Hand
        };
        button.FlatAppearance.BorderSize = 0;
        button.Click += delegate {
            form.UseWaitCursor = true;
            try { Launch(phoenix); form.Close(); }
            catch (Exception e) { ShowError(e); }
            finally { if (!form.IsDisposed) form.UseWaitCursor = false; }
        };
        form.Controls.Add(button);
        form.Controls.Add(new Label { Text = description, Bounds = new Rectangle(25, top + 52, 360, 32) });
        if (phoenix) form.AcceptButton = button;
    }

    static void ShowError(Exception e)
    {
        MessageBox.Show(e.Message, "WaffleCord", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }

    [STAThread]
    static int Main(string[] args)
    {
        Application.EnableVisualStyles();
        try
        {
            if (args.Length == 1 && args[0] == "--phoenix") { Launch(true); return 0; }
            using (var form = new Form {
                Text = "WaffleCord", Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath),
                ClientSize = new Size(408, 250), StartPosition = FormStartPosition.CenterScreen,
                FormBorderStyle = FormBorderStyle.FixedDialog, MaximizeBox = false,
                BackColor = Color.FromArgb(26, 28, 36), ForeColor = Color.FromArgb(205, 210, 226),
                Font = new Font("Segoe UI", 9), AutoScaleMode = AutoScaleMode.Dpi
            }) {
                form.Controls.Add(new Label {
                    Text = "Choose your client", Bounds = new Rectangle(21, 17, 360, 36),
                    Font = new Font("Segoe UI", 16, FontStyle.Bold), ForeColor = Color.White
                });
                AddChoice(form, 64, true, "Phoenix", "Native Rust client with stereo send enabled");
                AddChoice(form, 150, false, "Legacy", "Stereo, bitrate controls and live transmit monitor");
                if (args.Length == 1 && args[0] == "--check-menu") {
                    form.Show();
                    Application.DoEvents();
                    if (form.Controls.Count != 5 || form.AcceptButton == null) return 1;
                    form.Close();
                } else Application.Run(form);
            }
            return 0;
        }
        catch (Exception e) { ShowError(e); return 1; }
    }
}
