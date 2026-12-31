/*
 * CyberPrism 桌面键盘桥（Windows）
 *
 * 全局接收系统按键（WH_KEYBOARD_LL），把当前文字 POST 到设备 /api/typing。
 * 设备端仍需运行「键盘同步」场景。支持：
 *   - 英文 / 数字 / 标点 / Enter / Backspace（全局低层键盘钩子，按当前键盘布局）；
 *   - 中文输入法 / 粘贴 / 任意控件内容（UI Automation 读取焦点输入框的值，
 *     ValuePattern 优先；IME 打开时对 Document 类控件尝试 TextPattern 光标附近文本）；
 *   - 密码框（UI Automation IsPassword）不采集；本程序自己的窗口不采集；
 *   - 托盘菜单：暂停、清空、设备地址、开机自启、退出。
 *
 * 浏览器安全模型无法捕获其它应用按键，所以这是独立的桌面辅助程序。
 * 只在内存保存文字，不把输入内容写入日志或磁盘；仅发送到配置的设备地址。
 */

using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Automation;
using System.Windows.Automation.Text;
using System.Windows.Forms;
using Microsoft.Win32;

namespace CyberPrismKeyboardBridge
{
    internal static class Native
    {
        public const int WH_KEYBOARD_LL = 13;
        public const int WM_KEYDOWN = 0x0100;
        public const int WM_SYSKEYDOWN = 0x0104;
        public const int WM_KEYUP = 0x0101;
        public const int WM_SYSKEYUP = 0x0105;
        public const uint VK_BACK = 0x08;
        public const uint VK_RETURN = 0x0D;
        public const uint VK_PROCESSKEY = 0xE5;
        public const uint VK_PACKET = 0xE7;

        public delegate IntPtr HookProc(int nCode, IntPtr wParam, IntPtr lParam);

        [StructLayout(LayoutKind.Sequential)]
        public struct KBDLLHOOKSTRUCT
        {
            public uint vkCode;
            public uint scanCode;
            public uint flags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct GUITHREADINFO
        {
            public int cbSize;
            public uint flags;
            public IntPtr hwndActive;
            public IntPtr hwndFocus;
            public IntPtr hwndCapture;
            public IntPtr hwndMenuOwner;
            public IntPtr hwndMoveSize;
            public IntPtr hwndCaret;
            public RECT rcCaret;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT { public int left, top, right, bottom; }

        [DllImport("user32.dll", SetLastError = true)]
        public static extern IntPtr SetWindowsHookEx(int idHook, HookProc lpfn, IntPtr hMod, uint dwThreadId);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool UnhookWindowsHookEx(IntPtr hhk);

        [DllImport("user32.dll")]
        public static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("user32.dll")]
        public static extern bool GetKeyboardState(byte[] lpKeyState);

        [DllImport("user32.dll")]
        public static extern short GetAsyncKeyState(int vKey);

        [DllImport("user32.dll")]
        public static extern IntPtr GetKeyboardLayout(uint idThread);

        [DllImport("user32.dll")]
        public static extern bool GetGUIThreadInfo(uint idThread, ref GUITHREADINFO pgui);

        [DllImport("user32.dll")]
        public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int ToUnicodeEx(uint wVirtKey, uint wScanCode, byte[] lpKeyState,
            StringBuilder pwszBuff, int cchBuff, uint wFlags, IntPtr dwhkl);

        [DllImport("kernel32.dll")]
        public static extern IntPtr GetModuleHandle(string lpModuleName);

        [DllImport("imm32.dll")]
        public static extern bool ImmIsIME(IntPtr hkl);

        [DllImport("imm32.dll")]
        public static extern IntPtr ImmGetContext(IntPtr hWnd);

        [DllImport("imm32.dll")]
        public static extern bool ImmReleaseContext(IntPtr hWnd, IntPtr hIMC);

        [DllImport("imm32.dll")]
        public static extern bool ImmGetOpenStatus(IntPtr hIMC);

        [DllImport("imm32.dll")]
        public static extern IntPtr ImmGetDefaultIMEWnd(IntPtr hWnd);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, IntPtr wParam,
            IntPtr lParam, uint fuFlags, uint uTimeout, out IntPtr lpdwResult);

