// Modified by the Claude Dive project (2026): the check before a confirmed action looks at the target, not every pixel.
//! Destructive proposals are held before any motor or native action runs.
use super::*;

const REPEAT_ACTION_LIMIT: usize = 4;
const REPEAT_CLICK_TOLERANCE: f64 = 0.008 + 1e-9;

#[derive(Default)]
pub(super) struct RepeatGuard {
    last: Option<Update>,
    streak: usize,
}

impl RepeatGuard {
    pub(super) fn blocks(&mut self, update: &Update) -> bool {
        if self
            .last
            .as_ref()
            .is_some_and(|last| identical(last, update))
        {
            self.streak = self.streak.saturating_add(1);
        } else {
            self.streak = 1;
        }
        self.last = Some(update.clone());
        self.streak >= REPEAT_ACTION_LIMIT
    }

    pub(super) fn reset(&mut self) {
        *self = Self::default();
    }
}

fn identical(a: &Update, b: &Update) -> bool {
    match (a, b) {
        (
            Update::Ready(Action::Click {
                target: Target::Point(a),
                button: a_button,
                count: a_count,
            }),
            Update::Ready(Action::Click {
                target: Target::Point(b),
                button: b_button,
                count: b_count,
            }),
        ) => {
            a_button == b_button
                && a_count == b_count
                && (a.x - b.x).abs() <= REPEAT_CLICK_TOLERANCE
                && (a.y - b.y).abs() <= REPEAT_CLICK_TOLERANCE
        }
        _ => a == b,
    }
}

fn shell(text: &str) -> bool {
    text.to_ascii_lowercase()
        .split(|c: char| !c.is_ascii_alphanumeric() && c != '-')
        .any(|word| {
            matches!(
                word,
                "rm" | "rmdir"
                    | "del"
                    | "erase"
                    | "shred"
                    | "unlink"
                    | "mkfs"
                    | "dd"
                    | "wipefs"
                    | "truncate"
                    | "chmod"
                    | "chown"
                    | "chgrp"
                    | "setfacl"
                    | "remove-item"
                    | "diskpart"
                    | "icacls"
                    | "revoke"
                    | "grant"
            )
        })
}

pub(super) fn destructive(label: &str) -> bool {
    label
        .to_ascii_lowercase()
        .split(|c: char| !c.is_ascii_alphanumeric())
        .any(|word| {
            matches!(
                word,
                "delete"
                    | "remove"
                    | "trash"
                    | "erase"
                    | "send"
                    | "submit"
                    | "purchase"
                    | "buy"
                    | "pay"
                    | "checkout"
                    | "publish"
                    | "grant"
                    | "revoke"
                    | "permissions"
                    | "permission"
                    | "approve"
                    | "allow"
            )
        })
}

/// Whether an update acts on the desktop (moves or clicks the pointer, presses
/// keys, types, opens or focuses things) as opposed to looking at it, drawing on
/// the HUD or stopping. Matched exhaustively, so a new kind of update has to be
/// placed on one side or the other.
pub(super) fn acts_on_desktop(update: &Update) -> bool {
    match update {
        Update::SemanticAction { .. } => true,
        Update::Ready(action) => match action {
            Action::Move { .. }
            | Action::Click { .. }
            | Action::Drag { .. }
            | Action::Scroll { .. }
            | Action::Key { .. }
            | Action::Text(_) => true,
            Action::Inspect { .. }
            | Action::Wait(_)
            | Action::Stop
            | Action::Circle { .. }
            | Action::Box { .. }
            | Action::Arrow { .. }
            | Action::Label { .. }
            | Action::Clear => false,
        },
        Update::Begin(_) | Update::Delta(_) | Update::Cancelled(_) | Update::SceneDelta { .. } => {
            false
        }
    }
}

/// Claude Dive: what the host wants the user to confirm, for the next action only.
static ASK: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);
/// The action under way was confirmed because the host asked for it.
static ASKED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

