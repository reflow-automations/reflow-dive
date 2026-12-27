// Reads the front window through Windows UI Automation for listen.mjs.
// The Windows twin of names.swift: same JSON lines on stdin and stdout, same replies.
// It never clicks or types: DeskDive does that. It can scroll a named control into view, bring
// a window that is already open to the front, minimize it, press the sound keys and use the clipboard.
//
//   {"id":1,"cmd":"list"}                  named buttons, fields, links, rows and tabs
//   {"id":2,"cmd":"reveal","name":"..."}   scroll a named control that is out of view into view
//   {"id":3,"cmd":"focus"}                 what has the keyboard
//   {"id":4,"cmd":"terminal"}              the text showing in the terminal with the keyboard
//   {"id":5,"cmd":"copy","text":"..."}     put text on the clipboard, keeping the old contents
//   {"id":6,"cmd":"restore"}               put the old clipboard back
//   {"id":7,"cmd":"windows"}               windows: ids of all windows. open: the ones of the user, front
//                                          to back, as {id, app, process, title, screen, minimized}
//   {"id":8,"cmd":"activate","name":"..."} bring an open app to the front, and say {process, app, title}
//                                          of it. "also":["..."] are other names of the same app.
//                                          Console windows only count with "terminal":true
//   {"id":9,"cmd":"microphone"}            the default microphone, as ffmpeg names it
//   {"id":10,"cmd":"at","x":1,"y":2}       what a click on this spot would press
//   {"id":11,"cmd":"locked"}               whether Windows is locked or shows a secure prompt
//   {"id":24,"cmd":"wake"}                 turn the display on when it was off, before a picture: {on, was}
//   {"id":12,"cmd":"starts","name":"..."}  whether opening this file in the folder in front
//                                          starts a program or a script
//   {"id":13,"cmd":"front","hwnd":"..."}   bring the window with this id, from "windows", to the front
//   {"id":14,"cmd":"look","mark":true}     whether the front window looks the same: {hwnd, title, process,
//                                          still, changed, part}. still: as at the last look. changed:
//                                          not as at the look with mark, part: how much of it, 0 to 1.
//                                          Without a marked look there is no changed and no part.
//                                          moving: how much of it is not as at the last look
//   {"id":15,"cmd":"read","name":"..."}    the text on the screen as {text, from, cut}. from: name,
//                                          selection, field, document or screen. The name is optional
//   {"id":25,"cmd":"address","hwnd":".."}  what is in the address bar of that browser: {address}
//   {"id":24,"cmd":"playing"}              whether a video or music plays: {playing}
//   {"id":16,"cmd":"sound","what":"...","times":1}  louder, softer, off, on, play, pause, next or previous
//   {"id":17,"cmd":"minimize"}             minimize the front window
//   {"id":18,"cmd":"arrange","to":"left"}  put a window in a half or a quarter of its screen: left, right,
//                                          top_left, top_right, bottom_left, bottom_right, full, restore,
//                                          narrower, wider or close. Without "hwnd" the one in front.
//                                          close only asks the program, which can ask to save. kill does not
//   {"id":19,"cmd":"set","name":"...","to":"30%"}  put a slider at a number or a percentage, or choose in
//                                          a list. {bar:[left,top,right,bottom]} when it does not let itself
//   {"id":20,"cmd":"list","where":"bar"}   the names in the taskbar, its hidden icons and notifications
//   {"id":22,"cmd":"pointer"}              where the mouse is, and the same as "at" for that spot
//   {"id":23,"cmd":"dialog","hwnd":".."}   all words of that small question window: {text}. Only for
//                                          a real dialog of Windows, where nothing else can be mixed in
//   {"id":21,"cmd":"spots","at":[[1,2],[3,4]]}  the same as "at" for many places, for a drawing: {spots:[...]}
//
// "id" is always the number of the question, so the id of a window is called hwnd in a question.
//
// Started with --hotkey it also writes {"event":"microphone"} when its hotkey is pressed: Ctrl+Alt+M,
// or K, J or U when that one is taken. {"event":"hotkey","key":"..."} says which.
//
// Built with csc.exe, which is part of Windows, so this stays within C# 5.

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Automation;
using System.Windows.Automation.Text;
using Drawing = System.Drawing;
using Forms = System.Windows.Forms;
using Reply = System.Collections.Generic.Dictionary<string, object>;

static class Names
{
    // -- Win32 ---------------------------------------------------------------

    [StructLayout(LayoutKind.Sequential)]
    struct RECT { public int Left, Top, Right, Bottom; }

