// Modified by the Claude Dive project (2026): Return can confirm a review. Signs such as ? and >
// press Shift as well, and swapped mouse buttons are taken into account.
use std::cell::{Cell, OnceCell};
use std::sync::mpsc;

use tokio::sync::broadcast;
use windows_sys::Win32::{
    Foundation::{LRESULT, WAIT_FAILED, WPARAM},
    System::LibraryLoader::GetModuleHandleW,
    UI::Input::KeyboardAndMouse::*,
};

use super::*;

const MARKER: usize = 0x4444_5645;

pub(crate) fn is_own_input() -> bool {
    // Claude Dive: hands.exe draws and drags for the host, with a mark of its own. Neither of the
    // two may press a button of the bar: those are for the user only.
    const HANDS: usize = 0x4841_4E44;
    matches!(unsafe { GetMessageExtraInfo() } as usize, MARKER | HANDS)
}

fn send(inputs: &[INPUT]) -> Result<(), DesktopError> {
    let sent = unsafe {
        SendInput(
            inputs.len() as u32,
            inputs.as_ptr(),
            size_of::<INPUT>() as i32,
        )
    } as usize;
    if sent != inputs.len() {
        let error = io::Error::last_os_error();
        // The only batches are Unicode down/up pairs. Release a partial pair
        // here, since the outer driver cannot track individual UTF-16 units.
        if sent % 2 == 1 {
            unsafe { SendInput(1, &inputs[sent], size_of::<INPUT>() as i32) };
        }
        let operation = format!("SendInput ({sent}/{})", inputs.len());
        return Err(DesktopError::Backend(if error.raw_os_error() == Some(0) {
            operation
        } else {
            format!("{operation}: {error}")
        }));
    }
    Ok(())
}

fn mouse(dx: i32, dy: i32, data: u32, flags: MOUSE_EVENT_FLAGS) -> Result<(), DesktopError> {
    send(&[INPUT {
        r#type: INPUT_MOUSE,
        Anonymous: INPUT_0 {
            mi: MOUSEINPUT {
                dx,
                dy,
                mouseData: data,
                dwFlags: flags,
                time: 0,
                dwExtraInfo: MARKER,
            },
        },
    }])
}

fn absolute(pixel: i32, origin: i32, extent: u32) -> Result<i32, DesktopError> {
    let offset = i64::from(pixel) - i64::from(origin);
    if !(0..i64::from(extent)).contains(&offset) {
        return Err(DesktopError::InvalidInput(format!(
            "Screen coordinate {pixel}"
        )));
    }
    // SendInput quantizes an unsigned 16-bit axis into pixel bins. Aim
    // at the center of the target pixel, including on negative-origin screens.
    Ok(((2 * offset + 1) * 32768 / i64::from(extent)) as i32)
}

pub(super) fn move_to(x: i32, y: i32) -> Result<(), DesktopError> {
    // Held until the event is sent: with displays of different scale Windows counts otherwise.
    let _pixels = gdi::PhysicalPixels::enter().map_err(backend)?;
    let bounds = gdi::workspace().map_err(backend)?;
    mouse(
        absolute(x, bounds.x, bounds.width)?,
        absolute(y, bounds.y, bounds.height)?,
        0,
        MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK | MOUSEEVENTF_MOVE,
    )
}

pub(super) fn button(button: MouseButton, pressed: bool) -> Result<(), DesktopError> {
    // SendInput presses the button of the hardware. For someone who swapped them, that is the other.
    let swapped = unsafe {
        windows_sys::Win32::UI::WindowsAndMessaging::GetSystemMetrics(
            windows_sys::Win32::UI::WindowsAndMessaging::SM_SWAPBUTTON,
        )
    } != 0;
    let button = match button {
        MouseButton::Left if swapped => MouseButton::Right,
        MouseButton::Right if swapped => MouseButton::Left,
        other => other,
    };
    let flags = match (button, pressed) {
        (MouseButton::Left, true) => MOUSEEVENTF_LEFTDOWN,
        (MouseButton::Left, false) => MOUSEEVENTF_LEFTUP,
        (MouseButton::Right, true) => MOUSEEVENTF_RIGHTDOWN,
        (MouseButton::Right, false) => MOUSEEVENTF_RIGHTUP,
        (MouseButton::Middle, true) => MOUSEEVENTF_MIDDLEDOWN,
        (MouseButton::Middle, false) => MOUSEEVENTF_MIDDLEUP,
    };
    mouse(0, 0, 0, flags)
}