pub(crate) fn ask_first(what: Option<String>) {
    *ASK.lock().unwrap() = what;
}

pub(super) fn take_question() -> Option<String> {
    ASK.lock().unwrap().take()
}

pub(super) fn set_asked(asked: bool) {
    ASKED.store(asked, std::sync::atomic::Ordering::Release);
}

/// Whether the target has to be checked once more on the way there.
pub(super) fn was_asked() -> bool {
    ASKED.load(std::sync::atomic::Ordering::Acquire)
}

pub(super) fn classify(update: &Update, review_id: u64, timeout: Duration) -> Gate {
    let review = match update {
        Update::Ready(Action::Key { chord }) => {
            if chord.is_empty() || chord.iter().any(|k| k.trim().is_empty()) {
                return Gate::Block("Empty key chord".into());
            }
            // Claude Dive on Windows knows what has the keyboard and asks through `ask`.
            // Here every Backspace in a text would be a question.
            let chord = chord.join("+").to_ascii_lowercase();
            !super::host_judges_typing()
                && chord.split(['+', ' ']).any(|key| {
                    matches!(key, "delete" | "del" | "backspace")
                        || (matches!(key, "enter" | "return") && chord.contains('+'))
                })
        }
        Update::Ready(Action::Text(text)) => !super::host_judges_typing() && shell(text),
        Update::Ready(
            Action::Click {
                target: Target::Query(label),
                ..
            }
            | Action::Drag {
                to: Target::Query(label),
                ..
            },
        ) => destructive(label),
        Update::SemanticAction {
            intent,
            target,
            expected_effect,
        } => {
            destructive(intent)
                || shell(target)
                || destructive(target)
                || destructive(expected_effect)
        }
        _ => false,
    };
    if review {
        Gate::Review {
            review_id,
            deadline: Instant::now() + timeout,
        }
    } else {
        Gate::Allow
    }
}

