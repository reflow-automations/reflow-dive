// Modified by the Claude Dive project (2026): the Pill can be dragged.
//! Both layered windows and the message pump live on the HUD thread.

use std::{
    cell::RefCell,
    io,
    ptr::{null, null_mut},
};
use tiny_skia::Pixmap;
use windows_sys::{
    Win32::{
        Foundation::{
            ERROR_CLASS_ALREADY_EXISTS, GetLastError, HWND, LPARAM, LRESULT, POINT, RECT, SIZE,
            WPARAM,
        },
        Graphics::{
            Dwm::DwmFlush,
            Gdi::{AC_SRC_ALPHA, AC_SRC_OVER, BLENDFUNCTION},
        },
        System::LibraryLoader::GetModuleHandleW,
        UI::{
            Input::KeyboardAndMouse::{
                GetDoubleClickTime, GetFocus, ReleaseCapture, SetCapture, SetFocus,
            },
            WindowsAndMessaging::*,
        },
    },
    core::{PCWSTR, w},
};

use super::native::{Surfaces, UiInput};
use super::*;
use crate::desktop::win32::{
    PILL_PROPERTY, exclude_from_capture,
    gdi::{self, Dib, PhysicalPixels},
    is_own_input,
};

const CLASS: PCWSTR = w!("DeskDive.Layer");

fn backend(error: io::Error) -> OverlayError {
    OverlayError::Backend(error.to_string())
}

#[derive(Default)]
struct Pending {
    inputs: Vec<UiInput>,
    high_surrogate: Option<u16>,
}

impl Pending {
    fn character(&mut self, unit: u16) {
        if (0xd800..=0xdbff).contains(&unit) {
            self.high_surrogate = Some(unit);
            return;
        }
        let character = char::decode_utf16(self.high_surrogate.take().into_iter().chain([unit]))
            .find_map(Result::ok);
        match character {
            Some('\r') => self.inputs.push(UiInput::Enter),
            Some('\u{8}') => self.inputs.push(UiInput::Backspace),
            Some('\u{1b}') => self.inputs.push(UiInput::Escape),
            Some(ch) if !ch.is_control() => self.inputs.push(UiInput::Text(ch.into())),
            _ => {}
        }
    }
}

// The window procedure also receives synchronous messages (e.g. IME output)
// outside DispatchMessageW. Buffer them without retaining a pointer to Windows.
thread_local! {
    static PENDING: RefCell<Pending> = RefCell::default();
    static PRESS: RefCell<Press> = RefCell::default();
}

/// Claude Dive: a press on the Pill that may become a drag. Points are physical pixels.
#[derive(Clone, Copy)]
struct Drag {
    start: (i32, i32),
    origin: (i32, i32),
    local: (i32, i32),
    clicks: u32,
    moved: bool,
}

#[derive(Default)]
struct Press {
    movable: bool,
    drag: Option<Drag>,
    /// Time and place of the last press, to tell a double-click.
    last: Option<(i32, (i32, i32), u32)>,
}

impl Press {
    const SLACK: i32 = 4;

    fn down(
        &mut self,
        at: i32,
        limit: u32,
        start: (i32, i32),
        origin: (i32, i32),
        local: (i32, i32),
    ) {
        let clicks = match self.last {
            Some((before, place, clicks))
                if at.wrapping_sub(before) as u32 <= limit && Self::near(place, start) =>
            {
                clicks + 1
            }
            _ => 1,
        };
        self.last = Some((at, start, clicks));
        self.drag = Some(Drag {
            start,
            origin,
            local,
            clicks,
            moved: false,
        });
    }

    fn near(a: (i32, i32), b: (i32, i32)) -> bool {
        (a.0 - b.0).abs() < Self::SLACK && (a.1 - b.1).abs() < Self::SLACK
    }

    /// Where the Pill has to be now, once the hand has really moved.
    fn follow(&mut self, now: (i32, i32)) -> Option<(i32, i32)> {
        let drag = self.drag.as_mut()?;
        if !drag.moved && Self::near(drag.start, now) {
            return None;
        }
        drag.moved = true;
        Some((
            drag.origin.0 + now.0 - drag.start.0,
            drag.origin.1 + now.1 - drag.start.1,
        ))
    }

