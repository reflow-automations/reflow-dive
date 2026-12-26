// Moves the mouse along a path and holds buttons and keys, for listen.mjs. DeskDive clicks, types and
// drags in a straight line. This does the rest: drawing, dragging along a path, clicking and
// scrolling with a key held, holding a key, hovering and scrolling sideways.
//
// A program of its own, with JSON lines on stdin and stdout like names.exe. All positions are real
// pixels of the screen, on any display.
//
//   {"id":1,"cmd":"arm"}    watch the real mouse and keyboard from now on. Do this BEFORE asking
//                           DeskDive whether it is paused, so nothing falls in between. With
//                           "quiet":300 a hand that just clicked Confirm may still move away
//   {"id":2,"cmd":"run","do":[...],"over":"1234","within":[left,top,right,bottom],"quiet":300,"keep":false}
//                           do these acts in order. First gives {"id":2,"event":"begun","ms":1800}, the
//                           time it is going to take, and at the end one of
//                             {"id":2,"ok":true,"ms":1812}
//                             {"id":2,"stopped":"hand","act":1,"ms":640}    everything has been let go
//                             {"id":2,"error":"..."}                       nothing was done
//                           over: the window, from "windows" or "at", that must be under every press
//                           within: the path stays inside this. quiet: first wait until the real mouse
//                           has been still for so long, for a hand that just clicked Confirm
//                           keep: leave a button that is down as it is, for at most 10 seconds
//   {"id":3,"cmd":"stop"}   let go now, and forget what is waiting. Never waits for anything
//   {"id":4,"cmd":"rest"}   stop watching. Also by itself after three seconds without work
//
//   stopped: hand      the user touched the mouse or the keyboard
//            told      by "stop"
//            program   another program moved the mouse or pressed a key meanwhile
//            window    something else was under the mouse at a press
//            refused   Windows did not take it: locked, or a secure prompt
//            blind     the real mouse cannot be watched, and then nothing is done
//            closed    the program that started this one is gone
//
// The acts. Points are [x,y], or [x,y,ms] to stay there for a moment.
//
//   {"stroke":[[x,y],...],"curve":true}      button down at the first point, along all, up at the last
//   {"drag":[[x,y],...]}                     the same, with the pauses that picking up and dropping need
//   {"click":[x,y],"count":2}                one or more clicks. "ms" is how long it stays down
//   {"hover":[x,y],"ms":700}                 go there and stay
//   {"wheel":[x,y],"steps":-3}               minus is down. With "sideways":true minus is left
//   {"keys":["w"],"ms":1500}                 hold these keys down
//   {"down":[x,y]}  {"up":[x,y]}             apart. The place may be left out of up
//   {"wait":200}
//
//   with, where it makes sense: "button":"right" or "middle", "hold":["Ctrl","Shift","Alt","Space"],
//   and "speed" in pixels a second.
//
// How it lets go, whatever happens: every press is told to a second small process first
// (--guard). When this one ends, for any reason, the pipe between them closes, and the guard lets go
// of what was still down.
//
// Built with csc.exe, which is part of Windows, so this stays within C# 5.

using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using Reply = System.Collections.Generic.Dictionary<string, object>;

[StructLayout(LayoutKind.Sequential)]
struct POINT { public int X, Y; }

[StructLayout(LayoutKind.Sequential)]
struct RECT { public int Left, Top, Right, Bottom; }

[StructLayout(LayoutKind.Sequential)]
struct MOUSEINPUT { public int X, Y; public uint Data, Flags, Time; public IntPtr Extra; }

[StructLayout(LayoutKind.Sequential)]
struct KEYBDINPUT { public ushort Key, Scan; public uint Flags, Time; public IntPtr Extra; }

[StructLayout(LayoutKind.Explicit)]
struct INPUT
{
    [FieldOffset(0)] public uint Type;
    [FieldOffset(8)] public MOUSEINPUT Mouse;
    [FieldOffset(8)] public KEYBDINPUT Keys;
}

// -- what goes to Windows ---------------------------------------------------------

/// Everything that reaches Windows goes through here, so a test can take its place.
class Desk
{
    delegate bool MonitorProc(IntPtr monitor, IntPtr dc, ref RECT area, IntPtr data);

    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint count, INPUT[] inputs, int size);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT point);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
    [DllImport("user32.dll")] static extern uint GetDoubleClickTime();
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, MonitorProc callback, IntPtr data);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT point);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd, uint which);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetPropW(IntPtr hwnd, string name);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("advapi32.dll")] static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);

    public virtual bool Send(INPUT input) { return SendInput(1, new[] { input }, Marshal.SizeOf(typeof(INPUT))) == 1; }

    public virtual POINT Where()
    {
        POINT at;
        if (!GetCursorPos(out at)) throw new InvalidOperationException("Windows does not say where the mouse is: the screen is locked or shows a secure prompt");
        return at;
    }

    /// All displays together. SendInput measures from its left top corner.
    public virtual RECT Whole()
    {
        int x = GetSystemMetrics(76), y = GetSystemMetrics(77);
        return new RECT { Left = x, Top = y, Right = x + GetSystemMetrics(78), Bottom = y + GetSystemMetrics(79) };
    }

    public virtual List<RECT> Displays()
    {
        var all = new List<RECT>();
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr monitor, IntPtr dc, ref RECT area, IntPtr data) { all.Add(area); return true; }, IntPtr.Zero);
        return all;
    }

    /// With the buttons swapped in Windows, the left one of the hardware is the right one.
    public virtual bool Swapped() { return GetSystemMetrics(23) != 0; }
    public virtual int DoubleClick() { return (int)GetDoubleClickTime(); }
    public virtual bool IsDown(int key) { return GetAsyncKeyState(key) < 0; }

    /// Why nothing may be pressed here, or null. The mouse goes to what is on top at that moment, and
    /// that can be something else than what the lock has looked at.
    public virtual string Wrong(int x, int y, IntPtr over)
    {
        IntPtr hit = WindowFromPoint(new POINT { X = x, Y = y }), top = GetAncestor(hit, 2);
        if (hit == IntPtr.Zero) return "no window is there";
        if (GetPropW(hit, "DeskDive.Pill") != IntPtr.Zero || GetPropW(top, "DeskDive.Pill") != IntPtr.Zero) return "the bar of Reflow Dive is there";
        if (over != IntPtr.Zero && top != GetAncestor(over, 2)) return "another window is there";
        uint pid;
        GetWindowThreadProcessId(top, out pid);
        // Windows takes the input for a program that runs as administrator and drops it without a word.
        IntPtr process = OpenProcess(0x1000, false, pid), token;
        if (process == IntPtr.Zero) return null;
        bool mine = OpenProcessToken(process, 8, out token);
        if (mine) CloseHandle(token);
        CloseHandle(process);
        return mine ? null : "that program runs as administrator";
    }

    public virtual bool Watch(bool on) { return Hooks.Set(on); }
}