pub(super) fn wheel(delta: i32) -> Result<(), DesktopError> {
    mouse(0, 0, (delta * WHEEL_DELTA as i32) as u32, MOUSEEVENTF_WHEEL)
}

fn keyboard(vk: u16, scan: u16, flags: KEYBD_EVENT_FLAGS) -> INPUT {
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: vk,
                wScan: scan,
                dwFlags: flags,
                time: 0,
                dwExtraInfo: MARKER,
            },
        },
    }
}

fn virtual_key(key: &str) -> Option<u16> {
    Some(match key.to_ascii_lowercase().as_str() {
        "ctrl" | "control" => VK_CONTROL,
        "alt" => VK_MENU,
        "shift" => VK_SHIFT,
        "super" | "meta" | "win" | "windows" => VK_LWIN,
        "esc" | "escape" => VK_ESCAPE,
        "return" | "enter" => VK_RETURN,
        "tab" => VK_TAB,
        "backspace" => VK_BACK,
        "space" => VK_SPACE,
        "home" => VK_HOME,
        "end" => VK_END,
        "insert" => VK_INSERT,
        "delete" | "del" => VK_DELETE,
        "left" | "arrowleft" => VK_LEFT,
        "right" | "arrowright" => VK_RIGHT,
        "up" | "arrowup" => VK_UP,
        "down" | "arrowdown" => VK_DOWN,
        "pageup" => VK_PRIOR,
        "pagedown" => VK_NEXT,
        "capslock" => VK_CAPITAL,
        name if name.len() == 1 => {
            let byte = name.as_bytes()[0];
            if byte.is_ascii_alphanumeric() {
                u16::from(byte.to_ascii_uppercase())
            } else {
                let code = unsafe { VkKeyScanW(u16::from(byte)) };
                if code == -1 {
                    return None;
                }
                code as u16 & 0xff
            }
        }
        name => {
            let number = name.strip_prefix('f')?.parse::<u16>().ok()?;
            if !(1..=24).contains(&number) {
                return None;
            }
            VK_F1 + number - 1
        }
    })
}

/// Whether `SendInput` needs `KEYEVENTF_EXTENDEDKEY` for this key.
///
/// `MapVirtualKeyW(MAPVK_VK_TO_VSC_EX)` drops the `0xE0` prefix for the
/// arrow/navigation keys, which share scan codes with the numeric keypad.
/// Without the flag Windows reports the keypad scan code, so browsers see
/// e.g. `code="Numpad2"` for ArrowDown. Match those virtual keys explicitly
/// and keep the prefix check for keys that do carry it (e.g. `VK_LWIN`).
fn is_extended_key(vk: u16, scan_code: u32) -> bool {
    matches!(
        vk,
        VK_LEFT
            | VK_RIGHT
            | VK_UP
            | VK_DOWN
            | VK_HOME
            | VK_END
            | VK_PRIOR
            | VK_NEXT
            | VK_INSERT
            | VK_DELETE
    ) || scan_code >> 8 == 0xe0
}

/// The keys a sign needs with it on this keyboard, from the answer of `VkKeyScanW`. AltGr is Ctrl+Alt.
fn needed_with(code: i16) -> Vec<u16> {
    let with = (code as u16) >> 8;
    if code == -1 || with & !7 != 0 {
        return Vec::new();
    }
    [(2, VK_CONTROL), (4, VK_MENU), (1, VK_SHIFT)]
        .into_iter()
        .filter(|(bit, _)| with & bit != 0)
        .map(|(_, vk)| vk)
        .collect()
}

/// The keys that were pressed along with a sign, to let go of exactly those.
static ALONG: std::sync::Mutex<Vec<(String, Vec<u16>)>> = std::sync::Mutex::new(Vec::new());