        /// <summary>前景窗口的输入法是否处于组字/中文输入状态。</summary>
        public static bool IsImeOpenForWindow(IntPtr hwnd)
        {
            if (hwnd == IntPtr.Zero) return false;
            try
            {
                uint pid;
                uint tid = GetWindowThreadProcessId(hwnd, out pid);
                IntPtr hkl = GetKeyboardLayout(tid);
                if (hkl == IntPtr.Zero || !ImmIsIME(hkl)) return false;
                // 跨进程 ImmGetContext 常常返回 0；查默认 IME 窗口的 IMC_GETOPENSTATUS。
                IntPtr imeWnd = ImmGetDefaultIMEWnd(hwnd);
                if (imeWnd != IntPtr.Zero)
                {
                    IntPtr result;
                    IntPtr ok = SendMessageTimeout(imeWnd, 0x0283, (IntPtr)0x0005, IntPtr.Zero,
                        0x0002, 60, out result);
                    if (ok != IntPtr.Zero) return (result.ToInt64() & 0xFFFF) != 0;
                }
                // 查不到状态时不要保守跳过：忽略它，让 UIA 的输入框镜像覆盖拼音。
                return false;
            }
            catch { return false; }
        }
    }

    internal sealed class BridgeContext : ApplicationContext
    {
        private const int MAX_STORE = 200;
        private const int MAX_SEND = 128;
        private const string RunKeyPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string RunValueName = "CyberPrismKeyboardBridge";

        private readonly string configPath;
        private string debugLogPath = null;
        private string deviceUrl;
        private readonly int ownPid = System.Diagnostics.Process.GetCurrentProcess().Id;

        private readonly object gate = new object();
        private string buffer = "";
        private string lastStatus = "正在启动…";
        private int lastCount = 0;

        private NotifyIcon tray;
        private ContextMenuStrip menu;
        private ToolStripMenuItem statusItem;
        private ToolStripMenuItem pauseItem;
        private ToolStripMenuItem autoStartItem;
        private System.Windows.Forms.Timer uiTimer;

        private IntPtr hook = IntPtr.Zero;
        private Native.HookProc hookProc;
        private System.Threading.Timer flushTimer;
        private System.Threading.Timer uiaTimer;
        private readonly HttpClient http = new HttpClient { Timeout = TimeSpan.FromMilliseconds(1500) };
        private readonly SemaphoreSlim sendGate = new SemaphoreSlim(1, 1);
        private readonly JavaScriptSerializer json = new JavaScriptSerializer();

        private volatile bool paused;
        private volatile bool passwordFocused;
        private int uiaMirrorTick = Environment.TickCount - 10000;
        private int pollBusy;
        private int uiaDebugTicks = 0;
        private string lastUiaError = null;
        private string lastUiaKey = null;
        private string lastUiaValue = null;
        private string lastUiaText = null;
        private readonly bool startPaused;
        private readonly bool enableUia;

        public BridgeContext(string[] args)
        {
            configPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                "CyberPrism", "keyboard-bridge.url");
            deviceUrl = DefaultUrl();