// -- the real mouse and keyboard ------------------------------------------------------

/// Sees every event before it arrives, and lets all of them pass. On a thread of its own, and only
/// while there is work: Windows waits for it with every movement of the real mouse.
static class Hooks
{
    delegate IntPtr Proc(int code, IntPtr message, IntPtr data);
    [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr Window; public uint Message; public IntPtr W, L; public uint Time; public POINT At; public uint Private; }

    [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookExW(int kind, Proc proc, IntPtr module, uint thread);
    [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr hook);
    [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr message, IntPtr data);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandleW(string name);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern int GetMessageW(out MSG message, IntPtr hwnd, uint first, uint last);
    [DllImport("user32.dll")] static extern bool PeekMessageW(out MSG message, IntPtr hwnd, uint first, uint last, uint remove);
    [DllImport("user32.dll")] static extern bool PostThreadMessageW(uint thread, uint message, IntPtr w, IntPtr l);

    const uint SET = 0x8001;
    // Kept here, or .NET throws them away while Windows still calls them.
    static readonly Proc onMouse = Mouse, onKey = Key;
    static readonly AutoResetEvent answered = new AutoResetEvent(false);
    static IntPtr mouse, keys;
    static uint thread;

    public static bool Set(bool on)
    {
        if (thread == 0)
        {
            var pump = new Thread(Pump) { IsBackground = true, Priority = ThreadPriority.Highest };
            pump.Start();
            answered.WaitOne(1000);
        }
        if (!PostThreadMessageW(thread, SET, new IntPtr(on ? 1 : 0), IntPtr.Zero) || !answered.WaitOne(1000)) return false;
        return !on || (mouse != IntPtr.Zero && keys != IntPtr.Zero);
    }

    static void Pump()
    {
        MSG message;
        // Compiled before the first real event, which then does not have to wait for it.
        System.Runtime.CompilerServices.RuntimeHelpers.PrepareDelegate(onMouse);
        System.Runtime.CompilerServices.RuntimeHelpers.PrepareDelegate(onKey);
        PeekMessageW(out message, IntPtr.Zero, 0, 0, 0);
        thread = GetCurrentThreadId();
        answered.Set();
        while (GetMessageW(out message, IntPtr.Zero, 0, 0) > 0)
        {
            if (message.Message != SET || message.Window != IntPtr.Zero) continue;
            if (mouse != IntPtr.Zero) UnhookWindowsHookEx(mouse);
            if (keys != IntPtr.Zero) UnhookWindowsHookEx(keys);
            mouse = keys = IntPtr.Zero;
            if (message.W != IntPtr.Zero)
            {
                IntPtr module = GetModuleHandleW(null);
                mouse = SetWindowsHookExW(14, onMouse, module, 0);
                keys = SetWindowsHookExW(13, onKey, module, 0);
            }
            answered.Set();
        }
    }

    // Read field by field: a struct would be made anew for every movement.
    static IntPtr Mouse(int code, IntPtr message, IntPtr data)
    {
        if (code == 0) Hands.SawMouse((int)message, Marshal.ReadInt32(data), Marshal.ReadInt32(data, 4), (Marshal.ReadInt32(data, 12) & 3) != 0, Marshal.ReadInt64(data, 24));
        return CallNextHookEx(IntPtr.Zero, code, message, data);
    }

    static IntPtr Key(int code, IntPtr message, IntPtr data)
    {
        // Only whether a key went down. Which one is nobody's business.
        int flags = code == 0 ? Marshal.ReadInt32(data, 8) : 0;
        if (code == 0) Hands.SawKey((flags & 0x80) == 0, (flags & 0x12) != 0, Marshal.ReadInt64(data, 16));
        return CallNextHookEx(IntPtr.Zero, code, message, data);
    }
}

// -- the plan ------------------------------------------------------------------------------

enum Do { Move, Down, Up, Wheel, Sideways, Repeat, Nothing }

/// One event, and how many milliseconds it comes after the one before it.
struct Beat { public double Wait; public Do What; public int X, Y, Key, Act; }

/// Works out everything before anything happens, so a mistake in the last act stops the first one too.
/// Only arithmetic: nothing in here touches the screen.
sealed class Plan
{
    /// An ordinary mouse speaks up 125 times a second, and a quick one 1000 times. On a path it is 200,
    /// so that a fast curve stays round.
    public const double TICK = 8, FINE = 5;
    public const int LEFT = 1, RIGHT = 2, MIDDLE = 4, SHIFT = 16, CTRL = 17, ALT = 18, SPACE = 32;

    public readonly List<Beat> Beats = new List<Beat>();
    public double Time;

    readonly List<RECT> displays;
    readonly RECT? within;
    readonly int doubleClick;
    double pause;
    int x, y, act;
    /// The last press of a button: where, when, and which.
    int pressX = int.MinValue, pressY, pressKey;
    double pressAt;

    public Plan(IEnumerable acts, POINT from, List<RECT> displays, RECT? within, int doubleClick)
    {
        this.displays = displays;
        this.within = within;
        this.doubleClick = doubleClick;
        x = from.X;
        y = from.Y;
        foreach (var one in acts)
        {
            var about = one as Dictionary<string, object>;
            if (about == null) throw new ArgumentException("an act is an object");
            Read(about);
            act++;
        }
        if (act == 0) throw new ArgumentException("there is nothing to do");
        act--;
        if (pause > 0) Add(Do.Nothing, 0);
    }

    static object Get(Dictionary<string, object> from, string key) { object value; return from.TryGetValue(key, out value) ? value : null; }
    static double Number(object value, double otherwise) { return value == null ? otherwise : Convert.ToDouble(value, System.Globalization.CultureInfo.InvariantCulture); }