pub(super) fn key(key: &str, pressed: bool) -> Result<(), DesktopError> {
    let sign = key.len() == 1 && !key.as_bytes()[0].is_ascii_alphanumeric();
    if !sign {
        return stroke(key, None, pressed);
    }
    if pressed {
        let code = unsafe { VkKeyScanW(u16::from(key.as_bytes()[0])) };
        let along: Vec<u16> = needed_with(code)
            .into_iter()
            .filter(|vk| unsafe { GetAsyncKeyState((*vk).into()) } >= 0)
            .collect();
        ALONG.lock().unwrap().push((key.to_owned(), along.clone()));
        for vk in along {
            stroke(key, Some(vk), true)?;
        }
        return stroke(key, None, true);
    }
    let along = {
        let mut all = ALONG.lock().unwrap();
        let at = all.iter().rposition(|(name, _)| name == key);
        at.map(|at| all.remove(at).1).unwrap_or_default()
    };
    // All of them come up, also when one of the others is refused.
    let mut result = stroke(key, None, false);
    for vk in along.into_iter().rev() {
        result = result.and(stroke(key, Some(vk), false));
    }
    result
}

fn stroke(key: &str, other: Option<u16>, pressed: bool) -> Result<(), DesktopError> {
    let vk = other
        .or_else(|| virtual_key(key))
        .ok_or_else(|| DesktopError::InvalidInput(key.to_owned()))?;
    let code = unsafe { MapVirtualKeyW(vk.into(), MAPVK_VK_TO_VSC_EX) };
    let mut flags = if pressed { 0 } else { KEYEVENTF_KEYUP };
    if is_extended_key(vk, code) {
        flags |= KEYEVENTF_EXTENDEDKEY;
    }
    send(&[keyboard(vk, code as u16 & 0xff, flags)])
}

pub(super) fn type_char(ch: char) -> Result<(), DesktopError> {
    send(unicode_pairs(ch, &mut [INPUT::default(); 4]))
}

fn unicode_pairs(ch: char, inputs: &mut [INPUT; 4]) -> &[INPUT] {
    let mut written = 0;
    for &unit in ch.encode_utf16(&mut [0; 2]).iter() {
        inputs[written] = keyboard(0, unit, KEYEVENTF_UNICODE);
        inputs[written + 1] = keyboard(0, unit, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP);
        written += 2;
    }
    &inputs[..written]
}

struct Watch {
    tx: broadcast::Sender<Result<InputEvent, String>>,
    cursor: Cell<POINT>,
    escape_down: Cell<bool>,
    /// A Return that answered a review, kept from the app behind until it is let go.
    return_held: Cell<bool>,
}

// Both low-level hooks execute on the thread which installed them. Keep
// callbacks short and never wait for the controller to consume an event.
thread_local! {
    static WATCH: OnceCell<Watch> = const { OnceCell::new() };
}

fn source(flags: u32, injected: u32, marker: usize) -> InputSource {
    if flags & injected != 0 || marker == MARKER {
        InputSource::Synthetic
    } else {
        InputSource::Physical
    }
}

impl Watch {
    fn emit(&self, source: InputSource, kind: InputKind) {
        let _ = self.tx.send(Ok(InputEvent {
            source,
            at: Instant::now(),
            kind,
        }));
    }

    fn on_mouse(&self, message: u32, event: &MSLLHOOKSTRUCT) {
        // Track both sources so the next hardware delta never includes a
        // preceding SendInput jump.
        let previous = self.cursor.replace(event.pt);
        let kind = match message {
            WM_MOUSEMOVE => InputKind::Motion {
                dx: f64::from(event.pt.x) - f64::from(previous.x),
                dy: f64::from(event.pt.y) - f64::from(previous.y),
            },
            WM_MOUSEWHEEL | WM_MOUSEHWHEEL => {
                let raw = i32::from((event.mouseData >> 16) as i16);
                let steps = raw / WHEEL_DELTA as i32;
                InputKind::Scroll {
                    delta: if steps == 0 { raw.signum() } else { steps },
                }
            }
            _ => {
                let button = match message {
                    WM_LBUTTONDOWN | WM_LBUTTONUP => MouseButton::Left,
                    WM_RBUTTONDOWN | WM_RBUTTONUP => MouseButton::Right,
                    WM_MBUTTONDOWN | WM_MBUTTONUP => MouseButton::Middle,
                    _ => return,
                };
                let on_overlay =
                    unsafe { !GetPropW(WindowFromPoint(event.pt), PILL_PROPERTY).is_null() };
                InputKind::Button {
                    button,
                    pressed: matches!(message, WM_LBUTTONDOWN | WM_RBUTTONDOWN | WM_MBUTTONDOWN),
                    on_overlay,
                }
            }
        };
        self.emit(source(event.flags, LLMHF_INJECTED, event.dwExtraInfo), kind);
    }