    fn up(&mut self, now: (i32, i32)) -> Option<UiInput> {
        let drag = self.drag.take()?;
        let moved = if drag.moved {
            // A drag is never the first half of a double-click.
            self.last = None;
            (now.0 - drag.start.0, now.1 - drag.start.1)
        } else {
            (0, 0)
        };
        Some(UiInput::Release {
            local: drag.local,
            moved,
            clicks: drag.clicks,
        })
    }
}

fn cursor() -> (i32, i32) {
    let mut point = POINT::default();
    unsafe { GetCursorPos(&mut point) };
    (point.x, point.y)
}

unsafe extern "system" fn procedure(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    match msg {
        WM_MOUSEACTIVATE => return MA_NOACTIVATE as LRESULT,
        WM_NCHITTEST
            if unsafe { GetWindowLongW(hwnd, GWL_EXSTYLE) } as u32 & WS_EX_TRANSPARENT != 0 =>
        {
            return HTTRANSPARENT as LRESULT;
        }
        WM_LBUTTONDOWN if !is_own_input() => {
            let x = i32::from(lp as i16);
            let y = i32::from((lp >> 16) as i16);
            PENDING.with_borrow_mut(|state| state.inputs.push(UiInput::Click(x, y)));
            if PRESS.with_borrow(|press| press.movable) {
                let mut frame = RECT::default();
                unsafe {
                    GetWindowRect(hwnd, &mut frame);
                    SetCapture(hwnd);
                }
                let (at, limit) = unsafe { (GetMessageTime(), GetDoubleClickTime()) };
                PRESS.with_borrow_mut(|press| {
                    press.down(at, limit, cursor(), (frame.left, frame.top), (x, y));
                });
            }
        }
        WM_MOUSEMOVE if PRESS.with_borrow(|press| press.drag.is_some()) => {
            // Moving a window sends messages, so nothing is borrowed while it happens.
            if let Some((x, y)) = PRESS.with_borrow_mut(|press| press.follow(cursor())) {
                let flags = SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE;
                unsafe { SetWindowPos(hwnd, null_mut(), x, y, 0, 0, flags) };
            }
        }
        WM_LBUTTONUP if PRESS.with_borrow(|press| press.drag.is_some()) => {
            let release = PRESS.with_borrow_mut(|press| press.up(cursor()));
            unsafe { ReleaseCapture() };
            PENDING.with_borrow_mut(|state| state.inputs.extend(release));
        }
        // Something else took the mouse: put the Pill back where it was.
        WM_CAPTURECHANGED if PRESS.with_borrow_mut(|press| press.drag.take()).is_some() => {
            PENDING.with_borrow_mut(|state| state.inputs.push(UiInput::Redraw));
        }
        WM_CHAR if unsafe { GetFocus() } == hwnd => {
            PENDING.with_borrow_mut(|state| state.character(wp as u16));
        }
        WM_DISPLAYCHANGE | WM_DPICHANGED => {
            PENDING.with_borrow_mut(|state| state.inputs.push(UiInput::Redraw));
        }
        WM_CLOSE => PENDING.with_borrow_mut(|state| state.inputs.push(UiInput::Escape)),
        _ => return unsafe { DefWindowProcW(hwnd, msg, wp, lp) },
    }
    0
}

struct Layer(HWND);

impl Layer {
    fn new(extra: WINDOW_EX_STYLE) -> Result<Self, OverlayError> {
        let hwnd = unsafe {
            CreateWindowExW(
                WS_EX_LAYERED | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_TOPMOST | extra,
                CLASS,
                null(),
                WS_POPUP,
                0,
                0,
                1,
                1,
                null_mut(),
                null_mut(),
                GetModuleHandleW(null()),
                null(),
            )
        };
        if hwnd.is_null() {
            return Err(OverlayError::Unavailable(
                io::Error::last_os_error().to_string(),
            ));
        }
        Ok(Self(hwnd))
    }

    fn draw(&self, image: &Pixmap, bounds: Rect) -> Result<(), OverlayError> {
        let mut bitmap = Dib::new(bounds.width, bounds.height).map_err(backend)?;
        let dc = bitmap.upload(image.data()).map_err(backend)?;
        let location = POINT {
            x: bounds.x,
            y: bounds.y,
        };
        let size = SIZE {
            cx: bounds.width as i32,
            cy: bounds.height as i32,
        };
        let blend = BLENDFUNCTION {
            BlendOp: AC_SRC_OVER as u8,
            BlendFlags: 0,
            SourceConstantAlpha: 255,
            AlphaFormat: AC_SRC_ALPHA as u8,
        };
        let ok = unsafe {
            UpdateLayeredWindow(
                self.0,
                null_mut(),
                &location,
                &size,
                dc,
                &POINT::default(),
                0,
                &blend,
                ULW_ALPHA,
            )
        };
        if ok == 0 {
            return Err(backend(io::Error::last_os_error()));
        }
        Ok(())
    }
}