    void Read(Dictionary<string, object> about)
    {
        int button = ButtonOf(Get(about, "button") as string);
        var hold = KeysOf(Get(about, "hold"));
        if (hold.Any(key => key != CTRL && key != SHIFT && key != ALT && key != SPACE)) throw new ArgumentException("only Ctrl, Shift, Alt and Space can be held with the mouse");
        double speed = Number(Get(about, "speed"), 0), ms = Number(Get(about, "ms"), -1);
        if (speed != 0) speed = Math.Min(6000, Math.Max(100, speed));
        object value;
        if (about.TryGetValue("stroke", out value) || about.TryGetValue("drag", out value))
        {
            bool drag = about.ContainsKey("drag");
            var points = Points(value);
            if (drag && points.Count < 2) throw new ArgumentException("a drag needs a start and an end");
            Glide(points[0]);
            With(hold, delegate
            {
                Press(button, 25);
                // A program only sees that something is picked up after a moment, and where it is
                // dropped after another.
                Rest(drag ? 90 : 20);
                Walk(points, true.Equals(Get(about, "curve")), speed);
                Rest(drag ? 160 : 20);
                Add(Do.Up, button);
            });
            Rest(40);
        }
        else if (about.TryGetValue("click", out value))
        {
            int count = (int)Number(Get(about, "count"), 1);
            if (count < 1 || count > 3) throw new ArgumentException("count is 1, 2 or 3");
            Glide(Place(value));
            With(hold, delegate
            {
                for (int i = 0; i < count; i++)
                {
                    if (i == 0) Press(button, 25);
                    else { Rest(60); Add(Do.Down, button); }
                    Rest(ms < 0 ? 35 : Math.Min(ms, 5000));
                    Add(Do.Up, button);
                }
            });
            Rest(20);
        }
        else if (about.TryGetValue("hover", out value) || about.TryGetValue("move", out value))
        {
            Glide(Place(value));
            Rest(ms < 0 ? 700 : Math.Min(ms, 5000));
        }
        else if (about.TryGetValue("wheel", out value))
        {
            int steps = (int)Number(Get(about, "steps"), 0);
            if (steps == 0 || Math.Abs(steps) > 60) throw new ArgumentException("steps is 1 to 60, or -1 to -60");
            bool sideways = true.Equals(Get(about, "sideways"));
            Glide(Place(value));
            With(hold, delegate
            {
                for (int i = 0; i < Math.Abs(steps); i++)
                {
                    Rest(25);
                    Add(sideways ? Do.Sideways : Do.Wheel, 120 * Math.Sign(steps));
                }
                Rest(25);
            });
        }
        else if (about.TryGetValue("keys", out value))
        {
            var keys = KeysOf(value);
            if (keys.Count == 0) throw new ArgumentException("keys is empty");
            if (ms < 0) ms = 500;
            if (ms > 10000) throw new ArgumentException("a key is held for at most 10 seconds");
            With(keys, delegate
            {
                // A keyboard repeats the last key when it is held. SendInput does not do that by itself.
                bool repeats = !false.Equals(Get(about, "repeat")) && !IsModifier(keys.Last());
                double left = ms;
                for (double step = 500; repeats && left > step; step = 33) { Rest(step); Add(Do.Repeat, keys.Last()); left -= step; }
                Rest(left);
            });
            Rest(20);
        }
        else if (about.TryGetValue("down", out value))
        {
            if (value is IEnumerable && !(value is string)) Glide(Place(value));
            foreach (int key in hold) { Rest(15); Add(Do.Down, key); }
            Press(button, 25);
        }
        else if (about.TryGetValue("up", out value))
        {
            if (value is IEnumerable && !(value is string)) { Glide(Place(value)); Rest(20); }
            Add(Do.Up, button);
            foreach (int key in Enumerable.Reverse(hold)) { Rest(15); Add(Do.Up, key); }
        }
        else if (about.TryGetValue("wait", out value)) Rest(Math.Min(10000, Math.Max(0, Number(value, 0))));
        else throw new ArgumentException("unknown act: " + string.Join(", ", about.Keys.ToArray()));
    }

    // -- one event after the other

    void Rest(double ms) { pause += ms; }

    void Add(Do what, int key)
    {
        Beats.Add(new Beat { Wait = pause, What = what, X = x, Y = y, Key = key, Act = act });
        Time += pause;
        pause = 0;
    }

    void To(double toX, double toY)
    {
        int nextX = (int)Math.Round(toX), nextY = (int)Math.Round(toY);
        if (nextX == x && nextY == y) return;
        x = nextX;
        y = nextY;
        Add(Do.Move, 0);
    }

    /// Two presses close together in place and time are a double click, also when they are two short
    /// lines from one point. Then the second one waits.
    void Press(int button, double before)
    {
        Rest(before);
        double since = Time + pause - pressAt;
        if (button == pressKey && Math.Abs(x - pressX) <= 8 && Math.Abs(y - pressY) <= 8 && since < doubleClick + 30) Rest(doubleClick + 30 - since);
        Add(Do.Down, button);
        pressX = x;
        pressY = y;
        pressKey = button;
        pressAt = Time;
    }

    void With(List<int> hold, Action work)
    {
        foreach (int key in hold) { Rest(20); Add(Do.Down, key); }
        if (hold.Count > 0) Rest(20);
        work();
        foreach (int key in Enumerable.Reverse(hold)) { Rest(20); Add(Do.Up, key); }
    }

    /// Goes there without a button, as fast as DeskDive does.
    void Glide(double[] to)
    {
        double fromX = x, fromY = y, dx = to[0] - fromX, dy = to[1] - fromY, far = Math.Sqrt(dx * dx + dy * dy);
        double time = Math.Min(220, Math.Max(90, 90 + 0.2 * far));
        int steps = far <= 3 ? 1 : (int)Math.Ceiling(time / TICK);
        for (int i = 1; i <= steps; i++)
        {
            double part = (double)i / steps, eased = part * part * (3 - 2 * part);
            Rest(TICK);
            double nextX = fromX + dx * eased, nextY = fromY + dy * eased;
            // Between displays of different sizes there are places that do not exist.
            if (i == steps || OnDisplay(nextX, nextY)) To(nextX, nextY);
        }
    }

    // -- a path at the speed of a hand