    delegate bool EnumProc(IntPtr hwnd, IntPtr data);

    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr hwnd, StringBuilder text, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr hwnd, StringBuilder text, int max);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr data);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd, int command);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern void SwitchToThisWindow(IntPtr hwnd, bool byKeys);
    [DllImport("user32.dll")] static extern void mouse_event(uint what, int x, int y, uint data, UIntPtr more);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint from, uint to, bool attach);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd, uint command);
    [DllImport("user32.dll")] static extern int GetWindowLongW(IntPtr hwnd, int index);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);
    [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT point);
    [StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int Size; public RECT Monitor, Work; public uint Flags; }
    delegate bool MonitorProc(IntPtr monitor, IntPtr dc, IntPtr rect, IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, MonitorProc callback, IntPtr data);
    [DllImport("user32.dll")] static extern bool GetMonitorInfoW(IntPtr monitor, ref MONITORINFO info);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT point);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool PostMessageW(IntPtr hwnd, uint message, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd, uint which);
    [StructLayout(LayoutKind.Sequential)] struct PROCESS_BASIC { public IntPtr Status, Peb, Affinity, Priority, Id, Parent; }
    [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr process, int kind, ref PROCESS_BASIC data, int size, out int needed);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint flags);
    delegate uint PowerProc(IntPtr context, uint type, IntPtr setting);
    [StructLayout(LayoutKind.Sequential)] struct POWER_LISTENER { public PowerProc Callback; public IntPtr Context; }
    [DllImport("powrprof.dll")] static extern uint PowerSettingRegisterNotification(ref Guid setting, uint flags, ref POWER_LISTENER listener, out IntPtr handle);
    [DllImport("user32.dll", SetLastError = true)] static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
    [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr desktop);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetUserObjectInformationW(IntPtr handle, int index, StringBuilder text, int bytes, out int needed);
    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr hwnd, int id, uint modifiers, uint key);
    [DllImport("user32.dll")] static extern int GetMessageW(out MSG message, IntPtr hwnd, uint first, uint last);

    [StructLayout(LayoutKind.Sequential)]
    struct MSG { public IntPtr Window; public uint Message; public IntPtr W, L; public uint Time; public int X, Y; }
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attribute, out int value, int size);

    [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")] static extern int DwmGetWindowFrame(IntPtr hwnd, int attribute, out RECT frame, int size);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint otherwise);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr hwnd, int command);
    [DllImport("user32.dll")] static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);

    const uint GW_OWNER = 4, GA_ROOTOWNER = 3;
    const int GWL_EXSTYLE = -20, WS_EX_TOOLWINDOW = 0x80, SW_MINIMIZE = 6, SW_RESTORE = 9, DWMWA_CLOAKED = 14, DWMWA_FRAME = 9;

    static string Title(IntPtr hwnd)
    {
        var text = new StringBuilder(512);
        GetWindowTextW(hwnd, text, text.Capacity);
        return text.ToString();
    }

    static string Class(IntPtr hwnd)
    {
        var text = new StringBuilder(256);
        GetClassNameW(hwnd, text, text.Capacity);
        return text.ToString();
    }

    static uint Pid(IntPtr hwnd)
    {
        uint pid;
        GetWindowThreadProcessId(hwnd, out pid);
        return pid;
    }

    /// Windows keeps hidden Store apps "visible" but cloaked.
    static bool Shown(IntPtr hwnd)
    {
        int cloaked;
        return IsWindowVisible(hwnd) && !(DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, out cloaked, 4) == 0 && cloaked != 0);
    }

    static List<IntPtr> TopWindows()
    {
        var found = new List<IntPtr>();
        EnumWindows(delegate(IntPtr hwnd, IntPtr data) { if (Shown(hwnd)) found.Add(hwnd); return true; }, IntPtr.Zero);
        return found;
    }

    sealed class App { public string Process = "", Name = ""; public uint Parent; }

    static readonly Dictionary<uint, App> apps = new Dictionary<uint, App>();

    static App AppOf(uint pid)
    {
        App known;
        if (apps.TryGetValue(pid, out known)) return known;
        var app = new App();
        try
        {
            using (var process = Process.GetProcessById((int)pid))
            {
                app.Process = process.ProcessName;
                try
                {
                    var basic = new PROCESS_BASIC();
                    int needed;
                    if (NtQueryInformationProcess(process.Handle, 0, ref basic, Marshal.SizeOf(typeof(PROCESS_BASIC)), out needed) == 0) app.Parent = (uint)basic.Parent.ToInt64();
                }
                catch { }
                // Refused for programs that run as administrator.
                try { app.Name = process.MainModule.FileVersionInfo.FileDescription ?? ""; } catch { }
            }
        }
        catch { }
        if (apps.Count > 300) apps.Clear();
        if (app.Process != "") apps[pid] = app;
        return app;
    }

    /// Which program a window belongs to, and its title.
    static Reply About(IntPtr hwnd)
    {
        var app = AppOf(Pid(hwnd));
        string title = Title(hwnd), name = app.Name.Trim() == "" ? app.Process : app.Name;
        // Store apps all belong to one host process. Their window title is the app name.
        if (app.Process.Equals("ApplicationFrameHost", StringComparison.OrdinalIgnoreCase)) name = title;
        return new Reply { { "app", Clean(name, 70) }, { "process", app.Process }, { "title", Clean(title, 120) } };
    }

    static Reply Front(out IntPtr hwnd)
    {
        hwnd = GetForegroundWindow();
        if (hwnd == IntPtr.Zero) return new Reply { { "error", "no app in front" } };
        var about = About(hwnd);
        return new Reply {
            { "app", about["app"] }, { "process", about["process"] }, { "class", Class(hwnd) },
            { "window", about["title"] }, { "hwnd", hwnd.ToInt64().ToString() },
        };
    }

    static Reply Problem(string what) { return new Reply { { "problem", what } }; }

    // -- the accessibility tree ----------------------------------------------

    static readonly Dictionary<int, string> kinds = new Dictionary<int, string> {
        { ControlType.Button.Id, "button" }, { ControlType.SplitButton.Id, "button" },
        { ControlType.MenuItem.Id, "menu item" }, { ControlType.Edit.Id, "field" },
        { ControlType.Document.Id, "field" }, { ControlType.ComboBox.Id, "menu" },
        { ControlType.Hyperlink.Id, "link" }, { ControlType.CheckBox.Id, "checkbox" },
        { ControlType.RadioButton.Id, "option" }, { ControlType.Slider.Id, "slider" },
        { ControlType.TabItem.Id, "tab" }, { ControlType.ListItem.Id, "item" },
        { ControlType.TreeItem.Id, "row" }, { ControlType.DataItem.Id, "row" },
        { ControlType.HeaderItem.Id, "header" },
    };

    static readonly System.Windows.Automation.Condition named = new OrCondition(new[] {
        ControlType.Button, ControlType.SplitButton, ControlType.MenuItem, ControlType.Edit, ControlType.Document,
        ControlType.ComboBox, ControlType.Hyperlink, ControlType.CheckBox, ControlType.RadioButton, ControlType.Slider,
        ControlType.TabItem, ControlType.ListItem, ControlType.TreeItem, ControlType.DataItem, ControlType.HeaderItem,
    }.Select(type => (System.Windows.Automation.Condition)new PropertyCondition(AutomationElement.ControlTypeProperty, type)).ToArray());

    static readonly System.Windows.Automation.Condition onScreen =
        new AndCondition(new PropertyCondition(AutomationElement.IsOffscreenProperty, false), named);

    static CacheRequest Batch(params AutomationProperty[] more)
    {
        var cache = new CacheRequest { AutomationElementMode = AutomationElementMode.Full, TreeScope = TreeScope.Element };
        foreach (var property in new[] {
            AutomationElement.NameProperty, AutomationElement.HelpTextProperty, AutomationElement.ControlTypeProperty,
            AutomationElement.BoundingRectangleProperty, AutomationElement.IsEnabledProperty, AutomationElement.ClassNameProperty,
            TogglePattern.ToggleStateProperty, SelectionItemPattern.IsSelectedProperty, AutomationElement.HasKeyboardFocusProperty,
        }.Concat(more)) cache.Add(property);
        return cache;
    }

    static string Clean(string text, int limit)
    {
        var joined = string.Join(" ", (text ?? "").Split((char[])null, StringSplitOptions.RemoveEmptyEntries));
        return joined.Length > limit ? joined.Substring(0, limit) : joined;
    }

    static string NameOf(AutomationElement element)
    {
        var name = Clean(element.Cached.Name, 70);
        if (name == "") name = Clean(element.Cached.HelpText, 70);
        // The text area of Notepad and Word has a name only in some versions.
        if (name == "" && element.Cached.ControlType == ControlType.Document) name = "Text";
        return name;
    }

    /// A web page is a document too, but not something to type in.
    static bool Typable(AutomationElement element)
    {
        if (element.Cached.ControlType != ControlType.Document) return true;
        var type = element.Cached.ClassName ?? "";
        // Covers "RichEditD2DPT" (Notepad), "RICHEDIT50W" and "WindowsForms10.EDIT.app...".
        return type.IndexOf("edit", StringComparison.OrdinalIgnoreCase) >= 0 || type == "_WwG" || type == "TextBox";
    }

    /// The front window, plus open menus and windows that belong to it.
    static List<IntPtr> Roots(IntPtr front)
    {
        var roots = new List<IntPtr> { front };
        uint pid = Pid(front);
        foreach (var hwnd in TopWindows())
        {
            if (hwnd == front || Pid(hwnd) != pid) continue;
            var type = Class(hwnd);
            if (type == "#32768" || type.Contains("Popup") || (GetWindow(hwnd, GW_OWNER) == front && type.Contains("Menu"))) roots.Insert(0, hwnd);
        }
        return roots;
    }

    static double Area(RECT r) { return Math.Max(0.0, r.Right - r.Left) * Math.Max(0.0, r.Bottom - r.Top); }

    /// Whether nearly all of the page lies within this window.
    static bool Holds(RECT window, RECT page)
    {
        var shared = new RECT {
            Left = Math.Max(window.Left, page.Left), Top = Math.Max(window.Top, page.Top),
            Right = Math.Min(window.Right, page.Right), Bottom = Math.Min(window.Bottom, page.Bottom),
        };
        return Area(page) > 0 && Area(shared) >= 0.9 * Area(page);
    }

    /// The web page inside a program that is built around one, such as WhatsApp. It is a loose
    /// window of another process, and the program does not say that it is there. It belongs to
    /// the smallest window of the program that started it and that it fits in.
    static List<IntPtr> Pages(IntPtr front)
    {
        var pages = new List<IntPtr>();
        uint owner = Pid(front);
        var all = TopWindows();
        foreach (var page in all)
        {
            if (page == front || !Class(page).StartsWith("Chrome_WidgetWin", StringComparison.Ordinal)) continue;
            var app = AppOf(Pid(page));
            RECT inside;
            if (!app.Process.Equals("msedgewebview2", StringComparison.OrdinalIgnoreCase) || app.Parent != owner || !GetWindowRect(page, out inside)) continue;
            var host = IntPtr.Zero;
            double smallest = double.MaxValue;
            foreach (var hwnd in all)
            {
                RECT window;
                if (Pid(hwnd) != owner || !GetWindowRect(hwnd, out window) || !Holds(window, inside) || Area(window) >= smallest) continue;
                host = hwnd;
                smallest = Area(window);
            }
            if (host == front) pages.Add(page);
        }
        return pages;
    }

    static AutomationElementCollection Look(IntPtr root, System.Windows.Automation.Condition condition, params AutomationProperty[] more)
    {
        using (Batch(more).Activate()) return AutomationElement.FromHandle(root).FindAll(TreeScope.Descendants, condition);
    }

    /// The taskbar, the icons behind its arrow, and notifications. They are never the window in front.
    static List<IntPtr> BarWindows()
    {
        var types = new[] { "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "TopLevelWindowForOverflowXamlIsland", "NotifyIconOverflowWindow" };
        return TopWindows().Where(hwnd => types.Contains(Class(hwnd)) || (Class(hwnd) == "Windows.UI.Core.CoreWindow" && AppOf(Pid(hwnd)).Process.Equals("ShellExperienceHost", StringComparison.OrdinalIgnoreCase))).ToList();
    }

    static Reply List() { return List(false); }
    static Reply List(bool bar)
    {
        IntPtr front;
        var reply = Front(out front);
        if (reply.ContainsKey("error") && !bar) return reply;
        var items = new List<Reply>();
        var seen = new HashSet<string>();
        bool partial = false;
        var pages = bar ? new List<IntPtr>() : Pages(front);
        foreach (var root in (bar ? BarWindows() : Roots(front)).Concat(pages))
        {
            bool page = pages.Contains(root);
            RECT window;
            if (!GetWindowRect(root, out window)) continue;
            AutomationElementCollection found;
            try
            {
                found = Look(root, onScreen);
                // A page only starts to name things once somebody asks.
                if (page && found.Count == 0) { Thread.Sleep(300); found = Look(root, onScreen); }
            }
            catch (ElementNotAvailableException) { continue; }
            foreach (AutomationElement element in found)
            {
                if (items.Count >= 800) { partial = true; break; }
                try
                {
                    var box = element.Cached.BoundingRectangle;
                    if (box.IsEmpty || !Typable(element)) continue;
                    double left = Math.Max(box.Left, window.Left), right = Math.Min(box.Right, window.Right);
                    double top = Math.Max(box.Top, window.Top), bottom = Math.Min(box.Bottom, window.Bottom);
                    if (right - left < 3 || bottom - top < 3) continue;
                    string label = NameOf(element), kind = kinds[element.Cached.ControlType.Id];
                    double x = (left + right) / 2, y = (top + bottom) / 2;
                    if (label == "" || !seen.Add(kind + "|" + label + "|" + (int)(x / 4) + "|" + (int)(y / 4))) continue;
                    var item = new Reply { { "kind", kind }, { "name", label }, { "x", x }, { "y", y }, { "width", right - left }, { "height", bottom - top } };
                    if (page) item["page"] = true;
                    if (element.Cached.HasKeyboardFocus) item["cursor"] = true;
                    var toggled = element.GetCachedPropertyValue(TogglePattern.ToggleStateProperty, true);
                    var selected = element.GetCachedPropertyValue(SelectionItemPattern.IsSelectedProperty, true);
                    if (!element.Cached.IsEnabled) item["state"] = "disabled";
                    else if (selected is bool && (bool)selected) item["state"] = "selected";
                    else if (toggled is ToggleState) item["state"] = (ToggleState)toggled == ToggleState.Off ? "off" : "on";
                    items.Add(item);
                }
                catch (ElementNotAvailableException) { }
                catch (KeyNotFoundException) { }
            }
        }
        reply["items"] = items.OrderBy(item => (double)item["y"]).ThenBy(item => (double)item["x"]).ToList();
        reply["partial"] = partial;
        return reply;
    }

    /// Looks through the whole window, out of view included, and scrolls to the best match.
    static Reply Reveal(string wanted)
    {
        var target = Clean(wanted, 70).ToLowerInvariant();
        AutomationElement near = null;
        var front = GetForegroundWindow();
        foreach (AutomationElement element in new[] { front }.Concat(Pages(front)).SelectMany(root => Look(root, named).Cast<AutomationElement>()))
        {
            var label = NameOf(element).ToLowerInvariant();
            if (label == target && ScrollTo(element)) return new Reply { { "found", label } };
            if (near == null && label != "" && label.StartsWith(target, StringComparison.Ordinal)) near = element;
        }
        if (near != null && ScrollTo(near)) return new Reply { { "found", target } };
        return new Reply { { "error", "not in this window" } };
    }

    static bool ScrollTo(AutomationElement element)
    {
        object pattern;
        try
        {
            if (!element.TryGetCurrentPattern(ScrollItemPattern.Pattern, out pattern)) return false;
            ((ScrollItemPattern)pattern).ScrollIntoView();
            return true;
        }
        catch (InvalidOperationException) { return false; }
        catch (ElementNotAvailableException) { return false; }
    }

    /// What has the keyboard.
    static AutomationElement Focused(IntPtr front)
    {
        var element = AutomationElement.FocusedElement;
        // Around a web page the program itself only says that the page has the keyboard.
        if (element != null && (element.Current.ControlType == ControlType.Pane || element.Current.ControlType == ControlType.Window))
        {
            var focused = new PropertyCondition(AutomationElement.HasKeyboardFocusProperty, true);
            foreach (var page in Pages(front)) element = AutomationElement.FromHandle(page).FindFirst(TreeScope.Descendants, focused) ?? element;
        }
        return element;
    }

    /// The text that really is in the field with the keyboard, for the question whether it may
    /// be sent. Only the user gets to see it.
    static Reply Content()
    {
        var element = Focused(GetForegroundWindow());
        if (element == null || element.Current.IsPassword) return new Reply { { "error", "no field" } };
        var type = element.Current.ControlType;
        if (type != ControlType.Edit && type != ControlType.Document && type != ControlType.ComboBox) return new Reply { { "error", "no field" } };
        object pattern;
        string text = null;
        if (element.TryGetCurrentPattern(TextPattern.Pattern, out pattern)) text = ((TextPattern)pattern).DocumentRange.GetText(4001);
        if (string.IsNullOrEmpty(text) && element.TryGetCurrentPattern(ValuePattern.Pattern, out pattern)) text = ((ValuePattern)pattern).Current.Value;
        if (text == null) return new Reply { { "error", "the field does not say" } };
        // Web pages put an invisible character in an empty field.
        return new Reply { { "text", text.Replace("\ufffc", "").Replace("\u200b", "").Replace("\r\n", "\n").Replace('\r', '\n').Trim() } };
    }

    // -- the text on the screen ------------------------------------------------

    /// The most text that is given at once, and when a text is too long to look through.
    const int READ = 6000, HUGE = 300000;

    /// A text, and whether there was more of it.
    sealed class Passage { public string Text = ""; public bool Cut; }

    /// Without the invisible characters of web pages, the ends of lines and rows of empty lines.
    static string Tidy(string text)
    {
        var tidy = new StringBuilder();
        int empty = 0;
        foreach (var line in (text ?? "").Replace("\ufffc", "").Replace("\u200b", "").Replace('\u00a0', ' ').Replace("\r\n", "\n").Replace('\r', '\n').Split('\n').Select(line => line.TrimEnd()))
        {
            empty = line == "" ? empty + 1 : 0;
            if (empty < 2) tidy.Append(line).Append('\n');
        }
        return tidy.ToString().Trim();
    }

    /// Null when there is nothing to tell.
    static Reply Told(Passage passage, string from)
    {
        var text = Tidy(passage.Text);
        if (text == "") return null;
        bool cut = passage.Cut || text.Length > READ;
        // Not halfway an emoji.
        if (text.Length > READ) text = text.Substring(0, char.IsHighSurrogate(text[READ - 1]) ? READ - 1 : READ);
        return new Reply { { "text", text }, { "from", from }, { "cut", cut } };
    }

    /// The text of a document, or of a part of it. When it is too long: what is on the screen,
    /// then what comes after it, and when there is still room what comes before it. The newest
    /// messages of a chat are at the end, and the menu of a page is at the start.
    static Passage Whole(AutomationElement part, TextPattern document, TextPatternRange all)
    {
        var start = all.GetText(READ + 1);
        if (start.Length <= READ) return new Passage { Text = start };
        // In a browser this can take long. Then it is the beginning.
        var framework = part.Current.FrameworkId;
        bool web = framework == "Chrome" || framework == "Gecko";
        return Within(600, delegate { return web ? AroundPage(part, document, all) : AroundText(document, all); }) ?? new Passage { Text = start, Cut = true };
    }

    /// In a program. A range is never moved here: an old text field of Windows takes the
    /// keyboard when that is asked.
    static Passage AroundText(TextPattern document, TextPatternRange all)
    {
        // Tidied before it is measured, because a terminal fills up its lines with spaces.
        var shown = Tidy(string.Concat(document.GetVisibleRanges().Select(range => range.GetText(READ * 4))));
        if (shown == "") return null;
        var text = Tidy(all.GetText(HUGE * 6));
        int at = text.LastIndexOf(shown, StringComparison.Ordinal);
        if (at < 0) return new Passage { Text = shown, Cut = true };
        return new Passage { Text = text.Substring(Math.Max(0, Math.Min(at, text.Length - READ))), Cut = text.Length > READ };
    }

    /// On a web page. A browser needs seconds to give the visible ranges, so its elements tell.
    static Passage AroundPage(AutomationElement part, TextPattern document, TextPatternRange all)
    {
        string head = "", text = "", tail = "";
        TextPatternRange first, last, next = null;
        // To look through all elements of a very long page stops the browser for many seconds.
        if (all.GetText(HUGE).Length == HUGE)
        {
            var box = part.Current.BoundingRectangle;
            first = document.RangeFromPoint(new System.Windows.Point(box.Left + box.Width / 2, box.Top + 20));
            last = first.Clone();
            last.MoveEndpointByRange(TextPatternRangeEndpoint.End, first, TextPatternRangeEndpoint.Start);
        }
        else
        {
            List<AutomationElement> shown;
            using (Batch().Activate()) shown = part.FindAll(TreeScope.Descendants, visible).Cast<AutomationElement>().Where(one => !one.Cached.BoundingRectangle.IsEmpty).ToList();
            if (shown.Count == 0) return null;
            int from, to;
            MainColumn(shown.Select(one => one.Cached.BoundingRectangle).ToList(), out from, out to);
            head = Beginning(Words(shown.Take(from)).Text, READ / 4) + "\n";
            text = Words(shown.Skip(from).Take(to - from)).Text;
            tail = "\n" + Beginning(Words(shown.Skip(to)).Text, READ / 4);
            first = document.RangeFromChild(shown[from]);
            last = document.RangeFromChild(shown[to - 1]);
            if (to < shown.Count) next = document.RangeFromChild(shown[to]);
        }
        // Both start from what shows and go one way from there. To start from the ends of a long
        // page takes a browser seconds.
        const TextPatternRangeEndpoint START = TextPatternRangeEndpoint.Start, END = TextPatternRangeEndpoint.End;
        int room = READ - head.Length - text.Length - tail.Length;
        if (room > 0)
        {
            var after = last.Clone();
            after.MoveEndpointByRange(START, last, END);
            after.MoveEndpointByUnit(END, TextUnit.Character, room);
            if (after.CompareEndpoints(END, all, END) > 0) after.MoveEndpointByRange(END, all, END);
            if (next != null && after.CompareEndpoints(END, next, START) > 0) after.MoveEndpointByRange(END, next, START);
            text += "\n" + after.GetText(room).Trim();
        }
        room = READ - head.Length - text.Length - tail.Length;
        if (room > 100)
        {
            var before = first.Clone();
            before.MoveEndpointByRange(END, first, START);
            before.MoveEndpointByUnit(START, TextUnit.Character, -room);
            if (before.CompareEndpoints(START, all, START) < 0) before.MoveEndpointByRange(START, all, START);
            text = before.GetText(room).Trim() + "\n" + text;
        }
        return new Passage { Text = head + text + tail, Cut = true };
    }

    static string Beginning(string text, int most) { return text.Length > most ? text.Substring(0, most) : text; }

    /// Where the text jumps up, the next column begins. The largest one is what the page is
    /// about: the chat and not the list of chats, the article and not what is beside it.
    static void MainColumn(List<System.Windows.Rect> boxes, out int from, out int to)
    {
        from = 0;
        to = boxes.Count;
        double largest = -1;
        for (int start = 0, i = 1; i <= boxes.Count; i++)
        {
            if (i < boxes.Count && boxes[i - 1].Top - boxes[i].Top < 100) continue;
            var column = boxes.Skip(start).Take(i - start).Aggregate(System.Windows.Rect.Union);
            if (column.Width * column.Height > largest) { largest = column.Width * column.Height; from = start; to = i; }
            start = i;
        }
    }

    /// The text of a field or a document itself. Never of a password field.
    static Passage Own(AutomationElement element)
    {
        object pattern;
        if (element.Current.IsPassword) return new Passage();
        var type = element.Current.ControlType;
        if (element.TryGetCurrentPattern(TextPattern.Pattern, out pattern))
        {
            var document = (TextPattern)pattern;
            var whole = Whole(element, document, document.DocumentRange);
            // An empty field can show a hint, which is its name as well.
            if (type == ControlType.Edit && Clean(whole.Text, READ) == Clean(element.Current.Name, READ)) return new Passage();
            if (Tidy(whole.Text) != "") return whole;
        }
        // Links have a value as well: their address.
        if ((type == ControlType.Edit || type == ControlType.ComboBox || type == ControlType.Document) && element.TryGetCurrentPattern(ValuePattern.Pattern, out pattern))
            return new Passage { Text = ((ValuePattern)pattern).Current.Value };
        return new Passage();
    }

    static Passage Selected(AutomationElement element)
    {
        object pattern;
        if (element.Current.IsPassword || !element.TryGetCurrentPattern(TextPattern.Pattern, out pattern)) return new Passage();
        try
        {
            // Only a caret is not a selection.
            var ranges = ((TextPattern)pattern).GetSelection().Where(range => range.CompareEndpoints(TextPatternRangeEndpoint.Start, range, TextPatternRangeEndpoint.End) != 0);
            var text = string.Join("\n", ranges.Select(range => range.GetText(READ + 1)));
            return new Passage { Text = text, Cut = text.Length > READ };
        }
        catch (InvalidOperationException) { return new Passage(); }
    }

    static readonly System.Windows.Automation.Condition words = new OrCondition(new[] {
        ControlType.Text, ControlType.Hyperlink, ControlType.ListItem, ControlType.TreeItem, ControlType.DataItem, ControlType.HeaderItem,
    }.Select(type => (System.Windows.Automation.Condition)new PropertyCondition(AutomationElement.ControlTypeProperty, type)).ToArray());

    static readonly System.Windows.Automation.Condition visible = new AndCondition(new PropertyCondition(AutomationElement.IsOffscreenProperty, false), words);

    /// The names of the texts, and of links and rows without a text in them, for programs that
    /// do not give their text. In the order of the program, which keeps columns apart.
    static Passage Words(IEnumerable<AutomationElement> found)
    {
        var all = found.Where(element => Clean(element.Cached.Name, READ) != "" && !element.Cached.BoundingRectangle.IsEmpty)
            .Select(element => new { Name = Clean(element.Cached.Name, READ), Box = element.Cached.BoundingRectangle, IsText = element.Cached.ControlType == ControlType.Text }).Take(1500).ToList();
        var texts = all.Where(one => one.IsText).ToList();
        all = all.Where(one => one.IsText || !texts.Any(text => one.Box.Contains(text.Box) && one.Name.Contains(text.Name))).ToList();
        // Some programs name their parts from the bottom up, or in no order at all. Then it goes
        // up often, and not just once for each column.
        int up = 0, down = 0;
        for (int i = 1; i < all.Count; i++)
        {
            if (all[i].Box.Bottom <= all[i - 1].Box.Top) up++;
            if (all[i].Box.Top >= all[i - 1].Box.Bottom) down++;
        }
        if (up * 2 > down) all = all.OrderBy(one => one.Box.Top).ThenBy(one => one.Box.Left).ToList();
        var passage = new StringBuilder();
        for (int i = 0; i < all.Count && passage.Length <= READ; i++)
        {
            if (i > 0)
            {
                var box = all[i - 1].Box;
                double middle = all[i].Box.Top + all[i].Box.Height / 2;
                bool beside = middle > box.Top && middle < box.Bottom;
                passage.Append(!beside ? "\n" : Math.Abs(all[i].Box.Left - box.Right) < 8 ? " " : "  ");
            }
            passage.Append(all[i].Name);
        }
        return new Passage { Text = passage.ToString() };
    }

    /// The text of an element and of everything in it.
    static Passage Inside(AutomationElement element)
    {
        var own = Own(element);
        if (Tidy(own.Text) != "" || element.Current.ControlType == ControlType.Edit) return own;
        // The page around it knows which part of its text this is.
        var page = new TreeWalker(new PropertyCondition(AutomationElement.IsTextPatternAvailableProperty, true)).GetParent(element);
        object pattern;
        if (page != null && page.TryGetCurrentPattern(TextPattern.Pattern, out pattern))
        {
            var document = (TextPattern)pattern;
            try { own = Whole(element, document, document.RangeFromChild(element)); }
            catch (InvalidOperationException) { }
            catch (ArgumentException) { }
            if (Tidy(own.Text) != "") return own;
        }
        AutomationElementCollection found;
        using (Batch().Activate()) found = element.FindAll(TreeScope.Descendants, words);
        own = Words(found.Cast<AutomationElement>());
        return own.Text != "" ? own : new Passage { Text = element.Current.Name };
    }

    /// The element with this name. The whole name goes before the start of a longer one, and
    /// what is on the screen before what is out of view.
    static AutomationElement Find(IntPtr front, string wanted)
    {
        var target = Clean(wanted, 70).ToLowerInvariant();
        AutomationElement best = null;
        int rank = 4;
        foreach (var root in Roots(front).Concat(Pages(front)))
            foreach (AutomationElement element in Look(root, Automation.ControlViewCondition, AutomationElement.IsOffscreenProperty))
            {
                var label = NameOf(element).ToLowerInvariant();
                if (!label.StartsWith(target, StringComparison.Ordinal)) continue;
                int now = (label == target ? 0 : 2) + (element.Cached.IsOffscreen ? 1 : 0);
                if (now >= rank) continue;
                best = element;
                rank = now;
            }
        return best;
    }

    /// The documents and pages in the window, the largest first.
    static List<AutomationElement> Documents(IntPtr front)
    {
        var document = new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Document);
        // The first one is found at once. The others only after the whole of a long page.
        AutomationElement page;
        RECT window;
        using (Batch().Activate()) page = AutomationElement.FromHandle(front).FindFirst(TreeScope.Descendants, document);
        if (page != null && GetWindowRect(front, out window) && page.Cached.BoundingRectangle.Width * page.Cached.BoundingRectangle.Height > Area(window) / 2) return new List<AutomationElement> { page };
        return new[] { front }.Concat(Pages(front)).SelectMany(root => Look(root, document, AutomationElement.IsOffscreenProperty).Cast<AutomationElement>())
            .Where(element => !element.Cached.BoundingRectangle.IsEmpty)
            .OrderBy(element => element.Cached.IsOffscreen).ThenByDescending(element => element.Cached.BoundingRectangle.Width * element.Cached.BoundingRectangle.Height).ToList();
    }

    /// The text on the screen: the element with this name, or else what is selected, what has
    /// the keyboard, the largest document, or all texts that show, whichever comes first.
    static Reply Read(IntPtr front, string name)
    {
        if (front == IntPtr.Zero) return Problem("no app in front");
        if (Clean(name, 70) != "")
        {
            var element = Find(front, name);
            if (element == null) return Problem("not in this window");
            return element.Current.IsPassword ? Problem("that is a password field") : Told(Inside(element), "name") ?? Problem("there is no text in it");
        }
        AutomationElement focused = null;
        try { focused = Focused(front); } catch (ElementNotAvailableException) { }
        // The address bar often has the keyboard, but nobody means that one.
        if (focused != null && Address(focused, focused.Current) != "") focused = null;
        var type = focused == null ? null : focused.Current.ControlType;
        for (int tries = 0; tries < 3; tries++)
        {
            var documents = Documents(front);
            foreach (var element in new[] { focused }.Concat(documents).Where(element => element != null))
            {
                var selected = Told(Selected(element), "selection");
                if (selected != null) return selected;
            }
            // Windows Terminal says that it is a text.
            if (type == ControlType.Edit || type == ControlType.ComboBox || type == ControlType.Document || type == ControlType.Text)
            {
                bool page = type == ControlType.Text || (type == ControlType.Document && !TypableNow(focused.Current));
                var field = Told(Own(focused), page ? "document" : "field");
                if (field != null) return field;
            }
            foreach (var element in documents)
            {
                var text = Told(Own(element), "document");
                if (text != null) return text;
            }
            // A page only starts to tell things once somebody asks.
            if (tries == 2 || (!Class(front).StartsWith("Chrome_WidgetWin", StringComparison.Ordinal) && Pages(front).Count == 0)) break;
            Thread.Sleep(250);
        }
        return Told(Words(Roots(front).Concat(Pages(front)).SelectMany(root => Look(root, visible).Cast<AutomationElement>())), "screen") ?? Problem("there is no text to read");
    }

    /// What stands in the address bar of a browser, without https in front. "" when it is not to be seen.
    static string PageAddress(IntPtr front)
    {
        foreach (AutomationElement field in AutomationElement.FromHandle(front).FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit)))
        {
            // A field in the page itself could call itself the address bar.
            bool inPage = false;
            for (var up = TreeWalker.ControlViewWalker.GetParent(field); up != null && !inPage; up = TreeWalker.ControlViewWalker.GetParent(up)) inPage = up.Current.ControlType == ControlType.Document;
            var value = inPage ? "" : Address(field, field.Current);
            if (value != "") return value.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ? value.Substring(8) : value;
        }
        return "";
    }

    /// The program is always reported, also when the app does not say what has the keyboard.
    static Reply Focus()
    {
        IntPtr front;
        var reply = Front(out front);
        if (reply.ContainsKey("error")) return reply;
        reply["role"] = "";
        reply["label"] = "";
        if (Admin(front)) reply["admin"] = true;
        var about = Within(700, delegate
        {
            var element = Focused(front);
            if (element == null) return null;
            var now = element.Current;
            var parents = new List<string>();
            var walker = TreeWalker.ControlViewWalker;
            for (var up = walker.GetParent(element); up != null && parents.Count < 4; up = walker.GetParent(up))
                parents.Add(Clean(up.Current.ClassName, 40) + "/" + up.Current.AutomationId + "/" + Clean(up.Current.Name, 40));
            return new Reply {
                { "role", now.ControlType == ControlType.Edit || (now.ControlType == ControlType.Document && TypableNow(now)) ? "AXTextArea" : now.ControlType.ProgrammaticName },
                { "label", Clean(now.Name, 300) }, { "password", now.IsPassword }, { "value", Address(element, now) }, { "control", Clean(now.ClassName, 40) + "/" + now.AutomationId }, { "inside", Clean(string.Join(" < ", parents), 500) },
            };
        });
        if (about != null) foreach (var entry in about) reply[entry.Key] = entry.Value;
        // A page chooses its own title, so the address says whether it really is a sheet.
        var title = Title(front);
        if (title.IndexOf(" - Google S", StringComparison.OrdinalIgnoreCase) >= 0)
            reply["sheet"] = "yes".Equals(Within(500, delegate { return PageAddress(front).StartsWith("docs.google.com/spreadsheets/", StringComparison.OrdinalIgnoreCase) ? "yes" : "no"; }));
        return reply;
    }

    /// What is in the address bar of a browser: an address can carry data to a stranger. And in the box
    /// of a program for code that opens files, and runs commands with ">" in front.
    static string Address(AutomationElement element, AutomationElement.AutomationElementInformation now)
    {
        var label = (now.Name ?? "").ToLowerInvariant();
        object pattern;
        if (now.IsPassword || !(label.Contains("address") || label.Contains("adres") || label.Contains("by name") || label.Contains("op naam") || label.Contains("append") || label.Contains("command")) || !element.TryGetCurrentPattern(ValuePattern.Pattern, out pattern)) return "";
        var value = ((ValuePattern)pattern).Current.Value ?? "";
        return value.Length > 2000 ? value.Substring(0, 2000) : value;
    }

    /// What a click here would press. The mouse often lands on the text or icon inside a
    /// button, so its parents are asked too. An empty name means nobody can tell.
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("advapi32.dll")] static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);

    /// Windows takes the input for a program that runs as administrator, and drops it without a word.
    static bool Admin(IntPtr hwnd)
    {
        IntPtr process = OpenProcess(0x1000, false, Pid(hwnd)), token;
        if (process == IntPtr.Zero) return false;
        bool mine = OpenProcessToken(process, 8, out token);
        if (mine) CloseHandle(token);
        CloseHandle(process);
        return !mine;
    }

    static Reply Pointer()
    {
        POINT at;
        if (!GetCursorPos(out at)) return Problem("no mouse");
        var there = Under(at.X, at.Y);
        there["x"] = at.X;
        there["y"] = at.Y;
        return there;
    }

    static Reply Dialog(string id)
    {
        long number;
        var front = long.TryParse(id, out number) ? new IntPtr(number) : GetForegroundWindow();
        if (Class(front) != "#32770") return Problem("no dialog of Windows is in front");
        var all = new List<string> { Title(front) };
        foreach (AutomationElement one in AutomationElement.FromHandle(front).FindAll(TreeScope.Descendants, System.Windows.Automation.Condition.TrueCondition)) if (one.Current.Name != "") all.Add(one.Current.Name);
        // Too much to be only a question, such as a window to choose a file.
        return all.Count > 40 ? Problem("that is no simple question") : new Reply { { "text", string.Join("\n", all) } };
    }

    /// What a press here goes to, with the window that gets it.
    static Reply Under(double x, double y)
    {
        var there = At(x, y);
        var window = GetAncestor(WindowFromPoint(new POINT { X = (int)x, Y = (int)y }), 2);
        there["hwnd"] = window.ToInt64().ToString();
        there["class"] = Class(window);
        there["window"] = Title(window);
        if (there["kind"].Equals("field") && AutomationElement.FromPoint(new System.Windows.Point(x, y)).Current.IsPassword) there["password"] = true;
        if (Admin(window)) there["admin"] = true;
        return there;
    }

    /// What is under each of these places. The full look, also at what has no name, takes long on a web
    /// page, so it is done once for each thing: a canvas is one thing, with many strokes on it.
    static Reply Spots(object list)
    {
        var known = new List<KeyValuePair<AutomationElement, Reply>>();
        var spots = new List<Reply>();
        foreach (var one in (System.Collections.IEnumerable)list)
        {
            var place = ((System.Collections.IEnumerable)one).Cast<object>().Select(Convert.ToDouble).ToArray();
            var window = GetAncestor(WindowFromPoint(new POINT { X = (int)place[0], Y = (int)place[1] }), 2);
            var element = AutomationElement.FromPoint(new System.Windows.Point(place[0], place[1]));
            var same = known.FirstOrDefault(pair => Automation.Compare(pair.Key, element)).Value;
            // Something without a name can lie on top of it, so there every place counts by itself.
            if (same == null || same.ContainsKey("under")) known.Add(new KeyValuePair<AutomationElement, Reply>(element, same = At(place[0], place[1])));
            var spot = new Reply(same);
            spot["hwnd"] = window.ToInt64().ToString();
            spot["class"] = Class(window);
            spots.Add(spot);
        }
        return new Reply { { "spots", spots } };
    }

    static Reply At(double x, double y)
    {
        var there = Pressed(AutomationElement.FromPoint(new System.Windows.Point(x, y)));
        if ((string)there["name"] != "") return there;
        foreach (var page in Pages(GetAncestor(WindowFromPoint(new POINT { X = (int)x, Y = (int)y }), 2)))
        {
            // Everything at this spot, also what has no name: a bin without a label is still a bin.
            var every = Look(page, new PropertyCondition(AutomationElement.IsOffscreenProperty, false)).Cast<AutomationElement>().Where(element => element.Cached.BoundingRectangle.Contains(x, y)).ToList();
            // The last one is drawn on top, as a rule. The other buttons at this spot are given
            // as well, because the rule has exceptions.
            var here = every.Where(element => kinds.ContainsKey(element.Cached.ControlType.Id) && NameOf(element) != "" && element.Cached.ControlType != ControlType.Document).ToList();
            if (here.Count == 0) continue;
            var top = here.Last();
            var found = Pressed(top);
            found["process"] = there["process"];
            var press = new[] { ControlType.Button, ControlType.SplitButton, ControlType.MenuItem, ControlType.Hyperlink };
            var frame = top.Cached.BoundingRectangle;
            Func<AutomationElement, bool> smaller = element => element.Cached.BoundingRectangle.Width * element.Cached.BoundingRectangle.Height < frame.Width * frame.Height && frame.Contains(element.Cached.BoundingRectangle);
            // Clearly smaller, because pages also wrap a whole row in a button without a name.
            if (every.Any(element => press.Contains(element.Cached.ControlType) && NameOf(element) == "" && smaller(element) && element.Cached.BoundingRectangle.Width * element.Cached.BoundingRectangle.Height < frame.Width * frame.Height / 2)) found["unnamed"] = true;
            var icon = every.LastOrDefault(element => (element.Cached.ControlType == ControlType.Image || element.Cached.ControlType == ControlType.Custom) && NameOf(element) != "" && NameOf(element).Length <= 40 && smaller(element));
            if (icon != null) found["inner"] = NameOf(icon);
            found["under"] = here.Take(here.Count - 1).Where(element => press.Contains(element.Cached.ControlType)).Select(NameOf).Distinct().Take(8).ToList();
            return found;
        }
        return there;
    }

    static Reply Pressed(AutomationElement element)
    {
        var walker = TreeWalker.ControlViewWalker;
        string first = "", firstKind = "", process = "";
        bool terminal = false;
        string inner = "";
        for (int level = 0; element != null && level < 5; level++)
        {
            var now = element.Current;
            string name = Clean(now.Name, 120), kind;
            // VS Code and others announce a terminal inside their window like this.
            if (name.StartsWith("Terminal ", StringComparison.OrdinalIgnoreCase) && now.ControlType != ControlType.MenuItem && now.ControlType != ControlType.Button) terminal = true;
            if (name == "") name = Clean(now.HelpText, 120);
            bool known = kinds.TryGetValue(now.ControlType.Id, out kind);
            if (process == "") process = AppOf((uint)now.ProcessId).Process;
            // A text area is a document as well: that is only where the caret goes.
            if (now.ControlType == ControlType.Document && TypableNow(now)) return new Reply { { "name", name == "" ? "Text" : name }, { "kind", "field" }, { "process", process }, { "terminal", terminal } };
            // Some programs make their buttons out of small panes.
            if (level == 0 && now.ControlType == ControlType.Pane && name != "" && now.BoundingRectangle.Width < 400 && now.BoundingRectangle.Height < 100) { first = name; firstKind = "other"; }
            // A page or a window is not the thing that is pressed.
            if (now.ControlType == ControlType.Document || now.ControlType == ControlType.Window || now.ControlType == ControlType.Pane) break;
            if (known) return new Reply { { "name", name == "" ? first : name }, { "kind", kind }, { "process", process }, { "terminal", terminal }, { "inner", inner } };
            if (inner == "" && name != "" && level < 3 && now.ControlType != ControlType.Text) inner = name;
            if (first == "" && name != "") { first = name; firstKind = now.ControlType == ControlType.Text ? "text" : "other"; }
            element = walker.GetParent(element);
        }
        return new Reply { { "name", first }, { "kind", firstKind }, { "process", process }, { "terminal", terminal } };
    }

    static bool TypableNow(AutomationElement.AutomationElementInformation now)
    {
        var type = now.ClassName ?? "";
        return type.IndexOf("edit", StringComparison.OrdinalIgnoreCase) >= 0 || type == "_WwG" || type == "TextBox";
    }

    /// A part of the screen, enlarged, with a cross in the middle of it.
    static Reply CloseUp(double x, double y, double width, double height)
    {
        int w = (int)width, h = (int)height;
        if (w < 40 || h < 40 || w > 2000 || h > 2000) return new Reply { { "error", "wrong size" } };
        double scale = Math.Min(3.0, 1100.0 / Math.Max(w, h));
        using (var part = new Drawing.Bitmap(w, h))
        using (var large = new Drawing.Bitmap((int)(w * scale), (int)(h * scale)))
        using (var from = Drawing.Graphics.FromImage(part))
        using (var to = Drawing.Graphics.FromImage(large))
        using (var file = new MemoryStream())
        {
            from.CopyFromScreen((int)x, (int)y, 0, 0, new Drawing.Size(w, h));
            to.InterpolationMode = Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
            to.DrawImage(part, 0, 0, large.Width, large.Height);
            float cx = large.Width / 2f, cy = large.Height / 2f;
            foreach (var pen in new[] { new Drawing.Pen(Drawing.Color.White, 7), new Drawing.Pen(Drawing.Color.Red, 3) })
                using (pen)
                {
                    to.DrawLine(pen, cx - 26, cy, cx - 6, cy); to.DrawLine(pen, cx + 6, cy, cx + 26, cy);
                    to.DrawLine(pen, cx, cy - 26, cx, cy - 6); to.DrawLine(pen, cx, cy + 6, cx, cy + 26);
                }
            large.Save(file, Drawing.Imaging.ImageFormat.Png);
            return new Reply { { "image", Convert.ToBase64String(file.ToArray()) }, { "width", large.Width }, { "height", large.Height } };
        }
    }

    // -- the live picture and other displays -------------------------------------

    /// The displays from left to right, as the user counts them.
    static List<RECT> Displays()
    {
        var found = new List<RECT>();
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr monitor, IntPtr dc, IntPtr rect, IntPtr data)
        {
            var info = new MONITORINFO { Size = Marshal.SizeOf(typeof(MONITORINFO)) };
            if (GetMonitorInfoW(monitor, ref info)) found.Add(info.Monitor);
            return true;
        }, IntPtr.Zero);
        return found.OrderBy(r => r.Left).ThenBy(r => r.Top).ToList();
    }

    static bool Inside(RECT area, RECT window)
    {
        int x = (window.Left + window.Right) / 2, y = (window.Top + window.Bottom) / 2;
        return x >= area.Left && x < area.Right && y >= area.Top && y < area.Bottom;
    }

    /// The last picture that was sent, and its tag.
    static byte[] sent;
    static string sentTag = "";
    static int pictures;

    /// Whether nothing changed but a blinking caret: a thin upright line. A tick or a letter is wider.
    static bool Alike(byte[] now, int stride)
    {
        if (sent == null || sent.Length != now.Length) return false;
        int left = int.MaxValue, right = -1, top = -1;
        for (int i = 0; i < now.Length; i++)
        {
            if (Math.Abs(now[i] - sent[i]) <= 20) continue;
            int x = i % stride / 3, y = i / stride;
            if (top < 0) top = y;
            left = Math.Min(left, x);
            right = Math.Max(right, x);
            if (right - left >= 3 || y - top >= 40) return false;
        }
        return true;
    }

    /// The display with the front window, small enough for a phone. When it still looks the
    /// same as the picture with this tag, only that is said. `wanted` is another display to show
    /// instead, counted from 1. `front` says where the front window is, whatever is shown.
    static Reply Screen(string seen, object drawn, int wanted)
    {
        var all = Displays();
        if (all.Count == 0) return new Reply { { "error", "no display" } };
        RECT window;
        int at = GetWindowRect(GetForegroundWindow(), out window) ? all.FindIndex(r => Inside(r, window)) : -1;
        if (at < 0) at = Math.Max(0, all.FindIndex(r => r.Left == 0 && r.Top == 0));
        int front = at + 1;
        if (wanted >= 1 && wanted <= all.Count) at = wanted - 1;
        RECT area = all[at];
        int w = area.Right - area.Left, h = area.Bottom - area.Top;
        double scale = Math.Min(1.0, 1280.0 / Math.Max(w, h));
        using (var full = new Drawing.Bitmap(w, h, Drawing.Imaging.PixelFormat.Format24bppRgb))
        using (var small = new Drawing.Bitmap((int)(w * scale), (int)(h * scale), Drawing.Imaging.PixelFormat.Format24bppRgb))
        using (var from = Drawing.Graphics.FromImage(full))
        using (var to = Drawing.Graphics.FromImage(small))
        using (var file = new MemoryStream())
        {
            from.CopyFromScreen(area.Left, area.Top, 0, 0, new Drawing.Size(w, h));
            to.InterpolationMode = Drawing.Drawing2D.InterpolationMode.HighQualityBilinear;
            to.DrawImage(full, 0, 0, small.Width, small.Height);
            // Something wrong in a drawing must not take the live picture away.
            try { Draw(to, drawn as System.Collections.IEnumerable, area, (float)scale); } catch (Exception) { }
            POINT mouse;
            if (GetCursorPos(out mouse) && mouse.X >= area.Left && mouse.X < area.Right && mouse.Y >= area.Top && mouse.Y < area.Bottom)
            {
                float x = (float)((mouse.X - area.Left) * scale), y = (float)((mouse.Y - area.Top) * scale);
                var arrow = new[] { new Drawing.PointF(x, y), new Drawing.PointF(x, y + 17), new Drawing.PointF(x + 5, y + 13), new Drawing.PointF(x + 12, y + 12) };
                to.SmoothingMode = Drawing.Drawing2D.SmoothingMode.AntiAlias;
                to.FillPolygon(Drawing.Brushes.White, arrow);
                to.DrawPolygon(Drawing.Pens.Black, arrow);
            }
            var bits = small.LockBits(new Drawing.Rectangle(0, 0, small.Width, small.Height), Drawing.Imaging.ImageLockMode.ReadOnly, small.PixelFormat);
            var bytes = new byte[Math.Abs(bits.Stride) * small.Height];
            Marshal.Copy(bits.Scan0, bytes, 0, bytes.Length);
            small.UnlockBits(bits);
            var reply = new Reply { { "screens", all.Count }, { "screen", at + 1 }, { "front", front } };
            if (seen != "" && seen == sentTag && seen.StartsWith(at + "-") && Alike(bytes, Math.Abs(bits.Stride))) { reply["tag"] = seen; reply["same"] = true; return reply; }
            sent = bytes;
            // Its start time is in it, so a tag from an earlier run never fits.
            reply["tag"] = sentTag = at + "-" + Process.GetCurrentProcess().Id + "-" + ++pictures;
            var jpeg = Drawing.Imaging.ImageCodecInfo.GetImageEncoders().First(codec => codec.MimeType == "image/jpeg");
            using (var quality = new Drawing.Imaging.EncoderParameters(1))
            {
                quality.Param[0] = new Drawing.Imaging.EncoderParameter(Drawing.Imaging.Encoder.Quality, 55L);
                small.Save(file, jpeg, quality);
            }
            reply["image"] = Convert.ToBase64String(file.ToArray());
            return reply;
        }
    }

    /// The drawings of DeskDive, which are in no picture of the screen. drawings.mjs makes them.
    static void Draw(Drawing.Graphics to, System.Collections.IEnumerable shapes, RECT area, float scale)
    {
        if (shapes == null) return;
        to.SmoothingMode = Drawing.Drawing2D.SmoothingMode.AntiAlias;
        to.TextRenderingHint = Drawing.Text.TextRenderingHint.AntiAlias;
        foreach (var one in shapes.OfType<Dictionary<string, object>>())
        {
            object value;
            if (one.TryGetValue("ink", out value)) DrawInk(to, (Dictionary<string, object>)value, area, scale);
            else if (one.TryGetValue("words", out value)) DrawWords(to, (Dictionary<string, object>)value, area, scale);
        }
    }

    static List<float> Numbers(object list) { return ((System.Collections.IEnumerable)list).Cast<object>().Select(Convert.ToSingle).ToList(); }

    static Drawing.Color ColorOf(object list)
    {
        var c = Numbers(list);
        return Drawing.Color.FromArgb((int)c[3], (int)c[0], (int)c[1], (int)c[2]);
    }

    static void DrawInk(Drawing.Graphics to, Dictionary<string, object> ink, RECT area, float scale)
    {
        var points = ((System.Collections.IEnumerable)ink["points"]).Cast<object>().Select(Numbers).Select(p => new Drawing.PointF((p[0] - area.Left) * scale, (p[1] - area.Top) * scale)).ToArray();
        if (points.Length < 2) return;
        var color = ColorOf(ink["color"]);
        float width = Math.Max(2.5f, Convert.ToSingle(ink["width"]) * scale);
        foreach (var layer in new[] { new { Color = Drawing.Color.FromArgb(90, 0, 0, 0), Width = width + 3 }, new { Color = color, Width = width } })
        {
            // A marker is see-through and has no dark edge.
            if (layer.Width > width && color.A < 255) continue;
            using (var pen = new Drawing.Pen(layer.Color, layer.Width) { StartCap = Drawing.Drawing2D.LineCap.Round, EndCap = Drawing.Drawing2D.LineCap.Round, LineJoin = Drawing.Drawing2D.LineJoin.Round })
                to.DrawLines(pen, points);
        }
    }

    static void DrawWords(Drawing.Graphics to, Dictionary<string, object> words, RECT area, float scale)
    {
        var b = (Dictionary<string, object>)words["bounds"];
        Func<string, float> number = name => Convert.ToSingle(b[name]) * scale;
        var place = new Drawing.RectangleF(number("x") - area.Left * scale, number("y") - area.Top * scale, number("width"), number("height"));
        if ((bool)words["plate"])
            using (var path = new Drawing.Drawing2D.GraphicsPath())
            using (var dark = new Drawing.SolidBrush(Drawing.Color.FromArgb(248, 20, 21, 24)))
            {
                float r = Math.Min(20 * scale, Math.Min(place.Width, place.Height));
                path.AddArc(place.Left, place.Top, r, r, 180, 90);
                path.AddArc(place.Right - r, place.Top, r, r, 270, 90);
                path.AddArc(place.Right - r, place.Bottom - r, r, r, 0, 90);
                path.AddArc(place.Left, place.Bottom - r, r, r, 90, 90);
                path.CloseFigure();
                to.FillPath(dark, path);
            }
        var text = words["text"] as string ?? "";
        if (text == "") return;
        // Never cut off: the letters may be a little wider here than in DeskDive.
        place.Inflate(place.Width * 0.2f, 0);
        using (var font = new Drawing.Font("Segoe UI Semibold", Math.Max(5f, Convert.ToSingle(words["size"]) * scale), Drawing.GraphicsUnit.Pixel))
        using (var ink = new Drawing.SolidBrush(ColorOf(words["color"])))
        using (var dark = new Drawing.SolidBrush(Drawing.Color.FromArgb(20, 21, 24)))
        using (var middle = new Drawing.StringFormat(Drawing.StringFormat.GenericTypographic) { Alignment = Drawing.StringAlignment.Center, LineAlignment = Drawing.StringAlignment.Center, FormatFlags = Drawing.StringFormatFlags.NoWrap | Drawing.StringFormatFlags.NoClip })
        {
            // The same dark edge as in DeskDive, so white letters show on a white page too.
            float edge = Math.Max(1, Math.Min(6, Convert.ToSingle(words["size"]) / 22)) * scale;
            foreach (var shift in new[] { new Drawing.SizeF(-edge, 0), new Drawing.SizeF(edge, 0), new Drawing.SizeF(0, -edge), new Drawing.SizeF(0, edge) })
                to.DrawString(text, font, dark, new Drawing.RectangleF(place.Location + shift, place.Size), middle);
            to.DrawString(text, font, ink, place, middle);
        }
    }

    /// A small picture of a window. Each cell is the average of the real pixels in it, so also
    /// a thin line counts.
    sealed class Glimpse { public IntPtr Window; public RECT Place; public int Wide, Step; public byte[] Cells; }

    static Glimpse last, marked;

    /// Kept, because making them again costs more time than all the rest.
    static Drawing.Bitmap canvas;
    static int[] pixels = new int[0];

    static Glimpse Glance(IntPtr hwnd)
    {
        RECT place;
        // Without the see-through edge, where the window behind it shows.
        if (DwmGetWindowFrame(hwnd, DWMWA_FRAME, out place, Marshal.SizeOf(typeof(RECT))) != 0 && !GetWindowRect(hwnd, out place)) return null;
        int w = place.Right - place.Left, h = place.Bottom - place.Top;
        if (w < 1 || h < 1) return null;
        if (canvas == null || canvas.Width != w || canvas.Height != h)
        {
            if (canvas != null) canvas.Dispose();
            canvas = new Drawing.Bitmap(w, h, Drawing.Imaging.PixelFormat.Format32bppRgb);
            pixels = new int[w * h];
        }
        using (var from = Drawing.Graphics.FromImage(canvas)) from.CopyFromScreen(place.Left, place.Top, 0, 0, canvas.Size);
        var bits = canvas.LockBits(new Drawing.Rectangle(0, 0, w, h), Drawing.Imaging.ImageLockMode.ReadOnly, canvas.PixelFormat);
        Marshal.Copy(bits.Scan0, pixels, 0, pixels.Length);
        canvas.UnlockBits(bits);
        return Shrink(pixels, w, h, new Glimpse { Window = hwnd, Place = place });
    }

    /// Makes the picture at most 320 cells wide.
    static Glimpse Shrink(int[] picture, int w, int h, Glimpse small)
    {
        int step = small.Step = (w + 319) / 320, wide = small.Wide = (w + step - 1) / step, high = (h + step - 1) / step;
        var sums = new int[wide * high * 3];
        for (int y = 0, at = 0; y < h; y++)
            for (int cell = y / step * wide * 3, end = at + w; at < end; cell += 3)
            {
                // Red and blue are added up in one number, which has room for both.
                int redBlue = 0, green = 0;
                for (int stop = Math.Min(at + step, end); at < stop; at++) { redBlue += picture[at] & 0xFF00FF; green += picture[at] >> 8 & 0xFF; }
                sums[cell] += redBlue & 0xFFFF;
                sums[cell + 1] += green;
                sums[cell + 2] += redBlue >> 16;
            }
        small.Cells = new byte[sums.Length];
        for (int i = 0; i < sums.Length; i++)
        {
            int x = i / 3 % wide, y = i / 3 / wide;
            small.Cells[i] = (byte)(sums[i] / (Math.Min(step, w - x * step) * Math.Min(step, h - y * step)));
        }
        return small;
    }

    /// How much a cell differs, from 0 to 255.
    static int Change(Glimpse was, Glimpse now, int cell)
    {
        int most = 0;
        for (int i = cell * 3; i < cell * 3 + 3; i++) most = Math.Max(most, Math.Abs(was.Cells[i] - now.Cells[i]));
        return most;
    }

    /// Whether two looks are the same, apart from a blinking caret and a few loose cells. The
    /// part that differs always counts all of them. A window in another place is not the same.
    static bool Same(Glimpse was, Glimpse now, out double part)
    {
        part = 1;
        if (was == null || was.Window != now.Window || !was.Place.Equals(now.Place)) return false;
        int wide = now.Wide, cells = now.Cells.Length / 3;
        var differ = new List<int>();
        for (int cell = 0; cell < cells; cell++) if (Change(was, now, cell) > 6) differ.Add(cell);
        part = Math.Round((double)differ.Count / cells, 5);
        if (differ.Count > 60) return false;
        var near = differ.Where(cell => differ.Any(other => other != cell && Math.Abs(other % wide - cell % wide) <= 1 && Math.Abs(other / wide - cell / wide) <= 1)).ToList();
        if (differ.Count - near.Count > 4) return false;
        if (near.Count == 0) return true;
        // A caret is an upright line of at most 4 real pixels wide. A tick or a letter is wider.
        int left = near.Min(cell => cell % wide), top = near[0] / wide, bottom = near[near.Count - 1] / wide;
        return near.All(cell => cell % wide - left <= 1) && bottom > top && (bottom - top - 1) * now.Step < 60
            && near.GroupBy(cell => cell / wide).All(row => row.Sum(cell => Change(was, now, cell)) * now.Step <= 4 * 255);
    }

    /// A quick look at the front window, to know when it has come to rest and whether a step
    /// did something. The picture itself is not given.
    static Reply Still(bool mark)
    {
        if (mark) marked = null;
        IntPtr front;
        var about = Front(out front);
        if (about.ContainsKey("error")) return about;
        var now = Glance(front);
        if (now == null) return new Reply { { "error", "the window has no size" } };
        double part;
        var reply = new Reply { { "hwnd", about["hwnd"] }, { "title", about["window"] }, { "process", about["process"] }, { "still", Same(last, now, out part) } };
        reply["moving"] = part;
        last = now;
        if (mark) marked = now;
        if (marked == null) return reply;
        reply["changed"] = !Same(marked, now, out part);
        reply["part"] = part;
        return reply;
    }

    /// An ordinary window that is not minimized.
    static bool Ordinary(IntPtr hwnd) { return !IsIconic(hwnd) && OfUser(hwnd); }

    /// A window that belongs to the user: not the desktop, the taskbar or a helper.
    static bool OfUser(IntPtr hwnd)
    {
        var type = Class(hwnd);
        return Title(hwnd) != "" && (GetWindowLongW(hwnd, GWL_EXSTYLE) & WS_EX_TOOLWINDOW) == 0 && type != "Progman" && type != "WorkerW" && type != "Shell_TrayWnd";
    }

    /// Brings the window that lies on top on this display to the front.
    static Reply FrontOn(RECT area)
    {
        foreach (var hwnd in TopWindows())
        {
            RECT window;
            if (!Ordinary(hwnd) || GetWindow(hwnd, GW_OWNER) != IntPtr.Zero || !GetWindowRect(hwnd, out window) || !Inside(area, window)) continue;
            return ToFront(hwnd) ? new Reply { { "ok", true } } : new Reply { { "problem", "Windows did not allow it" } };
        }
        return new Reply { { "problem", "no window is open there" } };
    }

    /// Moves the front window to this display. A window that fills its display fills the new one.
    static Reply MoveTo(RECT area)
    {
        var hwnd = GetForegroundWindow();
        RECT window;
        if (hwnd == IntPtr.Zero || !Ordinary(hwnd) || !GetWindowRect(hwnd, out window)) return new Reply { { "problem", "there is no window in front" } };
        if (Inside(area, window)) return new Reply { { "ok", true } };
        bool full = IsZoomed(hwnd);
        if (full)
        {
            ShowWindowAsync(hwnd, SW_RESTORE);
            if (!Until(500, () => !IsZoomed(hwnd))) return Problem("the program does not answer");
            GetWindowRect(hwnd, out window);
        }
        int wide = area.Right - area.Left, high = area.Bottom - area.Top;
        int w = Math.Min(window.Right - window.Left, wide - 80), h = Math.Min(window.Bottom - window.Top, high - 120);
        SetWindowPos(hwnd, IntPtr.Zero, area.Left + (wide - w) / 2, area.Top + (high - h) / 3, w, h, NOZORDER | NOACTIVATE | ASYNC);
        RECT now;
        bool moved = Until(600, () => GetWindowRect(hwnd, out now) && Inside(area, now));
        if (full) ShowWindowAsync(hwnd, 3);
        return moved ? new Reply { { "ok", true } } : Problem("it did not move");
    }

    static Reply OnDisplay(Dictionary<string, object> request, Func<RECT, Reply> work)
    {
        var all = Displays();
        int number = Convert.ToInt32(request["screen"]);
        var reply = number < 1 || number > all.Count ? new Reply { { "problem", "no such screen" } } : work(all[number - 1]);
        reply["screens"] = all.Count;
        return reply;
    }

    static readonly HashSet<string> programs = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
        ".exe", ".msi", ".msix", ".appx", ".bat", ".cmd", ".ps1", ".psm1", ".vbs", ".vbe", ".js", ".jse", ".wsf", ".wsh", ".hta",
        ".scr", ".com", ".pif", ".reg", ".jar", ".lnk", ".url", ".cpl", ".msc", ".inf", ".py", ".pyw", ".sh", ".appref-ms", ".iso", ".img", ".vhd", ".vhdx",
    };

    /// Explorer hides the last part of a file name, so "invoice" can be a program. The folder
    /// itself knows. Says true when it cannot tell, unless it is a folder.
    static Reply Starts(string name)
    {
        long front = GetForegroundWindow().ToInt64();
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application"));
        bool seen = false;
        foreach (dynamic window in shell.Windows())
        {
            try
            {
                if (Convert.ToInt64(window.HWND) != front) continue;
                foreach (dynamic item in window.Document.Folder.Items())
                {
                    string path = item.Path, wanted = Clean(name, 120);
                    if (!string.Equals(Clean((string)item.Name, 120), wanted, StringComparison.OrdinalIgnoreCase) && !string.Equals(Path.GetFileName(path), wanted, StringComparison.OrdinalIgnoreCase)) continue;
                    seen = true;
                    if (!(bool)item.IsFolder && programs.Contains(Path.GetExtension(path))) return new Reply { { "starts", true } };
                }
            }
            catch (Exception) { /* a window that is closing, or not a folder */ }
        }
        return new Reply { { "starts", !seen } };
    }

    /// The lock screen and administrator prompts have a desktop of their own.
    static Reply Locked()
    {
        var desktop = OpenInputDesktop(0, false, 1);
        if (desktop == IntPtr.Zero) return new Reply { { "locked", true } };
        var name = new StringBuilder(256);
        int needed;
        bool known = GetUserObjectInformationW(desktop, 2, name, name.Capacity * 2, out needed);
        CloseDesktop(desktop);
        return new Reply { { "locked", !known || name.ToString() != "Default" } };
    }

    /// The lines on screen sit beside the terminal's input, a few levels up.
    /// `least`: fewer lines than that are taken for a part of the window and not for its text.
    static Reply Terminal(int least)
    {
        var element = AutomationElement.FocusedElement;
        var walker = TreeWalker.RawViewWalker;
        for (int level = 0; element != null && level < 6; level++)
        {
            object pattern;
            if (level == 0 && element.TryGetCurrentPattern(TextPattern.Pattern, out pattern))
            {
                var text = string.Concat(((TextPattern)pattern).GetVisibleRanges().Select(range => range.GetText(20000)));
                if (text.Split('\n').Length >= least && text.Trim() != "") return new Reply { { "text", text } };
            }
            var cache = new CacheRequest { TreeFilter = Automation.RawViewCondition };
            cache.Add(AutomationElement.NameProperty);
            AutomationElementCollection lines;
            using (cache.Activate())
                lines = element.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text));
            if (lines.Count >= Math.Max(least, 2)) return new Reply { { "text", string.Join("\n", lines.Cast<AutomationElement>().Select(line => line.Cached.Name)) } };
            element = walker.GetParent(element);
        }
        return new Reply { { "error", "no terminal text" } };
    }

    // -- windows ---------------------------------------------------------------

    static string Bare(string text)
    {
        text = Clean(text, 200).ToLowerInvariant();
        return text.EndsWith(".exe") ? text.Substring(0, text.Length - 4) : text;
    }

    static Reply Windows()
    {
        var all = TopWindows();
        var displays = Displays();
        var open = new List<Reply>();
        foreach (var hwnd in all.Where(OfUser))
        {
            var one = About(hwnd);
            one["id"] = hwnd.ToInt64().ToString();
            // Of a minimized window this is the display it comes back on.
            var info = new MONITORINFO { Size = Marshal.SizeOf(typeof(MONITORINFO)) };
            GetMonitorInfoW(MonitorFromWindow(hwnd, 2), ref info);
            one["screen"] = Math.Max(0, displays.FindIndex(display => display.Equals(info.Monitor))) + 1;
            one["minimized"] = IsIconic(hwnd);
            open.Add(one);
        }
        return new Reply { { "windows", all.Select(hwnd => hwnd.ToInt64().ToString()).ToList() }, { "open", open } };
    }

    /// Brings the window with this id to the front. A window can be closed since the list was made.
    /// Where the part of a window that can be seen has to come.
    static RECT Place(RECT work, RECT now, string to)
    {
        int wide = work.Right - work.Left, middle = work.Left + wide / 2, half = work.Top + (work.Bottom - work.Top) / 2;
        var at = work;
        if (to == "narrower" || to == "wider")
        {
            int size = now.Right - now.Left + (to == "wider" ? wide / 6 : -wide / 6);
            size = Math.Max(wide / 5, Math.Min(wide, size));
            at = now;
            at.Right = Math.Min(work.Right, now.Left + size);
            at.Left = Math.Max(work.Left, at.Right - size);
            return at;
        }
        if (to.EndsWith("left")) at.Right = middle; else if (to.EndsWith("right")) at.Left = middle;
        if (to.StartsWith("top")) at.Bottom = half; else if (to.StartsWith("bottom")) at.Top = half;
        return at;
    }

    static Reply Arrange(string id, string to)
    {
        long number;
        var hwnd = long.TryParse(id, out number) ? new IntPtr(number) : GetForegroundWindow();
        if (hwnd == IntPtr.Zero || !Shown(hwnd) || !OfUser(hwnd)) return Problem("that window is not open any more");
        // A dialog goes together with its program.
        var program = GetAncestor(hwnd, GA_ROOTOWNER);
        if (to != "close" && program != IntPtr.Zero && Shown(program) && OfUser(program)) hwnd = program;
        if (to == "close")
        {
            // This only asks. A program with work that is not saved comes with a question of its own.
            if (!PostMessageW(hwnd, 0x0010, IntPtr.Zero, IntPtr.Zero)) return Problem("Windows did not allow it");
            bool gone = Until(1200, () => !Shown(hwnd));
            return new Reply { { "ok", true }, { "gone", gone } };
        }
        if (to == "kill")
        {
            using (var process = Process.GetProcessById((int)Pid(hwnd))) process.Kill();
            return Until(1500, () => !Shown(hwnd)) ? new Reply { { "ok", true }, { "gone", true } } : Problem("it is still there");
        }
        if (to == "full") { ShowWindowAsync(hwnd, 3); return Until(800, () => IsZoomed(hwnd)) ? new Reply { { "ok", true } } : Problem("this window cannot fill the screen"); }
        if (IsIconic(hwnd) || IsZoomed(hwnd))
        {
            ShowWindowAsync(hwnd, SW_RESTORE);
            if (!Until(800, () => !IsIconic(hwnd) && !IsZoomed(hwnd))) return Problem("the program does not answer");
            // The window grows and shrinks for a moment, and its edges are not right before that is over.
            Thread.Sleep(120);
        }
        if (to == "restore") return new Reply { { "ok", true } };
        if (!new[] { "left", "right", "top_left", "top_right", "bottom_left", "bottom_right", "narrower", "wider" }.Contains(to)) return Problem("unknown place");
        var info = new MONITORINFO { Size = Marshal.SizeOf(typeof(MONITORINFO)) };
        RECT frame, whole;
        if (!GetMonitorInfoW(MonitorFromWindow(hwnd, 2), ref info) || !GetWindowRect(hwnd, out whole)) return Problem("that window is not open any more");
        // Around a window lies an edge that cannot be seen. Without it two halves would have a gap.
        if (DwmGetWindowFrame(hwnd, DWMWA_FRAME, out frame, Marshal.SizeOf(typeof(RECT))) != 0) frame = whole;
        var at = Place(info.Work, frame, to);
        SetWindowPos(hwnd, IntPtr.Zero, at.Left + whole.Left - frame.Left, at.Top + whole.Top - frame.Top,
            at.Right - at.Left + (whole.Right - whole.Left) - (frame.Right - frame.Left), at.Bottom - at.Top + (whole.Bottom - whole.Top) - (frame.Bottom - frame.Top), NOZORDER | NOACTIVATE | ASYNC);
        // Some programs have a smallest size, so only one corner has to be right.
        RECT now;
        return Until(800, () => DwmGetWindowFrame(hwnd, DWMWA_FRAME, out now, Marshal.SizeOf(typeof(RECT))) == 0 && Math.Abs(now.Top - at.Top) < 12 && (Math.Abs(now.Left - at.Left) < 12 || Math.Abs(now.Right - at.Right) < 12))
            ? new Reply { { "ok", true } } : Problem("it did not move");
    }

    /// Puts a slider at a number, or a percentage of its length, or chooses something in a list.
    static Reply Set(string wanted, string kind, string to)
    {
        var target = Clean(wanted, 70).ToLowerInvariant();
        var front = GetForegroundWindow();
        var able = Roots(front).Concat(Pages(front)).SelectMany(root => Look(root, named).Cast<AutomationElement>())
            .Where(one => (one.Cached.ControlType == ControlType.Slider || one.Cached.ControlType == ControlType.ComboBox || one.Cached.ControlType == ControlType.Edit) && (kind == null || kinds[one.Cached.ControlType.Id] == kind)).ToList();
        var found = able.Where(one => NameOf(one).ToLowerInvariant() == target).ToList();
        if (found.Count == 0) found = able.Where(one => NameOf(one).ToLowerInvariant().StartsWith(target, StringComparison.Ordinal)).ToList();
        if (found.Count != 1) return Problem(found.Count == 0 ? "there is no slider or menu with that name" : "that name is there more than once");
        var element = found[0];
        if (!element.Cached.IsEnabled) return Problem("it is disabled");
        object pattern;
        double number;
        if (element.TryGetCurrentPattern(RangeValuePattern.Pattern, out pattern) && double.TryParse(to.Trim().TrimEnd('%').Replace(',', '.'), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out number))
        {
            var range = (RangeValuePattern)pattern;
            double low = range.Current.Minimum, high = range.Current.Maximum, goal = to.Contains("%") ? low + (high - low) * number / 100 : number;
            if (goal < low || goal > high) return Problem("it goes from " + low + " to " + high);
            try
            {
                if (!range.Current.IsReadOnly)
                {
                    range.SetValue(goal);
                    if (Until(500, () => Math.Abs(range.Current.Value - goal) <= Math.Max((high - low) / 50, range.Current.SmallChange))) return new Reply { { "ok", true }, { "value", range.Current.Value } };
                }
            }
            catch (Exception) { }
            var bar = element.Cached.BoundingRectangle;
            if (high > low && !bar.IsEmpty) return new Reply { { "bar", new[] { bar.Left, bar.Top, bar.Right, bar.Bottom } }, { "part", (goal - low) / (high - low) } };
            return Problem("it cannot be set by itself");
        }
        if (!element.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out pattern)) return Problem("it cannot be set by itself. Click it, and look");
        ((ExpandCollapsePattern)pattern).Expand();
        var wish = Clean(to, 70).ToLowerInvariant();
        AutomationElement option = null;
        Until(700, delegate
        {
            var options = element.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.IsSelectionItemPatternAvailableProperty, true)).Cast<AutomationElement>().ToList();
            option = options.FirstOrDefault(one => Clean(one.Current.Name, 70).ToLowerInvariant() == wish);
            // Only the whole name: "Verw" must not become "Verwijderen", which nobody was asked about.
            return option != null;
        });
        // The list stays open, so it is in the next picture and in the next list of names.
        if (option == null) return Problem("the list is open now, but that choice was not found in it. Look, and click it");
        ((SelectionItemPattern)option.GetCurrentPattern(SelectionItemPattern.Pattern)).Select();
        var chosen = Clean(option.Current.Name, 70);
        try { ((ExpandCollapsePattern)pattern).Collapse(); } catch (Exception) { }
        return new Reply { { "ok", true }, { "value", chosen } };
    }

    static Reply FrontById(string id)
    {
        long number;
        if (!long.TryParse(id, out number)) return Problem("no window id");
        var hwnd = new IntPtr(number);
        if (!Shown(hwnd) || !OfUser(hwnd)) return Problem("that window is not open any more");
        return ToFront(hwnd) ? new Reply { { "ok", true } } : Problem("Windows did not allow it");
    }

    static Reply Minimize()
    {
        var hwnd = GetForegroundWindow();
        if (hwnd == IntPtr.Zero || !Ordinary(hwnd)) return Problem("there is no window in front");
        // A dialog goes away together with its program.
        var program = GetAncestor(hwnd, GA_ROOTOWNER);
        if (program != IntPtr.Zero && Shown(program) && Ordinary(program)) hwnd = program;
        ShowWindowAsync(hwnd, SW_MINIMIZE);
        for (int tries = 0; tries < 20; tries++)
        {
            if (IsIconic(hwnd)) return new Reply { { "ok", true } };
            Thread.Sleep(20);
        }
        return Problem("it did not go away");
    }

    /// Brings an open window of this app to the front.
    static Reply Activate(string name, object also, bool terminal)
    {
        var names = new[] { name }.Concat(also is System.Collections.IEnumerable ? ((System.Collections.IEnumerable)also).OfType<string>() : new string[0]).Select(Bare).Where(one => one.Length > 1).ToList();
        if (names.Count == 0) return new Reply { { "error", "no name" } };
        var hwnd = WindowOf(names, terminal);
        if (hwnd == IntPtr.Zero) return Problem("not open");
        if (!ToFront(hwnd)) return Problem("Windows did not allow it");
        var reply = About(hwnd);
        reply["hwnd"] = hwnd.ToInt64().ToString();
        reply["ok"] = true;
        return reply;
    }

    /// The window of the app with one of these names. Windows are listed front to back, so the
    /// one used last wins.
    static IntPtr WindowOf(List<string> names, bool terminal)
    {
        foreach (var hwnd in TopWindows())
        {
            var title = Title(hwnd);
            if (title == "" || GetWindow(hwnd, GW_OWNER) != IntPtr.Zero || (GetWindowLongW(hwnd, GWL_EXSTYLE) & WS_EX_TOOLWINDOW) != 0) continue;
            var app = AppOf(Pid(hwnd));
            var type = Class(hwnd);
            // The desktop itself belongs to Explorer.
            if (type == "Progman" || type == "WorkerW") continue;
            // The program claude.exe in a console is not the Claude app.
            if (!terminal && (type == "ConsoleWindowClass" || type == "CASCADIA_HOSTING_WINDOW_CLASS")) continue;
            bool hosted = app.Process.Equals("ApplicationFrameHost", StringComparison.OrdinalIgnoreCase);
            bool folder = type == "CabinetWClass" && (names.Contains("file explorer") || names.Contains("explorer"));
            if (folder || names.Contains(Bare(app.Process)) || names.Contains(Bare(app.Name)) || (hosted && names.Contains(Bare(title)))) return hwnd;
        }
        return IntPtr.Zero;
    }

    /// Windows lets only the program in front hand over the front, so its thread is joined for a moment.
    const uint NOSIZE = 1, NOMOVE = 2, NOZORDER = 4, NOACTIVATE = 0x10, ASYNC = 0x4000;

    static bool Until(int milliseconds, Func<bool> done)
    {
        for (var clock = Stopwatch.StartNew(); clock.ElapsedMilliseconds < milliseconds; Thread.Sleep(15)) if (done()) return true;
        return done();
    }

    static bool ToFront(IntPtr hwnd)
    {
        // Nothing here waits for the program itself. One that hangs would keep every other question
        // waiting too, also whether the computer is locked.
        if (IsIconic(hwnd)) ShowWindowAsync(hwnd, SW_RESTORE);
        uint ignored, mine = GetCurrentThreadId(), theirs = GetWindowThreadProcessId(GetForegroundWindow(), out ignored);
        bool joined = theirs != 0 && theirs != mine && AttachThreadInput(mine, theirs, true);
        SetWindowPos(hwnd, IntPtr.Zero, 0, 0, 0, 0, NOSIZE | NOMOVE | ASYNC);
        SetForegroundWindow(hwnd);
        if (joined) AttachThreadInput(mine, theirs, false);
        if (Until(400, () => GetForegroundWindow() == hwnd)) return true;
        // Windows gives the front only to the program that had the last input. So this gives an input
        // that does nothing: a mouse that moves by zero.
        mouse_event(0, 0, 0, 0, UIntPtr.Zero);
        SetForegroundWindow(hwnd);
        if (Until(300, () => GetForegroundWindow() == hwnd)) return true;
        SwitchToThisWindow(hwnd, true);
        if (Until(300, () => GetForegroundWindow() == hwnd)) return true;
        // A window that comes back from the taskbar always gets the front. Not a full one: a game in
        // there can take that badly.
        if (IsZoomed(hwnd)) return false;
        ShowWindowAsync(hwnd, SW_MINIMIZE);
        Until(400, () => IsIconic(hwnd));
        ShowWindowAsync(hwnd, SW_RESTORE);
        return Until(600, () => GetForegroundWindow() == hwnd);
    }

    // -- sound -----------------------------------------------------------------

    /// The keys that many keyboards have for this. Windows shows the volume with them, and sends
    /// the others to whatever plays.
    static readonly Dictionary<string, byte> soundKeys = new Dictionary<string, byte> {
        { "louder", 0xAF }, { "softer", 0xAE }, { "next", 0xB0 }, { "previous", 0xB1 },
    };

    static int SoundTimes(object times)
    {
        return times == null ? 1 : (int)Math.Max(1, Math.Min(10, Convert.ToDouble(times)));
    }

    static Reply Sound(string what, object times)
    {
        const uint EXTENDED = 1, UP = 2;
        if (what == "off" || what == "on") return SetMute(what == "off");
        if (what == "play" || what == "pause") return Players(what == "play");
        byte key;
        if (!soundKeys.TryGetValue(what, out key)) return Problem("no such sound command");
        for (int left = what == "louder" || what == "softer" ? SoundTimes(times) : 1; left > 0; left--)
        {
            keybd_event(key, 0, EXTENDED, UIntPtr.Zero);
            keybd_event(key, 0, EXTENDED | UP, UIntPtr.Zero);
            Thread.Sleep(15);
        }
        return new Reply { { "ok", true } };
    }

    /// Pauses what plays, or goes on with what was paused last. The key on a keyboard and the command
    /// of Windows are both one switch: "pause" for a second time starts the music again. So this asks
    /// Windows which programs play. Through reflection, because csc.exe does not know this part.
    /// With `ask` it only looks whether anything plays.
    static Reply Players(bool play, bool ask = false)
    {
        const int PLAYING = 4;
        var type = Type.GetType("Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime");
        if (type == null) return Problem("this Windows does not tell what plays");
        var manager = Finish(type.GetMethod("RequestAsync").Invoke(null, null), type);
        if (manager == null) return Problem("Windows did not tell what plays");
        var all = new List<object>();
        foreach (var one in (System.Collections.IEnumerable)Call(manager, "GetSessions")) all.Add(one);
        Func<object, bool> plays = one =>
        {
            var info = Call(one, "GetPlaybackInfo");
            return Convert.ToInt32(info.GetType().GetProperty("PlaybackStatus").GetValue(info, null)) == PLAYING;
        };
        if (play)
        {
            var last = Call(manager, "GetCurrentSession");
            if (last == null) return Problem("there is nothing to play");
            if (plays(last) || true.Equals(Finish(Call(last, "TryPlayAsync"), typeof(bool)))) return new Reply { { "ok", true } };
            return Problem("the player did not start");
        }
        var busy = all.Where(plays).ToList();
        if (ask) return new Reply { { "ok", true }, { "playing", busy.Count > 0 } };
        if (busy.Count == 0) return Problem("nothing is playing");
        foreach (var one in busy) if (!true.Equals(Finish(Call(one, "TryPauseAsync"), typeof(bool)))) return Problem("the player did not stop");
        return new Reply { { "ok", true } };
    }

    static object Call(object from, string name)
    {
        return from.GetType().GetMethod(name, Type.EmptyTypes).Invoke(from, null);
    }

    /// Waits for an answer of Windows, for one second at most.
    static object Finish(object operation, Type result)
    {
        var ways = System.Reflection.Assembly.Load("System.Runtime.WindowsRuntime, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089").GetType("System.WindowsRuntimeSystemExtensions");
        var way = ways.GetMethods().First(method => method.Name == "AsTask" && method.IsGenericMethod && method.GetParameters().Length == 1 && method.GetParameters()[0].ParameterType.Name == "IAsyncOperation`1");
        var task = (Task)way.MakeGenericMethod(result).Invoke(null, new[] { operation });
        return task.Wait(1000) ? task.GetType().GetProperty("Result").GetValue(task, null) : null;
    }

    /// Only the last two are used. The others hold their place in the list.
    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IEndpointVolume
    {
        void RegisterControlChangeNotify();
        void UnregisterControlChangeNotify();
        void GetChannelCount();
        void SetMasterVolumeLevel();
        void SetMasterVolumeLevelScalar();
        void GetMasterVolumeLevel();
        void GetMasterVolumeLevelScalar();
        void SetChannelVolumeLevel();
        void SetChannelVolumeLevelScalar();
        void GetChannelVolumeLevel();
        void GetChannelVolumeLevelScalar();
        [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid from);
        [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }

    static Reply SetMute(bool mute)
    {
        IDevice device;
        object made;
        bool now;
        var type = typeof(IEndpointVolume).GUID;
        var nobody = Guid.Empty;
        var all = (IDeviceEnumerator)new DeviceEnumerator();
        if (all.GetDefaultAudioEndpoint(0, 1, out device) != 0 || device.Activate(ref type, 23, IntPtr.Zero, out made) != 0) return Problem("there is no sound device");
        var volume = (IEndpointVolume)made;
        // SetMute says 1 when it was like that already.
        if (volume.SetMute(mute, ref nobody) < 0 || volume.GetMute(out now) != 0 || now != mute) return Problem("Windows did not allow it");
        return new Reply { { "ok", true } };
    }

    // -- clipboard -------------------------------------------------------------

    static Forms.DataObject saved;

    static Reply Copy(string text)
    {
        return OnClipboard(delegate
        {
            saved = new Forms.DataObject();
            var old = Forms.Clipboard.GetDataObject();
            // Read now: the program that owns the old contents is only asked when they are read.
            foreach (var format in old == null ? new string[0] : old.GetFormats(false))
            {
                try
                {
                    var data = old.GetData(format, false);
                    if (data != null) saved.SetData(format, false, data);
                }
                catch { /* a format that cannot be read is left out */ }
            }
            var fresh = new Forms.DataObject();
            fresh.SetData(Forms.DataFormats.UnicodeText, true, text);
            // Keeps it out of the Windows clipboard history (Win+V).
            fresh.SetData("ExcludeClipboardContentFromMonitorProcessing", false, new MemoryStream(new byte[4]));
            Forms.Clipboard.SetDataObject(fresh, true, 10, 50);
            copied = GetClipboardSequenceNumber();
        });
    }

    /// How many times the clipboard had changed when the text was put on it.
    static uint copied;
    [DllImport("user32.dll")] static extern uint GetClipboardSequenceNumber();

    static Reply Restore()
    {
        return OnClipboard(delegate
        {
            // The user copied something himself in the meantime. That is his, so it stays.
            if (GetClipboardSequenceNumber() != copied) { saved = null; return; }
            if (saved == null || saved.GetFormats(false).Length == 0) Forms.Clipboard.Clear();
            else Forms.Clipboard.SetDataObject(saved, true, 10, 50);
            saved = null;
        });
    }

    /// The clipboard only works on a single-threaded apartment.
    static Reply OnClipboard(Action work)
    {
        Exception failure = null;
        var thread = new Thread(delegate() { try { work(); } catch (Exception error) { failure = error; } });
        thread.SetApartmentState(ApartmentState.STA);
        thread.IsBackground = true;
        thread.Start();
        if (!thread.Join(1800)) return new Reply { { "error", "the clipboard is busy" } };
        return failure == null ? new Reply { { "ok", true } } : new Reply { { "error", failure.Message } };
    }

    // -- microphone --------------------------------------------------------------

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class DeviceEnumerator { }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDeviceEnumerator
    {
        int EnumAudioEndpoints(int flow, int mask, out IntPtr devices);
        [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IDevice device);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDevice
    {
        [PreserveSig] int Activate(ref Guid id, int context, IntPtr parameters, [MarshalAs(UnmanagedType.IUnknown)] out object made);
        [PreserveSig] int OpenPropertyStore(int access, out IPropertyStore store);
    }

    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore
    {
        int GetCount(out int count);
        int GetAt(int index, out PropertyKey key);
        [PreserveSig] int GetValue(ref PropertyKey key, out PropVariant value);
    }

    [StructLayout(LayoutKind.Sequential)]
    struct PropertyKey { public Guid Set; public int Id; }

    [StructLayout(LayoutKind.Sequential)]
    struct PropVariant { public ushort Type, A, B, C; public IntPtr Value, More; }

    /// Windows and ffmpeg both show the friendly name, such as "Microphone (USB Audio)".
    static Reply Microphone()
    {
        IDevice device;
        IPropertyStore store;
        PropVariant value;
        var friendlyName = new PropertyKey { Set = new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"), Id = 14 };
        var devices = (IDeviceEnumerator)new DeviceEnumerator();
        if (devices.GetDefaultAudioEndpoint(1, 0, out device) != 0 || device.OpenPropertyStore(0, out store) != 0
            || store.GetValue(ref friendlyName, out value) != 0 || value.Type != 31) return new Reply { { "error", "no microphone" } };
        // ffmpeg reads ":" as the end of a name, and shows "_" in its place.
        var name = Marshal.PtrToStringUni(value.Value).Replace(':', '_');
        Marshal.FreeCoTaskMem(value.Value);
        return new Reply { { "device", name } };
    }

    // -- run -----------------------------------------------------------------------

    /// Null when an app takes too long to answer.
    static T Within<T>(int milliseconds, Func<T> work) where T : class
    {
        var task = Task.Run<T>(delegate { try { return work(); } catch (Exception) { return null; } });
        return task.Wait(milliseconds) ? task.Result : null;
    }

    static POWER_LISTENER powerListener;
    static volatile int display = 1;
    static readonly ManualResetEvent displayKnown = new ManualResetEvent(false);

    /// Turns the display on when Windows had turned it off. While it is off nothing is drawn, and every
    /// picture of the screen is the one from before. Costs nothing when it is on.
    static Reply Wake()
    {
        if (powerListener.Callback == null)
        {
            // Kept in a field: Windows calls it for as long as this program runs.
            powerListener.Callback = delegate(IntPtr context, uint type, IntPtr setting)
            {
                // The state comes after a GUID and a length: 0 off, 1 on, 2 dimmed.
                if (setting != IntPtr.Zero) { display = Marshal.ReadInt32(setting, 20); displayKnown.Set(); }
                return 0;
            };
            var state = new Guid("6fe69556-704a-47a0-8f24-c28d936fda47");
            IntPtr handle;
            // It tells the state of now at once.
            if (PowerSettingRegisterNotification(ref state, 2, ref powerListener, out handle) == 0) displayKnown.WaitOne(300);
        }
        if (display != 0) return new Reply { { "on", true }, { "was", true } };
        SetThreadExecutionState(3);
        // A mouse that moves by zero is the input that wakes it.
        mouse_event(1, 0, 0, 0, UIntPtr.Zero);
        bool on = Until(1300, () => display != 0);
        // The first picture after that has to be drawn.
        if (on) Thread.Sleep(300);
        return new Reply { { "on", on }, { "was", false } };
    }

    /// The computer and its screens stay on during a big job. This counts for the thread that asks, so
    /// it must be the main one, and Windows forgets it when this program ends.
    static Reply Awake(bool on)
    {
        const uint CONTINUOUS = 0x80000000, SYSTEM = 1, DISPLAY = 2;
        uint was = SetThreadExecutionState(CONTINUOUS | (on ? SYSTEM | DISPLAY : 0));
        return new Reply { { "ok", was != 0 }, { "was", (was & DISPLAY) != 0 } };
    }

    static Reply Answer(Dictionary<string, object> request)
    {
        object cmd, name, text;
        request.TryGetValue("cmd", out cmd);
        request.TryGetValue("name", out name);
        request.TryGetValue("text", out text);
        object x, y;
        request.TryGetValue("x", out x);
        request.TryGetValue("y", out y);
        Func<string, object> given = key => { object value; return request.TryGetValue(key, out value) ? value : null; };
        switch (cmd as string)
        {
            case "list":
                if ("bar".Equals(given("where"))) return Within(1700, delegate { return List(true); });
                var listed = Within(1700, List);
                if (listed != null) return listed;
                // Not the same as a program without names: it did not answer in time.
                IntPtr front;
                var late = Front(out front);
                late["late"] = true;
                return late;
            case "focus": return Focus();
            case "content": return Within(900, Content);
            case "reveal": return Within(1700, delegate { return Reveal(name as string ?? ""); });
            case "terminal": return Within(1700, delegate { return Terminal(6); });
            case "prompt": return Within(1700, delegate { return Terminal(1); });
            case "copy": return Copy(text as string ?? "");
            case "restore": return Restore();
            case "windows": return Windows();
            case "activate": return Activate(name as string ?? "", given("also"), true.Equals(given("terminal")));
            case "front": return FrontById(Convert.ToString(given("hwnd")));
            case "look": return Still(true.Equals(given("mark")));
            case "read":
                return Within(1400, delegate { return Read(GetForegroundWindow(), name as string ?? ""); }) ?? Problem("the app did not give its text in time");
            case "sound": return Sound(given("what") as string ?? "", given("times"));
            case "playing": return Within(1500, delegate { return Players(false, true); });
            case "address":
                long page;
                if (!long.TryParse(Convert.ToString(given("hwnd")), out page)) return Problem("no window");
                return Within(700, delegate { return new Reply { { "address", PageAddress(new IntPtr(page)) } }; }) ?? Problem("the address did not come in time");
            case "minimize": return Minimize();
            case "microphone": return Microphone();
            case "at": return Within(1200, delegate { return Under(Convert.ToDouble(x), Convert.ToDouble(y)); });
            case "pointer": return Within(1200, Pointer);
            case "dialog": return Within(1200, delegate { return Dialog(Convert.ToString(given("hwnd"))); });
            case "spots": return Within(1700, delegate { return Spots(given("at")); });
            case "arrange": return Arrange(Convert.ToString(given("hwnd")), given("to") as string ?? "");
            case "set": return Within(1700, delegate { return Set(name as string ?? "", given("kind") as string, Convert.ToString(given("to"), System.Globalization.CultureInfo.InvariantCulture)); });
            case "locked": return Locked();
            case "awake": return Awake(true.Equals(given("on")));
            case "wake": return Wake();
            case "screen":
                object drawn, wanted;
                request.TryGetValue("drawn", out drawn);
                request.TryGetValue("screen", out wanted);
                // Somebody watches from the phone, and this reader runs only for as long as he does.
                if (!(bool)Wake()["on"]) return new Reply { { "error", "the display is off" } };
                Awake(true);
                return Screen(text as string ?? "", drawn, Convert.ToInt32(wanted));
            case "front_on": return OnDisplay(request, FrontOn);
            case "move_to": return OnDisplay(request, MoveTo);
            case "closeup":
                object width, height;
                request.TryGetValue("width", out width);
                request.TryGetValue("height", out height);
                return CloseUp(Convert.ToDouble(x), Convert.ToDouble(y), Convert.ToDouble(width), Convert.ToDouble(height));
            case "starts": return Within(1500, delegate { return Starts(name as string ?? ""); });
            default: return new Reply { { "error", "unknown command" } };
        }
    }

    /// The hotkey turns the microphone on and off, whatever is in front.
    static void WatchHotkey(StreamWriter output)
    {
        const uint ALT = 1, CONTROL = 2, NOREPEAT = 0x4000, WM_HOTKEY = 0x0312;
        var thread = new Thread(delegate()
        {
            // Another program can own a combination already, so there are a few to try.
            char key = "MKJU".FirstOrDefault(letter => RegisterHotKey(IntPtr.Zero, 1, ALT | CONTROL | NOREPEAT, (uint)letter));
            bool ours = key != default(char);
            lock (output) output.WriteLine("{\"event\":\"hotkey\",\"key\":\"" + (ours ? "Ctrl+Alt+" + key : "") + "\"}");
            MSG message;
            while (ours && GetMessageW(out message, IntPtr.Zero, 0, 0) > 0)
                if (message.Message == WM_HOTKEY) lock (output) output.WriteLine("{\"event\":\"microphone\"}");
        });
        thread.IsBackground = true;
        thread.Start();
    }

    static int Main(string[] arguments)
    {
        // Positions in real pixels on every display, as DeskDive uses them.
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) { }
        var utf8 = new UTF8Encoding(false);
        var input = new StreamReader(Console.OpenStandardInput(), utf8);
        var output = new StreamWriter(Console.OpenStandardOutput(), utf8) { AutoFlush = true, NewLine = "\n" };
        var json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        if (arguments.Contains("--hotkey")) WatchHotkey(output);
        string line;
        while ((line = input.ReadLine()) != null)
        {
            Dictionary<string, object> request;
            try { request = json.Deserialize<Dictionary<string, object>>(line); } catch (ArgumentException) { continue; }
            if (request == null || !request.ContainsKey("id")) continue;
            // Nobody waits for this answer any more, so it must not be done after all. Only the old
            // clipboard always goes back.
            object until;
            bool late = request.TryGetValue("until", out until) && until != null && !"restore".Equals(request["cmd"]) && (DateTime.UtcNow - new DateTime(1970, 1, 1)).TotalMilliseconds > Convert.ToDouble(until);
            if (late) continue;
            Reply reply;
            try { reply = Answer(request) ?? new Reply { { "error", "the app did not answer in time" } }; }
            catch (Exception error) { reply = new Reply { { "error", error.Message } }; }
            reply["id"] = request["id"];
            lock (output) output.WriteLine(json.Serialize(reply));
        }
        return 0;
    }
}