impl Drop for Layer {
    fn drop(&mut self) {
        unsafe {
            RemovePropW(self.0, PILL_PROPERTY);
            DestroyWindow(self.0);
        }
    }
}

pub(super) struct Windows {
    canvas: Layer,
    pill: Layer,
    excluded: bool,
    visible: bool,
    target: Option<HWND>,
    _pixels: PhysicalPixels,
}

impl Windows {
    pub(super) fn new() -> Result<Self, OverlayError> {
        let pixels = PhysicalPixels::enter().map_err(backend)?;
        unsafe {
            let class = WNDCLASSW {
                lpfnWndProc: Some(procedure),
                hInstance: GetModuleHandleW(null()),
                hCursor: LoadCursorW(null_mut(), IDC_ARROW),
                lpszClassName: CLASS,
                ..Default::default()
            };
            // One process-local class is shared by all HUD instances.
            if RegisterClassW(&class) == 0 && GetLastError() != ERROR_CLASS_ALREADY_EXISTS {
                return Err(OverlayError::Unavailable(
                    io::Error::last_os_error().to_string(),
                ));
            }
        }
        let canvas = Layer::new(WS_EX_TRANSPARENT)?;
        let pill = Layer::new(0)?;
        if unsafe { SetPropW(pill.0, PILL_PROPERTY, pill.0) } == 0 {
            return Err(backend(io::Error::last_os_error()));
        }
        PRESS.with_borrow_mut(|press| {
            press.movable = std::env::var_os("DESKDIVE_BAR_FILE").is_some();
        });
        let excluded = exclude_from_capture(canvas.0) & exclude_from_capture(pill.0);
        Ok(Self {
            canvas,
            pill,
            excluded,
            visible: false,
            target: None,
            _pixels: pixels,
        })
    }

    fn focus_editor(&self) -> Result<(), OverlayError> {
        unsafe {
            if GetForegroundWindow() != self.pill.0 && SetForegroundWindow(self.pill.0) == 0 {
                return Err(OverlayError::Backend("SetForegroundWindow".into()));
            }
            SetFocus(self.pill.0);
            if GetFocus() != self.pill.0 {
                return Err(backend(io::Error::last_os_error()));
            }
        }
        Ok(())
    }
}

impl Surfaces for Windows {
    fn capture_excluded(&self) -> Result<bool, OverlayError> {
        Ok(self.excluded)
    }

    fn workspace(&self) -> Result<Rect, OverlayError> {
        gdi::workspace().map_err(backend)
    }

    fn pill_scale(&self) -> Result<f32, OverlayError> {
        Ok(
            (unsafe { windows_sys::Win32::UI::HiDpi::GetDpiForWindow(self.pill.0) } as f32 / 96.0)
                .clamp(1.0, 3.0),
        )
    }
    fn supports_transient_canvas(&self) -> bool {
        true
    }
    fn pointer_position(&self) -> Result<Option<(i32, i32)>, OverlayError> {
        let mut p = POINT::default();
        Ok((unsafe { GetCursorPos(&mut p) } != 0).then_some((p.x, p.y)))
    }

    fn pill_dock(&self) -> Result<Rect, OverlayError> {
        gdi::primary().map_err(backend)
    }

    fn draw(
        &mut self,
        canvas: Option<&Pixmap>,
        pill: &Pixmap,
        workspace: Rect,
        pill_bounds: Rect,
    ) -> Result<(), OverlayError> {
        if let Some(image) = canvas {
            self.canvas.draw(image, workspace)?;
        }
        // While it is dragged, the Pill is redrawn where the hand has it.
        let mut bounds = pill_bounds;
        if let Some((x, y)) = PRESS.with_borrow_mut(|press| {
            let moving = press.drag.is_some_and(|drag| drag.moved);
            if moving { press.follow(cursor()) } else { None }
        }) {
            (bounds.x, bounds.y) = (x, y);
        }
        self.pill.draw(pill, bounds)
    }