    void Walk(List<double[]> points, bool curve, double speed)
    {
        // In pieces, when it has to stay somewhere on the way.
        var piece = new List<double[]> { points[0] };
        if (points[0].Length > 2) Rest(points[0][2]);
        for (int i = 1; i < points.Count; i++)
        {
            piece.Add(points[i]);
            bool stays = points[i].Length > 2 && points[i][2] > 0;
            if (!stays && i < points.Count - 1) continue;
            foreach (var step in Timed(Dense(piece, curve), speed)) { Rest(step[2]); To(Inside(step[0], true), Inside(step[1], false)); }
            if (stays) Rest(Math.Min(5000, points[i][2]));
            piece = new List<double[]> { points[i] };
        }
    }

    double Inside(double value, bool across)
    {
        if (within == null) return value;
        return across ? Math.Min(within.Value.Right - 1, Math.Max(within.Value.Left, value)) : Math.Min(within.Value.Bottom - 1, Math.Max(within.Value.Top, value));
    }

    /// The path as points a pixel apart: {x, y, corner}. A curve goes smoothly through all points, and
    /// is smooth where it closes too.
    public static List<double[]> Dense(List<double[]> given, bool curve)
    {
        var points = new List<double[]>();
        foreach (var point in given) if (points.Count == 0 || Far(points[points.Count - 1], point) > 0.5) points.Add(point);
        var path = new List<double[]> { new[] { points[0][0], points[0][1], 0 } };
        int last = points.Count - 1;
        if (last < 1) return path;
        bool closed = curve && last >= 3 && Far(points[0], points[last]) < 3;
        for (int i = 0; i < last; i++)
        {
            double[] from = points[i], to = points[i + 1];
            double length = Far(from, to);
            if (!curve || last == 1)
            {
                int parts = Math.Max(1, (int)Math.Ceiling(length));
                for (int k = 1; k <= parts; k++) path.Add(new[] { from[0] + (to[0] - from[0]) * k / parts, from[1] + (to[1] - from[1]) * k / parts, k == parts ? 1 : 0 });
                continue;
            }
            double[] before = i > 0 ? points[i - 1] : closed ? points[last - 1] : Beyond(to, from), after = i + 2 <= last ? points[i + 2] : closed ? points[1] : Beyond(from, to);
            // The centripetal kind of Catmull and Rom, which makes no loops where points lie close.
            double t0 = 0, t1 = Math.Sqrt(Math.Max(0.01, Far(before, from))), t2 = t1 + Math.Sqrt(length), t3 = t2 + Math.Sqrt(Math.Max(0.01, Far(to, after)));
            int pieces = Math.Max(2, (int)Math.Ceiling(length * 1.2));
            for (int k = 1; k <= pieces; k++)
            {
                double t = t1 + (t2 - t1) * k / pieces;
                var spot = new double[3];
                for (int d = 0; d < 2; d++)
                {
                    double a1 = Mix(before[d], from[d], t0, t1, t), a2 = Mix(from[d], to[d], t1, t2, t), a3 = Mix(to[d], after[d], t2, t3, t);
                    spot[d] = Mix(Mix(a1, a2, t0, t2, t), Mix(a2, a3, t1, t3, t), t1, t2, t);
                }
                path.Add(spot);
            }
        }
        return path;
    }

    static double Mix(double a, double b, double from, double to, double t) { return a + (b - a) * (t - from) / (to - from); }
    static double[] Beyond(double[] from, double[] through) { return new[] { 2 * through[0] - from[0], 2 * through[1] - from[1] }; }
    static double Far(double[] a, double[] b) { double dx = a[0] - b[0], dy = a[1] - b[1]; return Math.Sqrt(dx * dx + dy * dy); }

    /// Where the mouse is at each tick: {x, y, milliseconds since the one before}. It starts and ends
    /// slowly and brakes for a bend, like a hand, so a program that is a bit behind loses nothing.
    public static List<double[]> Timed(List<double[]> path, double speed)
    {
        int n = path.Count;
        var steps = new List<double[]>();
        if (n < 2) return steps;
        var between = new double[n];
        double length = 0;
        for (int i = 1; i < n; i++) length += between[i] = Far(path[i - 1], path[i]);
        // A long line goes faster than a short one, as people do it.
        double top = speed > 0 ? speed : Math.Min(3500, Math.Max(900, 800 + 0.9 * length)), slow = top * 0.08, pull = top * 8;
        var fast = new double[n];
        for (int i = 0; i < n; i++)
        {
            int a = Math.Max(0, i - 3), b = Math.Min(n - 1, i + 3);
            double way = Far(path[a], path[i]) + Far(path[i], path[b]), turn = 0;
            if (a < i && b > i)
            {
                turn = Math.Atan2(path[b][1] - path[i][1], path[b][0] - path[i][0]) - Math.Atan2(path[i][1] - path[a][1], path[i][0] - path[a][0]);
                turn = Math.Abs(Math.Atan2(Math.Sin(turn), Math.Cos(turn)));
            }
            // From a bend of 120 pixels wide on it is at full speed.
            fast[i] = turn < 0.001 ? top : Math.Max(slow, Math.Min(top, top * Math.Sqrt(way / 2 / turn / 120)));
        }
        fast[0] = fast[n - 1] = slow;
        for (int i = 1; i < n; i++) fast[i] = Math.Min(fast[i], Math.Sqrt(fast[i - 1] * fast[i - 1] + 2 * pull * between[i]));
        for (int i = n - 2; i >= 0; i--) fast[i] = Math.Min(fast[i], Math.Sqrt(fast[i + 1] * fast[i + 1] + 2 * pull * between[i + 1]));
        double time = 0, told = 0;
        for (int i = 1; i < n; i++)
        {
            time += 2000 * between[i] / (fast[i - 1] + fast[i]);
            // A corner is always one of the points, or it would come out round.
            if (time - told < FINE && i < n - 1 && path[i][2] == 0) continue;
            steps.Add(new[] { path[i][0], path[i][1], time - told });
            told = time;
        }
        return steps;
    }

    // -- reading

    double[] Place(object value)
    {
        var point = One(value);
        Check(point);
        return point;
    }

    List<double[]> Points(object value)
    {
        var list = value as IEnumerable;
        if (list == null || value is string) throw new ArgumentException("a path is a list of points");
        var points = list.Cast<object>().Select(One).ToList();
        if (points.Count == 0 || points.Count > 2000) throw new ArgumentException("a path has 1 to 2000 points");
        points.ForEach(Check);
        return points;
    }