    /// True when the key press answered a review and must not reach the app behind it.
    fn on_key(&self, event: &KBDLLHOOKSTRUCT, plain: bool, reviewing: bool) -> bool {
        let src = source(event.flags, LLKHF_INJECTED, event.dwExtraInfo);
        let pressed = event.flags & LLKHF_UP == 0;
        if event.vkCode == u32::from(VK_RETURN) && src == InputSource::Physical {
            if self.return_held.get() {
                // Repeats of the same press, and its release, belong to the answer too.
                self.return_held.set(pressed);
                return true;
            }
            if pressed && plain && reviewing {
                let sent = self.tx.send(Ok(InputEvent {
                    source: src,
                    at: Instant::now(),
                    kind: InputKind::Key {
                        key: crate::desktop::REVIEW_CONFIRM_KEY.into(),
                        pressed,
                    },
                }));
                self.return_held.set(sent.is_ok());
                return sent.is_ok();
            }
        }
        // Claude Dive: Ctrl, Alt or Shift alone does nothing yet, and Ctrl+Alt with one of these
        // letters is its own hotkey for the microphone. Neither is the user taking over.
        if src == InputSource::Physical && crate::control::host_speaks_for_user() {
            let key = event.vkCode as u16;
            let alone = matches!(
                key,
                VK_CONTROL
                    | VK_LCONTROL
                    | VK_RCONTROL
                    | VK_MENU
                    | VK_LMENU
                    | VK_RMENU
                    | VK_SHIFT
                    | VK_LSHIFT
                    | VK_RSHIFT
            );
            let down = |key: u16| unsafe { GetAsyncKeyState(key.into()) } < 0;
            let hotkey =
                matches!(key as u8, b'M' | b'K' | b'J' | b'U') && down(VK_CONTROL) && down(VK_MENU);
            if alone || hotkey {
                return false;
            }
        }
        let escape = event.vkCode == u32::from(VK_ESCAPE);
        // Auto-repeat from one held Escape must not count as a second tap.
        if escape && src == InputSource::Physical && self.escape_down.replace(pressed) && pressed {
            return false;
        }
        // Only Escape carries meaning for takeover. Don't collect typed text.
        let key = if escape { "Escape" } else { "Key" };
        self.emit(
            src,
            InputKind::Key {
                key: key.into(),
                pressed,
            },
        );
        false
    }
}

/// No Ctrl, Alt, Shift or Windows key is down.
fn unmodified() -> bool {
    [VK_CONTROL, VK_MENU, VK_SHIFT, VK_LWIN, VK_RWIN]
        .iter()
        .all(|key| unsafe { GetAsyncKeyState((*key).into()) } >= 0)
}

unsafe extern "system" fn mouse_hook(code: i32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    if code == HC_ACTION as i32 {
        WATCH.with(|watch| {
            if let Some(watch) = watch.get() {
                watch.on_mouse(wp as u32, unsafe { &*(lp as *const MSLLHOOKSTRUCT) });
            }
        });
    }
    unsafe { CallNextHookEx(null_mut(), code, wp, lp) }
}

unsafe extern "system" fn key_hook(code: i32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    if code == HC_ACTION as i32 {
        let answered = WATCH.with(|watch| {
            watch.get().is_some_and(|watch| {
                watch.on_key(
                    unsafe { &*(lp as *const KBDLLHOOKSTRUCT) },
                    unmodified(),
                    crate::desktop::review_open(),
                )
            })
        });
        if answered {
            return 1;
        }
    }
    unsafe { CallNextHookEx(null_mut(), code, wp, lp) }
}

pub(super) struct Hooks([HHOOK; 2]);

impl Hooks {
    pub(super) fn install() -> io::Result<Self> {
        let mut hooks = Self([null_mut(); 2]);
        let module = unsafe { GetModuleHandleW(null()) };
        let callbacks: [(WINDOWS_HOOK_ID, HOOKPROC); 2] = [
            (WH_MOUSE_LL, Some(mouse_hook)),
            (WH_KEYBOARD_LL, Some(key_hook)),
        ];
        for (handle, (id, callback)) in hooks.0.iter_mut().zip(callbacks) {
            *handle = unsafe { SetWindowsHookExW(id, callback, module, 0) };
            if handle.is_null() {
                return Err(io::Error::last_os_error());
            }
        }
        Ok(hooks)
    }
}