pub(super) fn summary(update: &Update) -> String {
    let detail = match update {
        Update::Ready(Action::Key { chord }) => chord.join("+"),
        Update::Ready(Action::Text(text)) => format!("Type {text}"),
        Update::Ready(Action::Click {
            target: Target::Query(label),
            ..
        }) => format!("Click {label}"),
        Update::Ready(Action::Drag {
            to: Target::Query(label),
            ..
        }) => format!("Drag to {label}"),
        Update::SemanticAction {
            expected_effect, ..
        } if destructive(expected_effect) => expected_effect.clone(),
        Update::SemanticAction { intent, target, .. } => format!("{intent} {target}"),
        _ => crate::ui_copy::STATUS_REVIEWING.to_owned(),
    };
    detail.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Where a reviewed action lands on the screen.
#[derive(Clone, Copy)]
pub(super) enum Landing {
    /// Keys, text and launches go to the window in front.
    Window,
    Point(NormPoint),
    /// Still to be found from a description, so nothing on the screen may change.
    Unknown,
}

impl Landing {
    fn of(target: &Target) -> Self {
        match target {
            Target::Point(point) => Self::Point(*point),
            Target::Query(_) => Self::Unknown,
        }
    }

    pub(super) fn of_update(update: &Update) -> Self {
        match update {
            Update::Ready(Action::Click { target, .. } | Action::Drag { to: target, .. }) => {
                Self::of(target)
            }
            Update::SemanticAction { intent, .. }
                if !matches!(
                    intent.to_ascii_lowercase().as_str(),
                    "clipboard_paste" | "open_url" | "launch_app" | "focus_window"
                ) =>
            {
                Self::Unknown
            }
            _ => Self::Window,
        }
    }

    pub(super) fn of_goal(goal: &crate::models::MotorGoal) -> Self {
        use crate::models::MotorGoal;
        match goal {
            MotorGoal::Locate { query }
            | MotorGoal::Click { query, .. }
            | MotorGoal::Move { query } => Self::of(query),
            MotorGoal::Drag { to, .. } => Self::of(to),
            MotorGoal::Scroll { target, .. } => Self::of(target),
        }
    }
}

/// Screens are never perfectly still: a caret blinks, a clock ticks, a spinner turns.
/// So a confirmed action goes ahead if the same window is in front, that window looks
/// essentially the same, and the spot being clicked has not changed.
/// The human pointer can move independently of the target during confirmation.
pub(super) fn recheck(before: &Observation, after: &Observation, landing: Landing) -> Gate {
    const MAX_WINDOW_CHANGE: f64 = 0.02;
    const MAX_TARGET_CHANGE: f64 = 0.10;
    const TARGET_RADIUS: f64 = 24.;
    let same_window = match (&before.active_window, &after.active_window) {
        (Some(a), Some(b)) => {
            a.id == b.id
                && a.app == b.app
                && a.bounds == b.bounds
                && words(&a.title) == words(&b.title)
        }
        (None, None) => true,
        _ => false,
    };
    let size = before.frame.dimensions();
    let (width, height) = (f64::from(size.0), f64::from(size.1));
    let window = before
        .active_window
        .as_ref()
        .and_then(|window| window.bounds)
        .map_or([0., 0., width, height], |window| {
            let x = width / f64::from(before.bounds.width.max(1));
            let y = height / f64::from(before.bounds.height.max(1));
            let left = f64::from(window.x - before.bounds.x) * x;
            let top = f64::from(window.y - before.bounds.y) * y;
            [
                left,
                top,
                left + f64::from(window.width) * x,
                top + f64::from(window.height) * y,
            ]
        });
    let moved = match landing {
        Landing::Window => false,
        Landing::Point(p) => {
            let (x, y) = (p.x * width, p.y * height);
            let area = [
                x - TARGET_RADIUS,
                y - TARGET_RADIUS,
                x + TARGET_RADIUS,
                y + TARGET_RADIUS,
            ];
            changed(before, after, area) > MAX_TARGET_CHANGE
        }
        Landing::Unknown => changed(before, after, [0., 0., width, height]) > 0.,
    };
    if before.bounds != after.bounds
        || before.monitors != after.monitors
        || !same_window
        || size != after.frame.dimensions()
        || changed(before, after, window) > MAX_WINDOW_CHANGE
        || moved
    {
        Gate::Block(crate::ui_copy::ERR_DRIFT_CANCELLED.into())
    } else {
        Gate::Allow
    }
}

/// A title without the symbols that terminals animate in it.
fn words(title: &str) -> String {
    title.chars().filter(|c| c.is_alphanumeric()).collect()
}

/// The share of pixels that differ inside an area, allowing small capture noise.
fn changed(before: &Observation, after: &Observation, [left, top, right, bottom]: [f64; 4]) -> f64 {
    const MAX_CHANNEL_DRIFT: u8 = 8;
    let (width, height) = before.frame.dimensions();
    let clamp = |value: f64, limit: u32| value.clamp(0., f64::from(limit)) as u32;
    let (left, right) = (clamp(left, width), clamp(right, width));
    let (top, bottom) = (clamp(top, height), clamp(bottom, height));
    let total = u64::from(right.saturating_sub(left)) * u64::from(bottom.saturating_sub(top));
    if total == 0 {
        // Nothing to compare is not proof that nothing changed.
        return if before.frame == after.frame { 0. } else { 1. };
    }
    let mut different = 0u64;
    for y in top..bottom {
        for x in left..right {
            let (a, b) = (before.frame.get_pixel(x, y), after.frame.get_pixel(x, y));
            if a.0
                .iter()
                .zip(b.0)
                .any(|(a, b)| a.abs_diff(b) > MAX_CHANNEL_DRIFT)
            {
                different += 1;
            }
        }
    }
    different as f64 / total as f64
}

#[cfg(test)]
mod tests {
    use super::*;

    fn screen(title: &str, paint: impl Fn(u32, u32) -> u8) -> Observation {
        let bounds = Rect {
            x: 0,
            y: 0,
            width: 400,
            height: 300,
        };
        Observation {
            observation_id: 1,
            captured_at: Instant::now(),
            bounds,
            frame: std::sync::Arc::new(image::RgbaImage::from_fn(400, 300, |x, y| {
                image::Rgba([paint(x, y), 0, 0, 255])
            })),
            monitors: Vec::new(),
            active_window: Some(crate::desktop::WindowInfo {
                id: "1".into(),
                title: title.into(),
                app: Some("Mail".into()),
                bounds: Some(Rect {
                    x: 100,
                    y: 50,
                    width: 200,
                    height: 200,
                }),
            }),
            pointer: None,
        }
    }

    #[test]
    fn a_confirmed_action_survives_small_changes_but_not_a_changed_target() {
        let before = screen("Draft", |_, _| 0);
        let here = Landing::Point(NormPoint { x: 0.5, y: 0.5 });
        let allows = |after: &Observation, to| recheck(&before, after, to) == Gate::Allow;
        assert!(!allows(
            &screen("Draft", |x, y| if x == 5 && y == 5 { 255 } else { 0 }),
            Landing::Unknown
        ));
        assert!(allows(&before, here));
        // A caret in the window, a clock and a video outside it, a spinner in the title.
        assert!(allows(
            &screen("Draft", |x, y| if x == 120 && (60..80).contains(&y) {
                255
            } else {
                0
            }),
            here
        ));
        assert!(allows(
            &screen("Draft", |x, _| if x < 90 { 255 } else { 0 }),
            here
        ));
        assert!(allows(&screen("\u{25d0} Draft", |_, _| 0), here));
        // The button was replaced, a dialog opened, another message came to the front.
        let button = screen("Draft", |x, y| {
            if (185..215).contains(&x) && (140..160).contains(&y) {
                255
            } else {
                0
            }
        });
        assert!(allows(&button, Landing::Window));
        assert!(!allows(&button, here));
        assert!(!allows(
            &screen("Draft", |x, _| if x > 150 { 255 } else { 0 }),
            Landing::Window
        ));
        assert!(!allows(&screen("Another", |_, _| 0), here));
    }

    fn click(x: f64, y: f64, button: MouseButton, count: u8) -> Update {
        Update::Ready(Action::Click {
            target: Target::Point(NormPoint { x, y }),
            button,
            count,
        })
    }

    #[test]
    fn neighboring_point_clicks_keep_the_streak_even_after_a_block() {
        let mut guard = RepeatGuard::default();
        for step in 0..5 {
            let offset = f64::from(step) * 0.004;
            let update = click(0.25 + offset, 0.5 - offset, MouseButton::Left, 1);
            assert_eq!(guard.blocks(&update), step >= 3);
        }

        let mut boundary = RepeatGuard::default();
        for step in 0..4 {
            let x = if step < 3 { 0.25 } else { 0.258 };
            assert_eq!(
                boundary.blocks(&click(x, 0.5, MouseButton::Left, 1)),
                step == 3
            );
        }
    }

    #[test]
    fn either_axis_button_or_count_can_break_a_point_click_streak() {
        let original = click(0.25, 0.5, MouseButton::Left, 1);
        for different in [
            click(0.259, 0.5, MouseButton::Left, 1),
            click(0.25, 0.509, MouseButton::Left, 1),
            click(0.25, 0.5, MouseButton::Right, 1),
            click(0.25, 0.5, MouseButton::Left, 2),
        ] {
            let mut guard = RepeatGuard::default();
            for _ in 0..3 {
                assert!(!guard.blocks(&original));
            }
            assert!(!guard.blocks(&different));
            assert!(!guard.blocks(&original));
        }
    }
}