    static double[] One(object value)
    {
        var list = value as IEnumerable;
        var numbers = list == null || value is string ? new double[0] : list.Cast<object>().Select(number => Number(number, double.NaN)).ToArray();
        if (numbers.Length < 2 || numbers.Length > 3 || numbers.Any(number => double.IsNaN(number) || double.IsInfinity(number))) throw new ArgumentException("a point is [x,y] or [x,y,ms]");
        return numbers;
    }

    void Check(double[] point)
    {
        string at = Math.Round(point[0]) + "," + Math.Round(point[1]);
        if (!OnDisplay(point[0], point[1])) throw new ArgumentException(at + " is not on a screen");
        if (Inside(point[0], true) != point[0] || Inside(point[1], false) != point[1]) throw new ArgumentException(at + " is outside the place it has to stay in");
    }

    bool OnDisplay(double toX, double toY)
    {
        int atX = (int)Math.Round(toX), atY = (int)Math.Round(toY);
        return displays.Any(area => atX >= area.Left && atX < area.Right && atY >= area.Top && atY < area.Bottom);
    }

    static int ButtonOf(string name)
    {
        switch ((name ?? "left").ToLowerInvariant())
        {
            case "left": return LEFT;
            case "right": return RIGHT;
            case "middle": return MIDDLE;
            default: throw new ArgumentException("button is left, right or middle");
        }
    }

    public static bool IsModifier(int key) { return key == SHIFT || key == CTRL || key == ALT; }

    static readonly Dictionary<string, int> named = new Dictionary<string, int> {
        { "ctrl", CTRL }, { "control", CTRL }, { "alt", ALT }, { "shift", SHIFT }, { "space", SPACE }, { "esc", 27 }, { "escape", 27 },
        { "return", 13 }, { "enter", 13 }, { "tab", 9 }, { "backspace", 8 }, { "delete", 46 }, { "del", 46 }, { "insert", 45 }, { "home", 36 }, { "end", 35 },
        { "pageup", 33 }, { "pagedown", 34 }, { "left", 37 }, { "arrowleft", 37 }, { "up", 38 }, { "arrowup", 38 }, { "right", 39 }, { "arrowright", 39 },
        { "down", 40 }, { "arrowdown", 40 } };

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern short VkKeyScanW(char letter);

    static List<int> KeysOf(object value)
    {
        var list = value as IEnumerable;
        if (value == null) return new List<int>();
        if (list == null || value is string) throw new ArgumentException("keys are a list");
        // Ctrl, Alt and Shift go down first and come up last.
        return list.Cast<object>().Select(key => KeyOf(Convert.ToString(key))).Distinct().OrderBy(key => IsModifier(key) ? 0 : 1).ToList();
    }

    static int KeyOf(string name)
    {
        int key;
        string plain = name.Trim().ToLowerInvariant();
        if (named.TryGetValue(plain, out key)) return key;
        if (plain.Length == 1 && (char.IsDigit(plain[0]) || plain[0] >= 'a' && plain[0] <= 'z')) return char.ToUpperInvariant(plain[0]);
        if (plain.Length == 1 && VkKeyScanW(plain[0]) != -1) return VkKeyScanW(plain[0]) & 0xff;
        if (plain.Length > 1 && plain[0] == 'f' && int.TryParse(plain.Substring(1), out key) && key >= 1 && key <= 24) return 111 + key;
        // Among those is the Windows key, on purpose.
        throw new ArgumentException("the key " + name + " cannot be held");
    }
}

// -- the hands -----------------------------------------------------------------------------------

static class Hands
{
    /// On every event from here, so it can be told from the user's own. DeskDive has another one.
    public const int MARKER = 0x48414E44;
    /// Less than this is a table that shakes. The same as in DeskDive, but added up: DeskDive looks
    /// at each event by itself, and a slow hand never gets there.
    const int DEADBAND = 6;
    const double MOST = 45000, KEEP = 10000, IDLE = 3000;

    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] static extern uint MapVirtualKeyW(uint code, uint kind);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateWaitableTimerExW(IntPtr security, string name, uint flags, uint access);
    [DllImport("kernel32.dll")] static extern bool SetWaitableTimer(IntPtr timer, ref long due, int period, IntPtr done, IntPtr with, bool resume);
    [DllImport("kernel32.dll")] static extern uint WaitForMultipleObjects(uint count, IntPtr[] handles, bool all, uint ms);
    [DllImport("winmm.dll")] static extern uint timeBeginPeriod(uint ms);

    public static Desk desk = new Desk();
    public static Watchman guard = new Watchman();

    static readonly Stopwatch clock = Stopwatch.StartNew();
    public static double Now { get { return clock.Elapsed.TotalMilliseconds; } }

    // -- why it stops

    /// Null, or why it has to stop. The hook writes it, so it never waits for a lock: SendInput waits
    /// for the hook, and whoever sends has the lock.
    static string why;
    static readonly ManualResetEvent halt = new ManualResetEvent(false);
    static volatile bool armed, busy, leaving;
    static int lastX, lastY, movedX, movedY;
    static double movedAt = -1000;
    /// Events sent since the hook last saw one of them.
    static int unseen;
    /// Counts every stop. What was asked for before one is not done after it.
    static int stops;

    public static string Why { get { return Volatile.Read(ref why); } }

    static void Halt(string reason)
    {
        if (Interlocked.CompareExchange(ref why, reason, null) == null) halt.Set();
    }

    /// Every event of the mouse, from the hook. Never blocks.
    public static void SawMouse(int message, int x, int y, bool injected, long extra)
    {
        const int MOVE = 0x200, LEFT_UP = 0x202, RIGHT_UP = 0x205, MIDDLE_UP = 0x208, SIDE_UP = 0x20C;
        // Also after its own events: the next real one is counted from there.
        int dx = x - lastX, dy = y - lastY;
        lastX = x;
        lastY = y;
        if ((int)extra == MARKER) { Volatile.Write(ref unseen, 0); return; }
        // Another program is only in the way while this one is at work. DeskDive and names.exe do things
        // in between, and that is as it should be.
        if (!armed || injected && !busy) return;
        if (message == MOVE)
        {
            double now = Now;
            if (now - movedAt > 250) movedX = movedY = 0;
            movedX += dx;
            movedY += dy;
            movedAt = now;
            if (leaving || movedX * movedX + movedY * movedY <= DEADBAND * DEADBAND) return;
        }
        else if (message == LEFT_UP || message == RIGHT_UP || message == MIDDLE_UP || message == SIDE_UP) return;
        Halt(injected ? "program" : "hand");
    }