impl Drop for Hooks {
    fn drop(&mut self) {
        for handle in self.0 {
            if !handle.is_null() {
                unsafe { UnhookWindowsHookEx(handle) };
            }
        }
    }
}

fn watch(
    tx: &broadcast::Sender<Result<InputEvent, String>>,
    ready: mpsc::SyncSender<()>,
) -> io::Result<()> {
    let _pixels = PhysicalPixels::enter()?;
    let mut cursor = POINT::default();
    if unsafe { GetPhysicalCursorPos(&mut cursor) } == 0 {
        return Err(io::Error::last_os_error());
    }
    WATCH.with(|state| {
        let _ = state.set(Watch {
            tx: tx.clone(),
            cursor: Cell::new(cursor),
            escape_down: Cell::new(false),
            return_held: Cell::new(false),
        });
    });
    let _hooks = Hooks::install()?;
    let _ = ready.send(());
    let mut msg = MSG::default();
    while tx.receiver_count() != 0 {
        // Low-level events wake the thread immediately. The timeout only
        // bounds teardown after the stream has been dropped.
        unsafe {
            if MsgWaitForMultipleObjectsEx(0, null(), 50, QS_ALLINPUT, MWMO_INPUTAVAILABLE)
                == WAIT_FAILED
            {
                return Err(io::Error::last_os_error());
            }
            while PeekMessageW(&mut msg, null_mut(), 0, 0, PM_REMOVE) != 0 {
                if msg.message == WM_QUIT {
                    return Ok(());
                }
                DispatchMessageW(&msg);
            }
        }
    }
    Ok(())
}