    fn set_visible(&mut self, visible: bool) -> Result<(), OverlayError> {
        if self.visible == visible {
            return Ok(());
        }
        let command = if visible { SW_SHOWNOACTIVATE } else { SW_HIDE };
        unsafe {
            ShowWindow(self.canvas.0, command);
            ShowWindow(self.pill.0, command);
        }
        self.visible = visible;
        if !visible {
            // Without native exclusion, wait for the compositor before the
            // caller acquires the desktop DC for capture.
            let result = unsafe { DwmFlush() };
            if result < 0 {
                // A failed hide must not strand the HUD off screen.
                let _ = self.set_visible(true);
                return Err(OverlayError::Backend(format!("DwmFlush: {result:#x}")));
            }
        } else if self.target.is_some() {
            self.focus_editor()?;
        }
        Ok(())
    }

    fn set_editing(&mut self, editing: bool) -> Result<(), OverlayError> {
        if editing && self.target.is_none() {
            // The controller has now acknowledged BeginEdit by presenting
            // Editing. Earlier passive clicks never activate this window.
            self.target = Some(unsafe { GetForegroundWindow() });
            if self.visible
                && let Err(error) = self.focus_editor()
            {
                let _ = self.set_editing(false);
                return Err(error);
            }
        } else if !editing && let Some(target) = self.target.take() {
            PENDING.with_borrow_mut(|state| state.high_surrogate = None);
            unsafe {
                // If the user switched apps, honor that choice.
                if GetForegroundWindow() == self.pill.0
                    && IsWindow(target) != 0
                    && SetForegroundWindow(target) == 0
                {
                    return Err(OverlayError::Backend("SetForegroundWindow".into()));
                }
            }
        }
        Ok(())
    }

    fn poll(&mut self) -> Result<Vec<UiInput>, OverlayError> {
        let mut msg = MSG::default();
        unsafe {
            while PeekMessageW(&mut msg, null_mut(), 0, 0, PM_REMOVE) != 0 {
                if msg.message == WM_QUIT {
                    return Err(OverlayError::Unavailable("WM_QUIT".into()));
                }
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
        let mut inputs = PENDING.with_borrow_mut(|state| std::mem::take(&mut state.inputs));
        if self.visible && self.target.is_some() && unsafe { GetFocus() } != self.pill.0 {
            self.set_editing(false)?;
            inputs.push(UiInput::FocusLost);
        }
        Ok(inputs)
    }
}

impl Drop for Windows {
    fn drop(&mut self) {
        let _ = self.set_editing(false);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn editor_decodes_surrogate_pairs_and_control_characters() {
        let mut state = Pending::default();
        for unit in "字🌊\u{8}\r\u{1b}".encode_utf16() {
            state.character(unit);
        }
        assert!(matches!(state.inputs.as_slice(), [
            UiInput::Text(a), UiInput::Text(b), UiInput::Backspace, UiInput::Enter, UiInput::Escape
        ] if a == "字" && b == "🌊"));
    }

    #[test]
    fn a_press_becomes_a_click_a_double_click_or_a_drag() {
        let mut press = Press::default();
        let released = |input: Option<UiInput>| match input {
            Some(UiInput::Release {
                local,
                moved,
                clicks,
            }) => (local, moved, clicks),
            _ => panic!("no release"),
        };
        press.down(1_000, 500, (100, 50), (80, 40), (20, 10));
        assert_eq!(press.follow((102, 51)), None);
        assert_eq!(released(press.up((102, 51))), ((20, 10), (0, 0), 1));
        press.down(1_300, 500, (101, 50), (80, 40), (21, 10));
        assert_eq!(released(press.up((101, 50))), ((21, 10), (0, 0), 2));
        // Too late for a double-click, and then dragged.
        press.down(2_500, 500, (100, 50), (80, 40), (20, 10));
        assert_eq!(press.follow((130, 90)), Some((110, 80)));
        assert_eq!(press.follow((101, 50)), Some((81, 40)));
        assert_eq!(released(press.up((160, 20))), ((20, 10), (60, -30), 1));
        press.down(2_600, 500, (100, 50), (80, 40), (20, 10));
        assert_eq!(released(press.up((100, 50))).2, 1);
        assert!(press.up((0, 0)).is_none());
    }
}