    public static void SawKey(bool down, bool injected, long extra)
    {
        if ((int)extra == MARKER) { Volatile.Write(ref unseen, 0); return; }
        if (armed && down && !(injected && !busy)) Halt(injected ? "program" : "hand");
    }

    // -- pressing and letting go

    static readonly object gate = new object();
    static readonly List<int> held = new List<int>();
    public static int Held { get { lock (gate) return held.Count; } }

    static INPUT Mouse(int x, int y, int data, uint flags)
    {
        return new INPUT { Type = 0, Mouse = new MOUSEINPUT { X = x, Y = y, Data = unchecked((uint)data), Flags = flags, Extra = new IntPtr(MARKER) } };
    }

    /// Aims at the middle of the pixel: Windows wants 0 to 65535 over all displays together.
    public static int Absolute(int pixel, int origin, int extent) { return (int)((2L * (pixel - origin) + 1) * 32768 / extent); }

    static INPUT MoveTo(int x, int y, bool drawing)
    {
        const uint MOVE = 1, ALL_OF_THEM = 0x2000, ALL_DISPLAYS = 0x4000, ABSOLUTE = 0x8000;
        var whole = desk.Whole();
        // While a button is down no point may be lost, also when the program is behind.
        return Mouse(Absolute(x, whole.Left, whole.Right - whole.Left), Absolute(y, whole.Top, whole.Bottom - whole.Top), 0, MOVE | ALL_DISPLAYS | ABSOLUTE | (drawing ? ALL_OF_THEM : 0));
    }

    public static INPUT Press(int key, bool down)
    {
        bool swapped = (key == Plan.LEFT || key == Plan.RIGHT) && desk.Swapped();
        if (key == (swapped ? Plan.RIGHT : Plan.LEFT)) return Mouse(0, 0, 0, down ? 2u : 4u);
        if (key == (swapped ? Plan.LEFT : Plan.RIGHT)) return Mouse(0, 0, 0, down ? 8u : 0x10u);
        if (key == Plan.MIDDLE) return Mouse(0, 0, 0, down ? 0x20u : 0x40u);
        // Without this Windows takes the arrows for the ones on the number pad.
        bool extended = key >= 33 && key <= 40 || key == 45 || key == 46;
        return new INPUT { Type = 1, Keys = new KEYBDINPUT { Key = (ushort)key, Scan = (ushort)MapVirtualKeyW((uint)key, 0), Flags = (extended ? 1u : 0) | (down ? 0 : 2u), Extra = new IntPtr(MARKER) } };
    }

    /// Lets go of everything, the last one first. What Windows does not take stays on the list.
    public static bool LetGo()
    {
        lock (gate)
        {
            for (int i = held.Count - 1; i >= 0; i--)
            {
                // Alt that comes up alone opens the menu of a program. A key that does not exist prevents it.
                if (held[i] == Plan.ALT) { desk.Send(Press(0xE8, true)); desk.Send(Press(0xE8, false)); }
                if (!desk.Send(Press(held[i], false))) continue;
                guard.Tell("-" + held[i]);
                held.RemoveAt(i);
            }
            return held.Count == 0;
        }
    }

    /// Stops from any thread. After this nothing is pressed or moved any more.
    public static void Stop(string reason)
    {
        Interlocked.Increment(ref stops);
        Halt(reason);
        LetGo();
    }

    // -- at work

    static readonly IntPtr timer = MakeTimer();
    static IntPtr MakeTimer()
    {
        // Precise to half a millisecond, since Windows 10 1803. The old one makes steps of 15.
        IntPtr made = CreateWaitableTimerExW(IntPtr.Zero, null, 2, 0x1F0003);
        if (made != IntPtr.Zero) return made;
        timeBeginPeriod(1);
        return CreateWaitableTimerExW(IntPtr.Zero, null, 0, 0x1F0003);
    }

    /// Waits until then. False when it has to stop, and then at once.
    static bool Until(double due)
    {
        var both = new[] { halt.SafeWaitHandle.DangerousGetHandle(), timer };
        for (;;)
        {
            if (Why != null) return false;
            double left = due - Now;
            if (left < 0.2) return true;
            // The guard lets go by itself when it hears nothing for two seconds.
            long ticks = -(long)(Math.Min(left, 500) * 10000);
            SetWaitableTimer(timer, ref ticks, 0, IntPtr.Zero, IntPtr.Zero, false);
            WaitForMultipleObjects(2, both, false, 1000);
            if (left > 500) lock (gate) StillHere();
        }
    }

    static double told;
    /// Tells the guard that this one is still at work.
    static void StillHere()
    {
        if (held.Count == 0 || Now - told < 400) return;
        if (!guard.Tell(".")) Halt("blind");
        told = Now;
    }

    /// One event. False when it was not done, with the reason in `why`.
    static bool Perform(Beat beat, IntPtr over, ref string about)
    {
        bool button = beat.Key == Plan.LEFT || beat.Key == Plan.RIGHT || beat.Key == Plan.MIDDLE;
        if (beat.What == Do.Down && button && (about = desk.Wrong(beat.X, beat.Y, over)) != null) { Halt("window"); return false; }
        lock (gate)
        {
            if (Why != null) return false;
            bool sent;
            switch (beat.What)
            {
                case Do.Move: sent = desk.Send(MoveTo(beat.X, beat.Y, held.Count > 0)); break;
                case Do.Wheel: sent = desk.Send(Mouse(0, 0, beat.Key, 0x800)); break;
                case Do.Sideways: sent = desk.Send(Mouse(0, 0, beat.Key, 0x1000)); break;
                case Do.Repeat: sent = desk.Send(Press(beat.Key, true)); break;
                case Do.Down:
                    if (held.Contains(beat.Key)) return true;
                    // First the guard, and then the press. The other way round there is a moment in which
                    // nobody would let go of it.
                    if (!guard.Tell("+" + beat.Key)) { about = "the guard does not run"; Halt("blind"); return false; }
                    held.Add(beat.Key);
                    sent = desk.Send(Press(beat.Key, true));
                    if (!sent) { held.Remove(beat.Key); guard.Tell("-" + beat.Key); }
                    break;
                case Do.Up:
                    if (!held.Contains(beat.Key)) return true;
                    if (beat.Key == Plan.ALT) { desk.Send(Press(0xE8, true)); desk.Send(Press(0xE8, false)); }
                    sent = desk.Send(Press(beat.Key, false));
                    if (sent) { held.Remove(beat.Key); guard.Tell("-" + beat.Key); }
                    break;
                default: return true;
            }
            if (!sent) { about = "Windows did not take it: the screen is locked or shows a secure prompt"; Halt("refused"); return false; }
            StillHere();
        }
        // Its own events pass the hook as well. When none of them do, Windows has thrown the hook out,
        // and nobody would see the user's hand.
        if (Interlocked.Increment(ref unseen) > 25) { about = "the real mouse cannot be watched"; Halt("blind"); return false; }
        return true;
    }