pub(super) fn events() -> BoxStream<'static, Result<InputEvent, DesktopError>> {
    let (tx, rx) = broadcast::channel(512);
    let (ready, installed) = mpsc::sync_channel(1);
    let thread = std::thread::Builder::new()
        .name("deskdive-input".into())
        .spawn(move || {
            if let Err(error) = watch(&tx, ready) {
                let _ = tx.send(Err(error.to_string()));
            }
        });
    if let Err(error) = thread {
        return Box::pin(futures::stream::once(async move { Err(backend(error)) }));
    }
    // events() must return only after the hooks can observe the first action.
    let _ = installed.recv();
    Box::pin(futures::stream::unfold(rx, |mut rx| async move {
        let event = match rx.recv().await {
            Ok(event) => event.map_err(DesktopError::Backend),
            Err(broadcast::error::RecvError::Closed) => return None,
            Err(error) => Err(DesktopError::Backend(error.to_string())),
        };
        Some((event, rx))
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn virtual_screen_pixels_round_trip_through_sendinput() {
        let origin = -2560;
        for extent in [1_u32, 1920, 2560 + 3840] {
            for offset in 0..extent {
                let axis = absolute(origin + offset as i32, origin, extent).unwrap();
                assert_eq!((axis as u32 * extent) >> 16, offset);
            }
            assert!(absolute(origin - 1, origin, extent).is_err());
            assert!(absolute(origin + extent as i32, origin, extent).is_err());
        }
    }

    #[test]
    fn injected_flags_and_own_marker_each_identify_synthetic_events() {
        assert_eq!(source(0, LLMHF_INJECTED, MARKER), InputSource::Synthetic);
        assert_eq!(
            source(LLMHF_INJECTED, LLMHF_INJECTED, 0),
            InputSource::Synthetic
        );
        assert_eq!(
            source(LLKHF_INJECTED, LLKHF_INJECTED, 0),
            InputSource::Synthetic
        );
        assert_eq!(source(LLKHF_UP, LLKHF_INJECTED, 0), InputSource::Physical);
    }

    #[test]
    fn unicode_pairs_release_each_tagged_utf16_unit() {
        for ch in ['A', '字', '🌊'] {
            let mut buffer = [INPUT::default(); 4];
            let inputs = unicode_pairs(ch, &mut buffer);
            assert_eq!(inputs.len(), ch.len_utf16() * 2);
            for (pair, unit) in inputs
                .as_chunks::<2>()
                .0
                .iter()
                .zip(ch.encode_utf16(&mut [0; 2]))
            {
                for (input, flags) in pair
                    .iter()
                    .zip([KEYEVENTF_UNICODE, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP])
                {
                    assert_eq!(input.r#type, INPUT_KEYBOARD);
                    let event = unsafe { input.Anonymous.ki };
                    assert_eq!(
                        (event.wVk, event.wScan, event.dwFlags, event.dwExtraInfo),
                        (0, *unit, flags, MARKER)
                    );
                }
            }
        }
    }

    #[test]
    fn arrow_and_navigation_keys_are_extended_without_e0_prefix() {
        // Scan codes as returned by MapVirtualKeyW(MAPVK_VK_TO_VSC_EX) on
        // Windows 11: no 0xE0 prefix, shared with the numeric keypad.
        for (vk, scan_code) in [
            (VK_LEFT, 0x004b),
            (VK_UP, 0x0048),
            (VK_RIGHT, 0x004d),
            (VK_DOWN, 0x0050),
            (VK_HOME, 0x0047),
            (VK_END, 0x004f),
            (VK_PRIOR, 0x0049),
            (VK_NEXT, 0x0051),
            (VK_INSERT, 0x0052),
            (VK_DELETE, 0x0053),
        ] {
            assert!(is_extended_key(vk, scan_code), "vk {vk:#x}");
        }
        // Keys that do carry the prefix stay extended via the scan code.
        assert!(is_extended_key(VK_LWIN, 0xe05b));
        // Ordinary keys are not extended.
        assert!(!is_extended_key(u16::from(b'A'), 0x001e));
        assert!(!is_extended_key(VK_RETURN, 0x001c));
        assert!(!is_extended_key(VK_ESCAPE, 0x0001));
        assert!(!is_extended_key(VK_F1, 0x003b));
        assert!(!is_extended_key(VK_SPACE, 0x0039));
    }

    #[test]
    fn held_escape_is_one_tap_until_physical_release() {
        let (tx, mut rx) = broadcast::channel(8);
        let watch = Watch {
            tx,
            cursor: Cell::default(),
            escape_down: Cell::new(false),
            return_held: Cell::new(false),
        };
        let mut event = KBDLLHOOKSTRUCT {
            vkCode: u32::from(VK_ESCAPE),
            ..Default::default()
        };
        for flags in [0, 0, LLKHF_UP | LLKHF_INJECTED, 0, LLKHF_UP, 0] {
            event.flags = flags;
            assert!(!watch.on_key(&event, true, true));
        }
        let taps = std::iter::from_fn(|| rx.try_recv().ok())
            .filter(|event| {
                matches!(event, Ok(InputEvent {
                source: InputSource::Physical, kind: InputKind::Key { key, pressed: true }, ..
            }) if key == "Escape")
            })
            .count();
        assert_eq!(taps, 2);
    }

    #[test]
    fn a_sign_takes_the_keys_it_needs_along() {
        assert_eq!(needed_with(0x01bf), [VK_SHIFT]); // ? on a keyboard for English
        assert_eq!(needed_with(0x00bf), Vec::<u16>::new()); // /
        assert_eq!(needed_with(0x0632), [VK_CONTROL, VK_MENU]); // AltGr
        assert_eq!(needed_with(-1), Vec::<u16>::new());
    }

    #[test]
    fn a_plain_return_answers_a_review_once_and_never_reaches_the_app() {
        let (tx, mut rx) = broadcast::channel(16);
        let watch = Watch {
            tx,
            cursor: Cell::default(),
            escape_down: Cell::new(false),
            return_held: Cell::new(false),
        };
        let press = |flags, plain, reviewing| {
            let event = KBDLLHOOKSTRUCT {
                vkCode: u32::from(VK_RETURN),
                flags,
                ..Default::default()
            };
            watch.on_key(&event, plain, reviewing)
        };
        // No review, a held modifier, or a Return typed by a program: left alone.
        assert!(!press(0, true, false) && !press(LLKHF_UP, true, false));
        assert!(!press(0, false, true) && !press(LLKHF_UP, false, true));
        assert!(!press(LLKHF_INJECTED, true, true));
        while rx.try_recv().is_ok() {}
        // The press, its repeats after the review has closed, and its release.
        assert!(press(0, true, true));
        assert!(press(0, true, false));
        assert!(press(LLKHF_UP, true, false));
        assert!(!press(0, true, false));
        let answers = std::iter::from_fn(|| rx.try_recv().ok())
            .filter(|event| {
                matches!(event, Ok(InputEvent { kind: InputKind::Key { key, .. }, .. })
                    if key == crate::desktop::REVIEW_CONFIRM_KEY)
            })
            .count();
        assert_eq!(answers, 1);
    }
}