            bool pauseArg = false;
            bool uiaArg = true;
            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i] ?? "";
                if (a == "--pause" || a == "--paused") pauseArg = true;
                else if (a == "--no-uia") uiaArg = false;
                else if (a == "--log" && i + 1 < args.Length) debugLogPath = args[++i];
                else if (a.StartsWith("--log=")) debugLogPath = a.Substring("--log=".Length);
                else if (a == "--config" && i + 1 < args.Length) configPath = args[++i];
                else if (a.StartsWith("--config=")) configPath = a.Substring("--config=".Length);
                else if (a == "--url" && i + 1 < args.Length) deviceUrl = NormalizeUrl(args[++i]);
                else if (a.StartsWith("--url=")) deviceUrl = NormalizeUrl(a.Substring("--url=".Length));
            }
            startPaused = pauseArg;
            enableUia = uiaArg;
            paused = pauseArg;

            LoadConfig();
            SetupTray();
            SetupHook();

            flushTimer = new System.Threading.Timer(FlushTick, null, Timeout.Infinite, Timeout.Infinite);
            if (enableUia)
                uiaTimer = new System.Threading.Timer(UiaTick, null, 350, 140);
            SetStatus(startPaused ? "已暂停（托盘菜单可恢复）" : "运行中 · 在任意程序中打字");
            try
            {
                tray.ShowBalloonTip(2600, "CyberPrism 键盘桥",
                    startPaused ? "已启动（已暂停）。右键托盘图标可恢复监听。" : "已启动 · 全局键盘同步中。右键托盘图标可暂停或修改设备地址。",
                    ToolTipIcon.Info);
            }
            catch { }
        }

        private static string DefaultUrl() { return "http://prism.local"; }

        private static string NormalizeUrl(string raw)
        {
            string s = (raw ?? "").Trim();
            if (s.Length > 0 && !s.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
                && !s.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) s = "http://" + s;
            return s.TrimEnd('/');
        }

        private void LoadConfig()
        {
            try
            {
                if (File.Exists(configPath))
                {
                    string saved = File.ReadAllText(configPath, Encoding.UTF8).Trim();
                    string u = NormalizeUrl(saved);
                    if (u.Length > 0) deviceUrl = u;
                }
            }
            catch { /* 使用默认或命令行地址 */ }
            if (string.IsNullOrEmpty(deviceUrl)) deviceUrl = DefaultUrl();
        }

        private void SaveConfig()
        {
            try
            {
                string dir = Path.GetDirectoryName(configPath);
                if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                File.WriteAllText(configPath, deviceUrl, new UTF8Encoding(false));
            }
            catch { SetStatus("无法保存设备地址"); }
        }

        private void SetupTray()
        {
            menu = new ContextMenuStrip();
            statusItem = new ToolStripMenuItem("准备启动…") { Enabled = false };
            pauseItem = new ToolStripMenuItem("暂停全局监听");
            pauseItem.Click += delegate
            {
                paused = !paused;
                pauseItem.Checked = paused;
                SetStatus(paused ? "已暂停 · 不会读取按键" : "运行中 · 在任意程序中打字");
                if (!paused) { lastUiaValue = null; lastUiaKey = null; }
            };
            ToolStripMenuItem clearItem = new ToolStripMenuItem("清空设备文字");
            clearItem.Click += delegate
            {
                lock (gate)
                {
                    buffer = "";
                    lastUiaValue = null;
                    lastUiaKey = null;
                    lastUiaText = null;
                }
                ScheduleFlush(15);
                SetStatus("已清空 · 设备回到自动演示");
            };
            ToolStripMenuItem urlItem = new ToolStripMenuItem("设备地址…");
            urlItem.Click += delegate { ShowUrlDialog(); };
            autoStartItem = new ToolStripMenuItem("开机自动启动") { Checked = IsAutoStartEnabled() };
            autoStartItem.Click += delegate
            {
                bool want = !IsAutoStartEnabled();
                SetAutoStart(want);
                autoStartItem.Checked = IsAutoStartEnabled();
                SetStatus(want ? "已设置开机自动启动" : "已取消开机自动启动");
            };
            ToolStripMenuItem exitItem = new ToolStripMenuItem("退出");
            exitItem.Click += delegate { ExitThread(); };
            menu.Items.Add(statusItem);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(pauseItem);
            menu.Items.Add(clearItem);
            menu.Items.Add(urlItem);
            menu.Items.Add(autoStartItem);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(exitItem);

            tray = new NotifyIcon
            {
                Icon = SystemIcons.Application,
                Text = "CyberPrism 键盘桥",
                Visible = true,
                ContextMenuStrip = menu,
            };
            tray.DoubleClick += delegate { ShowUrlDialog(); };
            uiTimer = new System.Windows.Forms.Timer { Interval = 500 };
            uiTimer.Tick += delegate { RefreshUi(); };
            uiTimer.Start();
            RefreshUi();
        }

        private void RefreshUi()
        {
            if (tray == null) return;
            string status;
            lock (gate) status = lastStatus;
            pauseItem.Checked = paused;
            autoStartItem.Checked = IsAutoStartEnabled();
            statusItem.Text = "CyberPrism 键盘桥 · " + (deviceUrl ?? "");
            string tip = "CyberPrism 键盘桥 · " + (paused ? "已暂停" : status);
            if (tip.Length > 63) tip = tip.Substring(0, 63);
            try { tray.Text = tip; } catch { }
        }

        private void Dbg(string message)
        {
            if (string.IsNullOrEmpty(debugLogPath)) return;
            try
            {
                lock (gate)
                    File.AppendAllText(debugLogPath, DateTime.Now.ToString("HH:mm:ss.fff") + " " + message + "\n", Encoding.UTF8);
            }
            catch { }
        }

        private void SetStatus(string status)
        {
            lastStatus = status ?? "";
            Dbg("status: " + lastStatus);
            RefreshUi();
        }

        private void ShowUrlDialog()
        {
            bool wasPaused = paused;
            paused = true;
            try
            {
                using (Form f = new Form())
                {
                    f.Text = "CyberPrism 键盘桥 — 设备地址";
                    f.FormBorderStyle = FormBorderStyle.FixedDialog;
                    f.StartPosition = FormStartPosition.CenterScreen;
                    f.MaximizeBox = false;
                    f.MinimizeBox = false;
                    f.Font = new Font("Microsoft YaHei UI", 9.5f);
                    f.ClientSize = new Size(450, 150);
                    Label label = new Label
                    {
                        Text = "设备地址（例如 http://192.168.3.103 或 http://prism.local）：",
                        AutoSize = false, Dock = DockStyle.Top, Height = 36, Padding = new Padding(10, 12, 10, 0),
                    };
                    TextBox box = new TextBox { Text = deviceUrl, Dock = DockStyle.Top, Margin = new Padding(10) };
                    Panel bottom = new Panel { Dock = DockStyle.Bottom, Height = 42 };
                    Button ok = new Button { Text = "保存并同步", Width = 108, Height = 30, Dock = DockStyle.Right };
                    Button cancel = new Button { Text = "取消", Width = 72, Height = 30, Dock = DockStyle.Right };
                    ok.Click += delegate
                    {
                        string u = NormalizeUrl(box.Text);
                        if (u.Length == 0) { MessageBox.Show("请输入设备地址", "CyberPrism 键盘桥"); return; }
                        deviceUrl = u;
                        SaveConfig();
                        lastUiaValue = null; lastUiaKey = null; lastUiaText = null;
                        SetStatus("设备地址已更新");
                        f.DialogResult = DialogResult.OK;
                        f.Close();
                    };
                    cancel.Click += delegate { f.DialogResult = DialogResult.Cancel; f.Close(); };
                    f.AcceptButton = ok; f.CancelButton = cancel;
                    bottom.Controls.Add(ok); bottom.Controls.Add(cancel);
                    ok.Left = bottom.Width - ok.Width - 12; ok.Top = 6;
                    cancel.Left = ok.Left - cancel.Width - 8; cancel.Top = 6;
                    bottom.Resize += delegate
                    {
                        ok.Left = bottom.Width - ok.Width - 12;
                        cancel.Left = ok.Left - cancel.Width - 8;
                    };
                    f.Controls.Add(box);
                    f.Controls.Add(label);
                    f.Controls.Add(bottom);
                    f.Controls.SetChildIndex(bottom, 2);
                    f.ShowDialog();
                }
            }
            finally
            {
                paused = wasPaused;
                RefreshUi();
            }
        }

        private bool IsAutoStartEnabled()
        {
            try
            {
                using (RegistryKey k = Registry.CurrentUser.OpenSubKey(RunKeyPath, false))
                {
                    if (k == null) return false;
                    object v = k.GetValue(RunValueName);
                    return v != null && String.Equals(Convert.ToString(v), AutoStartCommand(), StringComparison.OrdinalIgnoreCase);
                }
            }
            catch { return false; }
        }

        private string AutoStartCommand()
        {
            return "\"" + Application.ExecutablePath + "\"";
        }

        private void SetAutoStart(bool on)
        {
            try
            {
                using (RegistryKey k = Registry.CurrentUser.OpenSubKey(RunKeyPath, true))
                {
                    if (k == null) return;
                    if (on) k.SetValue(RunValueName, AutoStartCommand());
                    else k.DeleteValue(RunValueName, false);
                }
            }
            catch { SetStatus("无法修改开机自启设置"); }
        }

        private void SetupHook()
        {
            hookProc = HookCallback;
            hook = Native.SetWindowsHookEx(Native.WH_KEYBOARD_LL, hookProc, Native.GetModuleHandle(null), 0);
            if (hook == IntPtr.Zero) SetStatus("键盘监听安装失败（错误 " + Marshal.GetLastWin32Error() + "）");
            else Dbg("hook installed");
        }

        private static bool IsDown(int vk) { return (Native.GetAsyncKeyState(vk) & 0x8000) != 0; }

        private bool IsOwnForeground(IntPtr fg)
        {
            if (fg == IntPtr.Zero) return false;
            uint pid;
            Native.GetWindowThreadProcessId(fg, out pid);
            return pid == (uint)ownPid || pid == 0;
        }

        private IntPtr HookCallback(int nCode, IntPtr wParam, IntPtr lParam)
        {
            try
            {
                int msg = wParam.ToInt32();
                if (nCode >= 0 && (msg == Native.WM_KEYDOWN || msg == Native.WM_SYSKEYDOWN))
                {
                    Native.KBDLLHOOKSTRUCT k = (Native.KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(Native.KBDLLHOOKSTRUCT));
                    HandleKey(k);
                }
            }
            catch { /* 全局钩子绝不能让异常逃逸 */ }
            return Native.CallNextHookEx(hook, nCode, wParam, lParam);
        }

        private void HandleKey(Native.KBDLLHOOKSTRUCT k)
        {
            Dbg("keydown vk=" + k.vkCode + " scan=" + k.scanCode + " flags=" + k.flags);
            if (paused) { Dbg("skip paused"); return; }
            if (passwordFocused) { Dbg("skip passwordFocus"); return; }
            if (IsDown(0x11) || IsDown(0x12) || IsDown(0x5B) || IsDown(0x5C)) { Dbg("skip modifier"); return; } // Ctrl / Alt / Win
            if (IsDown(0x10)) { /* Shift 允许，用于符号与大小写 */ }

            IntPtr fg = Native.GetForegroundWindow();
            if (fg == IntPtr.Zero || IsOwnForeground(fg)) { Dbg("skip own/none fg"); return; }

            // UIA 刚刚镜像了这个输入框：让 UIA 继续负责，避免重复。
            if (unchecked(Environment.TickCount - uiaMirrorTick) < 400) { Dbg("skip recent uia mirror"); return; }

            // IME 组字中：低层钩子看到的是拼音按键，不是最终汉字，跳过。UIA 会镜像输入框内容。
            if (Native.IsImeOpenForWindow(fg)) { Dbg("skip ime open"); return; }

            uint vk = k.vkCode;
            if (vk == Native.VK_PROCESSKEY) return;

            if (vk == Native.VK_BACK)
            {
                bool changed = false;
                lock (gate)
                {
                    if (buffer.Length > 0) { buffer = RemoveLastTextElement(buffer); changed = true; }
                }
                if (changed) ScheduleFlush(55);
                return;
            }
            if (vk == Native.VK_RETURN)
            {
                AppendText("\n");
                ScheduleFlush(55);
                return;
            }

            string text = null;
            if (vk == Native.VK_PACKET)
            {
                if (k.scanCode >= 0x20 && k.scanCode != 0x7F) text = ((char)k.scanCode).ToString();
            }
            else
            {
                try
                {
                    byte[] state = new byte[256];
                    if (!Native.GetKeyboardState(state)) return;
                    uint pid;
                    uint tid = Native.GetWindowThreadProcessId(fg, out pid);
                    IntPtr hkl = Native.GetKeyboardLayout(tid);
                    StringBuilder sb = new StringBuilder(16);
                    int n = Native.ToUnicodeEx(vk, k.scanCode, state, sb, sb.Capacity, 0x4, hkl);
                    if (n > 0)
                    {
                        text = sb.ToString(0, Math.Min(n, sb.Length));
                        // 丢弃控制字符（Tab / Esc 等），保留空格与可打印字符。
                        StringBuilder keep = new StringBuilder();
                        for (int i = 0; i < text.Length; i++)
                        {
                            char c = text[i];
                            if (c == '\r' || c == '\n' || c == '\t') continue;
                            if (char.IsControl(c)) continue;
                            keep.Append(c);
                        }
                        text = keep.Length > 0 ? keep.ToString() : null;
                    }
                }
                catch { text = null; }
            }
            if (!string.IsNullOrEmpty(text))
            {
                AppendText(text);
                ScheduleFlush(55);
            }
        }

        private void AppendText(string text)
        {
            if (string.IsNullOrEmpty(text)) return;
            lock (gate)
            {
                buffer = Tail(buffer + text, MAX_STORE);
            }
        }

        private static string RemoveLastTextElement(string s)
        {
            if (string.IsNullOrEmpty(s)) return s;
            int n = s.Length;
            if (n >= 2 && char.IsLowSurrogate(s[n - 1]) && char.IsHighSurrogate(s[n - 2])) n -= 2;
            else if (n >= 1) n -= 1;
            return s.Substring(0, n);
        }

        private static string Tail(string s, int maxChars)
        {
            if (s == null) return "";
            if (s.Length <= maxChars) return s;
            int start = s.Length - maxChars;
            if (start > 0 && start < s.Length && char.IsLowSurrogate(s[start]) && char.IsHighSurrogate(s[start - 1])) start--;
            return s.Substring(start);
        }

        private void ScheduleFlush(int delayMs)
        {
            try { if (flushTimer != null) flushTimer.Change(delayMs, Timeout.Infinite); }
            catch { }
        }

        private void FlushTick(object state)
        {
            string text;
            lock (gate) text = Tail(buffer, MAX_SEND);
            SendLatest(text);
        }

        private async void SendLatest(string text)
        {
            string baseUrl = deviceUrl;
            if (string.IsNullOrEmpty(baseUrl)) return;
            await sendGate.WaitAsync().ConfigureAwait(false);
            try
            {
                string body;
                try { body = json.Serialize(new Dictionary<string, string> { { "text", text } }); }
                catch { body = "{\"text\":\"\"}"; }
                using (StringContent content = new StringContent(body, Encoding.UTF8, "application/json"))
                using (HttpResponseMessage resp = await http.PostAsync(baseUrl + "/api/typing", content).ConfigureAwait(false))
                {
                    if (!resp.IsSuccessStatusCode)
                    {
                        lock (gate) lastStatus = "发送失败 (HTTP " + (int)resp.StatusCode + ")";
                        return;
                    }
                    string reply = await resp.Content.ReadAsStringAsync().ConfigureAwait(false);
                    int count = -1;
                    try
                    {
                        Dictionary<string, object> jo = json.DeserializeObject(reply) as Dictionary<string, object>;
                        if (jo != null && jo.ContainsKey("count")) count = Convert.ToInt32(jo["count"]);
                    }
                    catch { }
                    lock (gate)
                    {
                        lastCount = count >= 0 ? count : text.Length;
                        lastStatus = "已同步 · " + lastCount + " 字";
                    }
                    Dbg("send ok count=" + count);
                }
            }
            catch (Exception ex)
            {
                lock (gate) lastStatus = "发送失败 · 检查设备地址与连接";
                Dbg("send failed: " + ex.GetType().Name + " " + ex.Message);
            }
            finally
            {
                sendGate.Release();
            }
        }

        private void UiaTick(object state)
        {
            if (!enableUia) return;
            if (Interlocked.CompareExchange(ref pollBusy, 1, 0) != 0) return;
            Task.Run((Action)(() =>
            {
                try { PollUia(); }
                catch (Exception ex)
                {
                    passwordFocused = false;
                    if (lastUiaError != ex.GetType().Name + ex.Message)
                    {
                        lastUiaError = ex.GetType().Name + ex.Message;
                        Dbg("uia exception " + ex.GetType().Name + ": " + ex.Message);
                    }
                }
                finally { Interlocked.Exchange(ref pollBusy, 0); }
            }));
        }

        private static string RuntimeKey(AutomationElement el)
        {
            try { return string.Join(",", Array.ConvertAll(el.GetRuntimeId(), x => x.ToString())); }
            catch { return el.Current.ControlType.ProgrammaticName + ":" + el.Current.Name; }
        }

        private static string ReadTextValue(AutomationElement el, bool tryTextPattern)
        {
            object pat;
            if (el.TryGetCurrentPattern(ValuePattern.Pattern, out pat))
            {
                try { return ((ValuePattern)pat).Current.Value; } catch { }
            }
            if (!tryTextPattern) return null;
            try
            {
                if (!el.TryGetCurrentPattern(TextPattern.Pattern, out pat)) return null;
                TextPattern tp = (TextPattern)pat;
                TextPatternRange range = null;
                try
                {
                    TextPatternRange[] sel = tp.GetSelection();
                    if (sel != null && sel.Length > 0) range = sel[0];
                }
                catch { range = null; }
                if (range == null) range = tp.DocumentRange;
                try
                {
                    range.MoveEndpointByRange(TextPatternRangeEndpoint.End, range, TextPatternRangeEndpoint.Start);
                    range.MoveEndpointByUnit(TextPatternRangeEndpoint.Start, TextUnit.Character, -260);
                }
                catch { }
                string t = range.GetText(600);
                if (t == null) return null;
                if (t.Length > 0 && t[t.Length - 1] == '\0') t = t.TrimEnd('\0');
                return t;
            }
            catch { return null; }
        }

        private void PollUia()
        {
            int tick = Interlocked.Increment(ref uiaDebugTicks);
            if (tick <= 3) Dbg("uia poll tick " + tick + " paused=" + paused + " enable=" + enableUia);
            if (paused || !enableUia) { passwordFocused = false; return; }
            IntPtr fg = Native.GetForegroundWindow();
            if (fg == IntPtr.Zero || IsOwnForeground(fg)) { passwordFocused = false; ResetUiaBaseline(); return; }
            AutomationElement el = AutomationElement.FocusedElement;
            if (el == null) { passwordFocused = false; ResetUiaBaseline(); return; }

            bool pwd = false;
            try
            {
                object p = el.GetCurrentPropertyValue(AutomationElement.IsPasswordProperty);
                if (p is bool) pwd = (bool)p;
            }
            catch { }
            passwordFocused = pwd;
            if (pwd) { ResetUiaBaseline(); return; }

            string key = RuntimeKey(el);
            bool imeOpen = Native.IsImeOpenForWindow(fg);
            string value = ReadTextValue(el, imeOpen);
            if (tick <= 3) Dbg("uia tick " + tick + " key=" + key + " ime=" + imeOpen + " value=" + (value == null ? "null" : "len" + value.Length));
            if (value == null)
            {
                if (key != lastUiaKey) ResetUiaBaseline();
                lastUiaKey = key;
                lastUiaValue = null;
                return;
            }
            if (key != lastUiaKey)
            {
                lastUiaKey = key;
                lastUiaValue = value;
                lastUiaText = value;
                return;
            }
            if (!string.Equals(value, lastUiaValue, StringComparison.Ordinal))
            {
                lastUiaValue = value;
                if (!string.Equals(value, lastUiaText, StringComparison.Ordinal))
                {
                    lastUiaText = value;
                    string tail = Tail(value, MAX_STORE);
                    lock (gate) buffer = tail;
                    uiaMirrorTick = Environment.TickCount;
                    Dbg("uia mirror len=" + tail.Length);
                    ScheduleFlush(45);
                }
            }
        }

        private void ResetUiaBaseline()
        {
            lastUiaKey = null;
            lastUiaValue = null;
            lastUiaText = null;
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                try { if (hook != IntPtr.Zero) Native.UnhookWindowsHookEx(hook); } catch { }
                hook = IntPtr.Zero;
                try { if (flushTimer != null) flushTimer.Dispose(); } catch { }
                try { if (uiaTimer != null) uiaTimer.Dispose(); } catch { }
                try { if (uiTimer != null) uiTimer.Dispose(); } catch { }
                try { if (tray != null) { tray.Visible = false; tray.Dispose(); } } catch { }
                try { http.Dispose(); } catch { }
                try { sendGate.Dispose(); } catch { }
            }
            base.Dispose(disposing);
        }
    }

    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            try
            {
                File.AppendAllText(Path.Combine(Path.GetTempPath(), "cyberprism-keyboard-bridge-startup.log"),
                    DateTime.Now.ToString("s") + " " + string.Join(" ", args) + "\n", Encoding.UTF8);
            }
            catch { }
            bool created = false;
            using (Mutex mutex = new Mutex(true, "Local\\CyberPrismKeyboardBridge", out created))
            {
                if (!created)
                {
                    MessageBox.Show("CyberPrism 键盘桥已经在运行（看系统托盘）。", "CyberPrism 键盘桥");
                    return;
                }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                try
                {
                    BridgeContext context = new BridgeContext(args);
                    Application.Run(context);
                }
                catch (Exception ex)
                {
                    try
                    {
                        File.AppendAllText(Path.Combine(Path.GetTempPath(), "cyberprism-keyboard-bridge-error.log"),
                            DateTime.Now.ToString("s") + " " + ex.ToString() + "\n", Encoding.UTF8);
                    }
                    catch { }
                    MessageBox.Show("CyberPrism 键盘桥启动失败：" + ex.Message, "CyberPrism 键盘桥");
                }
            }
        }
    }
}