    static void Arm(int asked, bool handLeaves)
    {
        halt.Reset();
        Volatile.Write(ref why, null);
        leaving = handLeaves;
        var at = desk.Where();
        lastX = at.X;
        lastY = at.Y;
        movedX = movedY = 0;
        Volatile.Write(ref unseen, 0);
        armed = true;
        if (!desk.Watch(true)) Halt("blind");
        if (Volatile.Read(ref stops) != asked) Halt("told");
    }

    static void Disarm()
    {
        armed = leaving = false;
        desk.Watch(false);
    }

    static readonly int[] anyOf = { 1, 2, 4, 5, 6, 16, 17, 18, 32, 91, 92 };

    /// Does a list of acts and says how it went.
    public static Reply Run(Dictionary<string, object> request, int asked, Action<double> begun)
    {
        double start = Now;
        string about = null;
        int act = 0;
        Func<string, object> given = key => { object value; return request.TryGetValue(key, out value) ? value : null; };
        Func<Reply> stopped = delegate
        {
            string reason = Why;
            LetGo();
            Disarm();
            halt.Reset();
            var reply = new Reply { { "stopped", reason }, { "act", act }, { "ms", Math.Round(Now - start) }, { "held", Held } };
            if (about != null) reply["about"] = about;
            return reply;
        };
        double quiet = given("quiet") == null ? 0 : Math.Min(2000, Convert.ToDouble(given("quiet")));
        if (!armed) Arm(asked, quiet > 0);
        if (Why != null) return stopped();
        busy = true;
        try
        {
            if (quiet > 0)
            {
                // The hand that clicked Confirm goes away first. A click or a key still stops it.
                leaving = true;
                double from = Now;
                while (Now - Math.Max(from, movedAt) < quiet)
                {
                    if (Now - from > 4000) { about = "the mouse kept moving"; Halt("hand"); }
                    if (!Until(Now + 20)) return stopped();
                }
                movedX = movedY = 0;
            }
            leaving = false;
            // Somebody who lets go of Enter needs a moment. A key that stays down changes every click.
            double patience = Now + 700;
            int down;
            while ((down = anyOf.FirstOrDefault(key => desk.IsDown(key) && !IsHeld(key))) != 0)
            {
                if (Now > patience) { about = "a key or a button is held down (" + down + ")"; Halt("hand"); }
                if (!Until(Now + 20)) return stopped();
            }
            Plan plan;
            IntPtr over;
            try
            {
                var acts = given("do") as IEnumerable;
                if (acts == null || acts is string) throw new ArgumentException("do is a list of acts");
                RECT? within = null;
                var box = given("within") as IEnumerable;
                if (box != null)
                {
                    var side = box.Cast<object>().Select(number => (int)Math.Round(Convert.ToDouble(number))).ToArray();
                    if (side.Length != 4 || side[2] <= side[0] || side[3] <= side[1]) throw new ArgumentException("within is [left,top,right,bottom]");
                    within = new RECT { Left = side[0], Top = side[1], Right = side[2], Bottom = side[3] };
                }
                over = given("over") == null ? IntPtr.Zero : new IntPtr(long.Parse(Convert.ToString(given("over"))));
                plan = new Plan(acts, desk.Where(), desk.Displays(), within, desk.DoubleClick());
                if (plan.Time > MOST) throw new ArgumentException("this takes " + Math.Round(plan.Time / 1000) + " seconds, and " + MOST / 1000 + " is the most. Do it in parts");
            }
            catch (Exception error)
            {
                if (!(error is ArgumentException || error is FormatException || error is InvalidCastException || error is OverflowException || error is InvalidOperationException)) throw;
                LetGo();
                return new Reply { { "error", error.Message } };
            }
            begun(plan.Time);
            double due = Now;
            foreach (var beat in plan.Beats)
            {
                act = beat.Act;
                // When Windows was busy, it goes on from there, and catches up slowly. To throw points
                // away would change the shape, and all at once a program would miss them.
                due = Math.Max(due + beat.Wait, Now + beat.Wait / 2);
                if (!Until(due) || !Perform(beat, over, ref about)) return stopped();
            }
            if (!true.Equals(given("keep"))) LetGo();
            if (Why != null) return stopped();
            return new Reply { { "ok", true }, { "ms", Math.Round(Now - start) }, { "held", Held } };
        }
        finally { busy = false; leaving = false; }
    }

    static bool IsHeld(int key) { lock (gate) return held.Contains(key); }

    // -- questions and answers

