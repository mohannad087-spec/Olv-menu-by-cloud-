// سكرين سيفر ويندوز لغرفة المراقبة OLV (ملف .scr).
// ويندوز بيشغّله بعد ما الجهاز يخمّل: بيفتح كروم أو إيدج ملء الشاشة على صفحة saver.html (التايلات الحيّة)
// وبيسكّره أول ما تتحرك الماوس أو تضغط أي زر. الصفحة بتشتغل بجلسة دخول محفوظة بملف تعريف خاص (OLV-saver)
// عشان ما تأثر على متصفحك العادي.
// الوسائط: /s تشغيل، /c إعدادات (تسجيل الدخول لمرة وحدة)، /p معاينة (ما بنعمل شي).
using System;
using System.Diagnostics;
using System.IO;
using System.Management;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

static class OLVMonitor
{
    const string SaverUrl = "https://app.olvcafe.com/accounting/saver.html";
    const string LoginUrl = "https://app.olvcafe.com/accounting/login.html";

    [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
    [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vKey);

    static string ProfileDir
    {
        get { return Path.Combine(Environment.GetEnvironmentVariable("LOCALAPPDATA") ?? Path.GetTempPath(), "OLV-saver"); }
    }

    static string FindBrowser(out bool isEdge)
    {
        string pf = Environment.GetEnvironmentVariable("ProgramFiles") ?? @"C:\Program Files";
        string pf86 = Environment.GetEnvironmentVariable("ProgramFiles(x86)") ?? @"C:\Program Files (x86)";
        string local = Environment.GetEnvironmentVariable("LOCALAPPDATA") ?? "";
        string[] chrome = {
            Path.Combine(pf, @"Google\Chrome\Application\chrome.exe"),
            Path.Combine(pf86, @"Google\Chrome\Application\chrome.exe"),
            Path.Combine(local, @"Google\Chrome\Application\chrome.exe") };
        string[] edge = {
            Path.Combine(pf86, @"Microsoft\Edge\Application\msedge.exe"),
            Path.Combine(pf, @"Microsoft\Edge\Application\msedge.exe") };
        foreach (string c in chrome) if (File.Exists(c)) { isEdge = false; return c; }
        foreach (string c in edge) if (File.Exists(c)) { isEdge = true; return c; }
        isEdge = false;
        return null;
    }

    // نقتل أي عملية متصفح مرتبطة بملف التعريف الخاص بالسكرين سيفر (كروم بيفتح عمليات كتير)
    static void KillBrowser()
    {
        try
        {
            string key = "OLV-saver";
            using (var s = new ManagementObjectSearcher("SELECT ProcessId, CommandLine FROM Win32_Process WHERE Name='chrome.exe' OR Name='msedge.exe'"))
            {
                foreach (ManagementObject o in s.Get())
                {
                    object cl = o["CommandLine"];
                    if (cl == null || cl.ToString().IndexOf(key, StringComparison.OrdinalIgnoreCase) < 0) continue;
                    try { Process.GetProcessById(Convert.ToInt32(o["ProcessId"])).Kill(); } catch { }
                }
            }
        }
        catch { }
    }

    static bool AnyInput(POINT start)
    {
        POINT p;
        if (GetCursorPos(out p) && (Math.Abs(p.X - start.X) > 6 || Math.Abs(p.Y - start.Y) > 6)) return true;
        // أي زر كيبورد أو ماوس (نتجاهل 0x00 و0x03 ... الخ ونفحص من 1 لـ 254)
        for (int k = 1; k < 255; k++) if ((GetAsyncKeyState(k) & 0x8000) != 0) return true;
        return false;
    }

    [STAThread]
    static int Main(string[] args)
    {
        string mode = args.Length > 0 ? args[0].ToLowerInvariant().Trim() : "/c";
        if (mode.StartsWith("/c") || mode.StartsWith("-c")) return Configure();
        if (mode.StartsWith("/p") || mode.StartsWith("-p")) return 0; // معاينة صغيرة: ما بنعرض شي
        return Run();
    }

    static int Configure()
    {
        bool edge; string exe = FindBrowser(out edge);
        if (exe == null) { MessageBox.Show("ما لقيت كروم ولا إيدج على الجهاز.", "سكرين سيفر OLV"); return 1; }
        MessageBox.Show("رح تنفتح نافذة، سجّل دخول بحساب المالك أو المدير، وبعدين سكّر النافذة.\nهاد لمرة وحدة بس.", "سكرين سيفر OLV");
        Directory.CreateDirectory(ProfileDir);
        Process.Start(exe, "--user-data-dir=\"" + ProfileDir + "\" --no-first-run --new-window \"" + LoginUrl + "\"");
        return 0;
    }

    static int Run()
    {
        bool edge; string exe = FindBrowser(out edge);
        if (exe == null) return 1;
        Directory.CreateDirectory(ProfileDir);
        string a = "--user-data-dir=\"" + ProfileDir + "\" --no-first-run --no-default-browser-check --disable-translate --autoplay-policy=no-user-gesture-required --kiosk \"" + SaverUrl + "\"";
        if (edge) a += " --edge-kiosk-type=fullscreen";
        POINT start; GetCursorPos(out start);
        Process br;
        try { br = Process.Start(exe, a); } catch { return 1; }
        DateTime t0 = DateTime.UtcNow;
        while (true)
        {
            Thread.Sleep(100);
            // أول ثانيتين: ما نقفل (الماوس ممكن تهتز وقت ما ويندوز يشغّل السكرين سيفر)
            if ((DateTime.UtcNow - t0).TotalSeconds > 2.0 && AnyInput(start)) break;
            if ((DateTime.UtcNow - t0).TotalSeconds < 2.0) GetCursorPos(out start);
        }
        KillBrowser();
        try { if (!br.HasExited) br.Kill(); } catch { }
        return 0;
    }
}