    static readonly Queue<Dictionary<string, object>> waiting = new Queue<Dictionary<string, object>>();
    static readonly AutoResetEvent work = new AutoResetEvent(false);
    static TextWriter output;
    static readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };

    static void Say(object id, Reply reply)
    {
        reply["id"] = id;
        // When nobody listens any more, the end of stdin says so too.
        string line = new JavaScriptSerializer().Serialize(reply);
        try { lock (output) output.WriteLine(line); } catch (IOException) { }
    }

    static void Work()
    {
        var signals = new WaitHandle[] { halt, work };
        double idleFrom = Now;
        for (;;)
        {
            bool holds = Held > 0;
            double left = holds ? 200 : armed ? Math.Max(0, IDLE - (Now - idleFrom)) : -1;
            int which = WaitHandle.WaitAny(signals, left < 0 ? Timeout.Infinite : (int)left + 1);
            if (which == 0)
            {
                // Touched between two runs, with a button still down perhaps. The next run hears why.
                LetGo();
                halt.Reset();
                continue;
            }
            Dictionary<string, object> request = null;
            lock (waiting) if (waiting.Count > 0) request = waiting.Dequeue();
            if (request == null)
            {
                if (holds)
                {
                    lock (gate) StillHere();
                    if (Why != null || Now - idleFrom > KEEP) LetGo();
                }
                else if (armed && Now - idleFrom >= IDLE) Disarm();
                continue;
            }
            lock (waiting) if (waiting.Count > 0) work.Set();
            object id = request["id"], until;
            int asked = (int)request["asked"];
            Reply reply;
            // Nobody waits for this answer any more, so it must not be done after all.
            bool late = request.TryGetValue("until", out until) && until != null && (DateTime.UtcNow - new DateTime(1970, 1, 1)).TotalMilliseconds > Convert.ToDouble(until);
            try
            {
                if (late) reply = new Reply { { "error", "too late" } };
                else if ("arm".Equals(request["cmd"])) { Arm(asked, request.ContainsKey("quiet")); reply = Why == null ? new Reply { { "ok", true } } : new Reply { { "stopped", Why } }; }
                else if ("rest".Equals(request["cmd"])) { LetGo(); Disarm(); reply = new Reply { { "ok", true } }; }
                else if ("run".Equals(request["cmd"])) reply = Run(request, asked, ms => Say(id, new Reply { { "event", "begun" }, { "ms", Math.Round(ms) } }));
                else reply = new Reply { { "error", "unknown command" } };
            }
            catch (Exception error)
            {
                LetGo();
                reply = new Reply { { "error", error.Message } };
            }
            idleFrom = Now;
            Say(id, reply);
        }
    }

    /// Reads and never does anything slow, so a stop is always heard.
    public static void Serve(TextReader input, TextWriter to)
    {
        output = to;
        guard.Start();
        new Thread(Work) { IsBackground = true, Priority = ThreadPriority.AboveNormal }.Start();
        string line;
        while ((line = input.ReadLine()) != null)
        {
            Dictionary<string, object> request;
            try { request = json.Deserialize<Dictionary<string, object>>(line); }
            catch (ArgumentException) { continue; }
            catch (InvalidOperationException) { continue; }
            if (request == null || !request.ContainsKey("id") || !request.ContainsKey("cmd")) continue;
            if ("stop".Equals(request["cmd"]))
            {
                double from = Now;
                List<Dictionary<string, object>> dropped;
                lock (waiting) { dropped = waiting.ToList(); waiting.Clear(); }
                Stop("told");
                foreach (var one in dropped) Say(one["id"], new Reply { { "stopped", "told" }, { "act", 0 } });
                Say(request["id"], new Reply { { "ok", Held == 0 }, { "ms", Math.Round(Now - from, 2) } });
                continue;
            }
            request["asked"] = Volatile.Read(ref stops);
            lock (waiting) waiting.Enqueue(request);
            work.Set();
        }
        Stop("closed");
        // While Windows is locked it takes nothing. The guard goes on trying after this.
        for (int tries = 0; tries < 20 && !LetGo(); tries++) Thread.Sleep(100);
    }

    static int Main(string[] arguments)
    {
        // Positions in real pixels on every display, as DeskDive uses them.
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) { }
        System.Runtime.GCSettings.LatencyMode = System.Runtime.GCLatencyMode.SustainedLowLatency;
        var utf8 = new UTF8Encoding(false);
        var input = new StreamReader(Console.OpenStandardInput(), utf8);
        if (arguments.Contains("--guard")) return Watchman.Stand(input, desk);
        Serve(input, new StreamWriter(Console.OpenStandardOutput(), utf8) { AutoFlush = true, NewLine = "\n" });
        return 0;
    }
}

// -- the guard -----------------------------------------------------------------------------------

/// A second process that only knows what is down. A process that is killed cannot clean up after
/// itself, and Windows leaves a button that was pressed like this down for ever.
class Watchman
{
    Process process;
    readonly List<string> down = new List<string>();
    protected virtual string Arguments { get { return "--guard"; } }

    public virtual void Start()
    {
        process = Process.Start(new ProcessStartInfo(Process.GetCurrentProcess().MainModule.FileName, Arguments) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true });
        process.StandardInput.AutoFlush = true;
        foreach (string key in down) process.StandardInput.Write("+" + key + "\n");
    }

    /// "+1" before a press, "-1" after letting go, "." for still here. False when there is no guard.
    public virtual bool Tell(string word)
    {
        if (word.Length > 1) down.Remove(word.Substring(1));
        if (word[0] == '+') down.Add(word.Substring(1));
        for (int tries = 0; tries < 2; tries++)
        {
            try
            {
                if (process == null || process.HasExited) Start();
                process.StandardInput.Write(word + "\n");
                return true;
            }
            catch (IOException) { process = null; }
            catch (System.ComponentModel.Win32Exception) { process = null; }
        }
        return false;
    }

    /// The life of the guard: until the pipe closes.
    public static int Stand(TextReader input, Desk desk)
    {
        var held = new List<int>();
        var news = new AutoResetEvent(false);
        var clock = Stopwatch.StartNew();
        double heard = 0;
        bool gone = false;
        Hands.desk = desk;
        var reader = new Thread(delegate()
        {
            string word;
            while ((word = input.ReadLine()) != null)
                lock (held)
                {
                    heard = clock.Elapsed.TotalMilliseconds;
                    int key;
                    if (word.Length > 1 && int.TryParse(word.Substring(1), out key))
                    {
                        held.Remove(key);
                        if (word[0] == '+') held.Add(key);
                    }
                    news.Set();
                }
            lock (held) gone = true;
            news.Set();
        }) { IsBackground = true, Priority = ThreadPriority.AboveNormal };
        reader.Start();
        double end = double.MaxValue;
        for (;;)
        {
            int count;
            lock (held) count = held.Count;
            news.WaitOne(count > 0 ? 100 : Timeout.Infinite);
            lock (held)
            {
                double now = clock.Elapsed.TotalMilliseconds;
                // Also when the other one is there and hangs.
                if (gone || held.Count > 0 && now - heard > 2000)
                    for (int i = held.Count - 1; i >= 0; i--) if (desk.Send(Hands.Press(held[i], false))) held.RemoveAt(i);
                if (!gone) continue;
                if (end == double.MaxValue) end = now + 60000;
                if (held.Count == 0 || now > end) return 0;
            }
        }
    }
}
