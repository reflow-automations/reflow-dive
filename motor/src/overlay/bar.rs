// Added by the Claude Dive project (2026).
//! Lets the user move the Pill and pick one of three sizes.
//! Off unless the host program sets DESKDIVE_BAR_FILE, where the choice is kept between runs.
//!
//! Safety first: a review, a pause, typing and the stopped state always get the full Pill,
//! and while an action runs the Pill is never smaller than Compact, so Stop stays on screen.

use std::cell::Cell;
use std::path::PathBuf;

use super::voice::Voice;
use super::*;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum BarSize {
    Mini,
    Compact,
    Full,
}

impl BarSize {
    fn name(self) -> &'static str {
        match self {
            Self::Mini => "mini",
            Self::Compact => "compact",
            Self::Full => "full",
        }
    }

    fn smaller(self) -> Self {
        match self {
            Self::Full => Self::Compact,
            _ => Self::Mini,
        }
    }

    fn bigger(self) -> Self {
        match self {
            Self::Mini => Self::Compact,
            _ => Self::Full,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Sizer {
    Shrink,
    Grow,
    /// Not a size: the button that turns the questions of the host off and on.
    Bypass,
}

impl Sizer {
    fn width(self) -> u32 {
        match self {
            Self::Bypass => 66,
            _ => 26,
        }
    }
}

pub(super) struct Bar {
    file: Option<PathBuf>,
    pub size: BarSize,
    /// Physical pixels from the default spot, measured at the top center of the Pill.
    pub offset: (i32, i32),
    /// How far the last layout was pushed back onto the display, so a drag starts from
    /// where the Pill is drawn and a clamp never piles up.
    clamped: Cell<(i32, i32)>,
    /// What the host hears, as last drawn.
    pub voice: Voice,
}

impl Bar {
    /// Room for the words, in steps so the bar does not jump at every letter.
    fn caption_width(&self) -> u32 {
        let wanted = self.voice.caption.chars().count() as u32 * 8 + 12;
        wanted.div_ceil(40).clamp(2, 9) * 40
    }

    pub fn from_env() -> Option<Self> {
        Some(Self::load(PathBuf::from(std::env::var_os(
            "DESKDIVE_BAR_FILE",
        )?)))
    }

    fn load(file: PathBuf) -> Self {
        let mut bar = Self {
            file: Some(file),
            size: BarSize::Full,
            offset: (0, 0),
            clamped: Cell::new((0, 0)),
            voice: super::voice::now(),
        };
        let text = bar
            .file
            .as_ref()
            .and_then(|f| std::fs::read_to_string(f).ok())
            .unwrap_or_default();
        let mut words = text.split_whitespace();
        bar.size = match words.next() {
            Some("mini") => BarSize::Mini,
            Some("compact") => BarSize::Compact,
            _ => BarSize::Full,
        };
        let mut number = || words.next().and_then(|w| w.parse().ok()).unwrap_or(0);
        bar.offset = (number(), number());
        bar
    }

    fn save(&self) {
        if let Some(file) = &self.file {
            let _ = std::fs::write(
                file,
                format!("{} {} {}\n", self.size.name(), self.offset.0, self.offset.1),
            );
        }
    }

    /// The size on screen, which the state can raise above the user's choice.
    pub fn shown(&self, state: &PillState) -> BarSize {
        match state {
            // A dot cannot say that nothing is asked any more.
            PillState::Ready | PillState::Listening
                if self.size == BarSize::Mini && self.voice.bypass == Some(true) =>
            {
                BarSize::Compact
            }
            PillState::Ready | PillState::Listening => self.size,
            PillState::Running if self.size == BarSize::Mini => BarSize::Compact,
            PillState::Running => self.size,
            _ => BarSize::Full,
        }
    }

    fn sizers(&self, state: &PillState) -> Vec<Sizer> {
        let shown = self.shown(state);
        if !matches!(
            state,
            PillState::Ready | PillState::Listening | PillState::Running
        ) {
            return vec![];
        }
        let running = *state == PillState::Running;
        let mut sizers = vec![];
        if self.voice.bypass.is_some() && shown != BarSize::Mini {
            sizers.push(Sizer::Bypass);
        }
        let held = running || (self.size == BarSize::Mini && shown == BarSize::Compact);
        // Shrinking a running Compact would change nothing on screen, so it is not offered.
        if shown != BarSize::Mini && !(held && shown == BarSize::Compact) {
            sizers.push(Sizer::Shrink);
        }
        if shown != BarSize::Full {
            sizers.push(Sizer::Grow);
        }
        sizers
    }

    /// Resizes and moves the upstream layout. Every region stays local to the Pill.
    pub fn arrange(&self, state: &PillState, base: PillLayout) -> PillLayout {
        let shown = self.shown(state);
        let sizers = self.sizers(state);
        let (scale, host) = (base.scale, base.host);
        let px = |n: u32| (n as f32 * scale).round() as u32;
        let default = base.bounds;
        // Placed below, once the final size is known.
        let sized = |width: u32, height: u32| Rect {
            width: px(width).min(host.width),
            height: px(height).min(host.height),
            ..default
        };
        let mut layout = match shown {
            BarSize::Full => {
                let mut layout = base;
                let shown_here: Vec<_> = sizers.iter().take(2).collect();
                let extra = px(6 + shown_here.iter().map(|s| s.width() + 2).sum::<u32>());
                if !sizers.is_empty() && layout.bounds.width + extra <= host.width {
                    let height = layout.bounds.height;
                    let mut x = layout.bounds.width + px(2);
                    for (slot, sizer) in shown_here.into_iter().enumerate() {
                        layout.sizers[slot] = Some((
                            Rect {
                                x: x as i32,
                                y: (height.saturating_sub(px(36)) / 2) as i32,
                                width: px(sizer.width()),
                                height: px(36),
                            },
                            *sizer,
                        ));
                        x += px(sizer.width() + 2);
                    }
                    layout.bounds.width += extra;
                }
                layout
            }
            BarSize::Compact => {
                let height = 48;
                let words = self.caption_width();
                let mut x = 124 + words as i32;
                let stop = (*state == PillState::Running).then(|| {
                    let rect = Rect {
                        x,
                        y: 6,
                        width: 76,
                        height: 36,
                    };
                    x += 84;
                    rect
                });
                let mut slots = [None; 3];
                for (slot, sizer) in sizers.iter().enumerate().take(3) {
                    slots[slot] = Some((
                        Rect {
                            x,
                            y: 6,
                            width: sizer.width(),
                            height: 36,
                        },
                        *sizer,
                    ));
                    x += sizer.width() as i32 + 2;
                }
                let width = (x + 6) as u32;
                small(width, height, words, stop, slots).physical(host, sized(width, height), scale)
            }
            BarSize::Mini => small(48, 48, 0, None, [None; 3]).physical(host, sized(48, 48), scale),
        };
        // Same top center as the default spot, then the user's offset, kept on the display.
        let (w, h) = (layout.bounds.width, layout.bounds.height);
        let center = default.x + default.width as i32 / 2;
        let x = center - w as i32 / 2 + self.offset.0;
        let y = default.y + self.offset.1;
        let max_x = host.x + host.width.saturating_sub(w) as i32;
        let max_y = host.y + host.height.saturating_sub(h) as i32;
        let (cx, cy) = (
            x.clamp(host.x, max_x.max(host.x)),
            y.clamp(host.y, max_y.max(host.y)),
        );
        self.clamped.set((cx - x, cy - y));
        layout.bounds = Rect {
            x: cx,
            y: cy,
            width: w.min(host.width),
            height: h.min(host.height),
        };
        layout
    }

    /// Whether this press was on the bypass button. A drag that began on it only moves the Pill,
    /// and the second press of a double-click must not turn it back at once.
    pub fn pressed_bypass(
        layout: &PillLayout,
        local: (i32, i32),
        moved: (i32, i32),
        clicks: u32,
    ) -> Option<bool> {
        let on_it = layout
            .sizers
            .iter()
            .flatten()
            .any(|(rect, sizer)| *sizer == Sizer::Bypass && rect.contains(local.0, local.1));
        (on_it && moved == (0, 0)).then_some(clicks == 1)
    }

    /// Handles a press that was let go: a drag, a double-click or a size change.
    /// True when the Pill has to be laid out again.
    pub fn release(
        &mut self,
        state: &PillState,
        layout: &PillLayout,
        local: (i32, i32),
        moved: (i32, i32),
        clicks: u32,
    ) -> bool {
        if moved != (0, 0) {
            let (cx, cy) = self.clamped.get();
            self.offset = (self.offset.0 + cx + moved.0, self.offset.1 + cy + moved.1);
            self.save();
            return true;
        }
        if clicks >= 2 {
            if self.offset == (0, 0) {
                return false;
            }
            self.offset = (0, 0);
            self.save();
            return true;
        }
        let shown = self.shown(state);
        let next = if shown == BarSize::Mini {
            Some(BarSize::Compact)
        } else {
            layout
                .sizers
                .iter()
                .flatten()
                .find(|(rect, _)| rect.contains(local.0, local.1))
                .and_then(|(_, sizer)| match sizer {
                    Sizer::Shrink => Some(shown.smaller()),
                    Sizer::Grow => Some(shown.bigger()),
                    Sizer::Bypass => None,
                })
        };
        match next {
            Some(size) if size != self.size => {
                self.size = size;
                self.save();
                true
            }
            _ => false,
        }
    }

    /// Typing is only offered in the full Pill. A press on a smaller one moves or resizes it.
    pub fn swallows_click(&self, state: &PillState) -> bool {
        self.shown(state) != BarSize::Full
    }
}

/// A logical (scale 1) layout with only the orb, the status label and Stop.
fn small(
    width: u32,
    height: u32,
    status: u32,
    stop: Option<Rect>,
    sizers: [Option<(Rect, Sizer)>; 3],
) -> PillLayout {
    let whole = Rect {
        x: 0,
        y: 0,
        width,
        height,
    };
    PillLayout {
        bounds: whole,
        scale: 1.,
        orb: Rect {
            x: 8,
            y: 6,
            width: 32,
            height: 36,
        },
        editor: None,
        stop,
        resume: None,
        confirm: None,
        cancel: None,
        status: Rect {
            x: 120,
            y: 0,
            width: status,
            height,
        },
        host: whole,
        sizers,
        wave: (status > 0).then_some(Rect {
            x: 44,
            y: 10,
            width: 68,
            height: 28,
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bar(size: BarSize) -> Bar {
        Bar {
            file: None,
            size,
            offset: (0, 0),
            clamped: Cell::new((0, 0)),
            voice: super::voice::now(),
        }
    }

    fn host() -> Rect {
        Rect {
            x: 0,
            y: 0,
            width: 3024,
            height: 1964,
        }
    }

    fn base(state: &PillState) -> PillLayout {
        let scene = Scene {
            revision: 0,
            bounds: host(),
            shapes: vec![],
            pill: state.clone(),
        };
        PillLayout::with_options(
            &scene,
            host(),
            HudOptions {
                top_offset: 18,
                scale: Some(2.),
            },
        )
    }

    fn review() -> PillState {
        PillState::Reviewing(ReviewPrompt {
            review_id: 7,
            summary: String::new(),
            deadline: Instant::now() + std::time::Duration::from_secs(10),
        })
    }

    #[test]
    fn review_pause_and_typing_always_get_the_full_pill_with_its_buttons() {
        for state in [review(), PillState::Paused, PillState::Editing] {
            for size in [BarSize::Mini, BarSize::Compact, BarSize::Full] {
                let b = bar(size);
                let upstream = base(&state);
                let l = b.arrange(&state, upstream.clone());
                assert_eq!(b.shown(&state), BarSize::Full);
                assert_eq!(
                    (l.confirm, l.cancel, l.stop, l.resume, l.editor),
                    (
                        upstream.confirm,
                        upstream.cancel,
                        upstream.stop,
                        upstream.resume,
                        upstream.editor
                    )
                );
                assert_eq!(l.sizers, [None; 3]);
            }
        }
    }

    #[test]
    fn stop_stays_on_screen_while_running_at_every_size() {
        for size in [BarSize::Mini, BarSize::Compact, BarSize::Full] {
            let l = bar(size).arrange(&PillState::Running, base(&PillState::Running));
            let stop = l.stop.expect("Stop is shown");
            assert!(stop.x >= 0 && stop.x + stop.width as i32 <= l.bounds.width as i32);
            assert_eq!(
                l.hit_test(&PillState::Running, stop.x + 2, stop.y + 2, Instant::now()),
                Some(OverlayEvent::StopClicked)
            );
        }
    }

    #[test]
    fn sizers_change_the_size_one_step_at_a_time() {
        let mut b = bar(BarSize::Full);
        let state = PillState::Ready;
        let l = b.arrange(&state, base(&state));
        let (rect, sizer) = l.sizers[0].unwrap();
        assert_eq!(sizer, Sizer::Shrink);
        assert!(rect.x + rect.width as i32 <= l.bounds.width as i32);
        assert!(b.release(&state, &l, (rect.x + 1, rect.y + 1), (0, 0), 1));
        assert_eq!(b.size, BarSize::Compact);
        let l = b.arrange(&state, base(&state));
        let grow = l
            .sizers
            .iter()
            .flatten()
            .find(|(_, s)| *s == Sizer::Grow)
            .unwrap()
            .0;
        let shrink = l
            .sizers
            .iter()
            .flatten()
            .find(|(_, s)| *s == Sizer::Shrink)
            .unwrap()
            .0;
        assert!(b.release(&state, &l, (shrink.x + 1, shrink.y + 1), (0, 0), 1));
        assert_eq!(b.size, BarSize::Mini);
        let l = b.arrange(&state, base(&state));
        assert!(b.swallows_click(&state));
        assert!(b.release(&state, &l, (5, 5), (0, 0), 1));
        assert_eq!(b.size, BarSize::Compact);
        let l = b.arrange(&state, base(&state));
        let grow_now = l
            .sizers
            .iter()
            .flatten()
            .find(|(_, s)| *s == Sizer::Grow)
            .unwrap()
            .0;
        assert_eq!(grow, grow_now);
        assert!(b.release(&state, &l, (grow.x + 1, grow.y + 1), (0, 0), 1));
        assert_eq!(b.size, BarSize::Full);
    }

    #[test]
    fn the_bypass_button_is_there_at_every_size_and_says_when_it_is_on() {
        let state = PillState::Ready;
        for size in [BarSize::Compact, BarSize::Full] {
            let mut b = bar(size);
            assert!(
                !b.sizers(&state).contains(&Sizer::Bypass),
                "a host that never spoke of it gets no button"
            );
            b.voice.bypass = Some(false);
            for state in [PillState::Ready, PillState::Listening, PillState::Running] {
                let l = b.arrange(&state, base(&state));
                let (rect, _) = *l
                    .sizers
                    .iter()
                    .flatten()
                    .find(|(_, s)| *s == Sizer::Bypass)
                    .expect("the button is shown");
                assert!(rect.x >= 0 && rect.x + rect.width as i32 <= l.bounds.width as i32);
                for (other, sizer) in l.sizers.iter().flatten() {
                    assert!(
                        *sizer == Sizer::Bypass || other.x >= rect.x + rect.width as i32,
                        "buttons lie next to each other"
                    );
                }
                if let Some(stop) = l.stop {
                    assert!(stop.x + stop.width as i32 <= rect.x);
                }
                let at = (rect.x + 3, rect.y + 3);
                assert_eq!(Bar::pressed_bypass(&l, at, (0, 0), 1), Some(true));
                assert_eq!(Bar::pressed_bypass(&l, at, (0, 0), 2), Some(false));
                assert_eq!(Bar::pressed_bypass(&l, at, (30, 0), 1), None);
                assert_eq!(Bar::pressed_bypass(&l, (3, 3), (0, 0), 1), None);
                assert_eq!(l.hit_test(&state, at.0, at.1, Instant::now()), None);
            }
        }
        let mut b = bar(BarSize::Mini);
        b.voice.bypass = Some(false);
        assert_eq!(b.shown(&state), BarSize::Mini);
        b.voice.bypass = Some(true);
        assert_eq!(b.shown(&state), BarSize::Compact);
    }

    #[test]
    fn smaller_sizes_are_really_smaller() {
        let state = PillState::Listening;
        let full = bar(BarSize::Full).arrange(&state, base(&state)).bounds;
        let compact = bar(BarSize::Compact).arrange(&state, base(&state)).bounds;
        let mini = bar(BarSize::Mini).arrange(&state, base(&state)).bounds;
        assert!(mini.width < compact.width && compact.width < full.width);
        assert!(mini.height <= compact.height && compact.height <= full.height);
        // Each stays centered under the notch.
        for b in [compact, mini] {
            assert!((b.x + b.width as i32 / 2 - (full.x + full.width as i32 / 2)).abs() <= 40);
        }
    }

    #[test]
    fn a_press_elsewhere_changes_nothing() {
        let mut b = bar(BarSize::Full);
        let state = PillState::Ready;
        let l = b.arrange(&state, base(&state));
        assert!(!b.release(&state, &l, (60, 20), (0, 0), 1));
        assert_eq!(b.size, BarSize::Full);
    }

    #[test]
    fn dragging_moves_it_and_it_stays_on_the_display() {
        let mut b = bar(BarSize::Compact);
        let state = PillState::Ready;
        let before = b.arrange(&state, base(&state));
        assert!(b.release(&state, &before, (0, 0), (300, 400), 1));
        let after = b.arrange(&state, base(&state));
        assert_eq!(
            (after.bounds.x, after.bounds.y),
            (before.bounds.x + 300, before.bounds.y + 400)
        );
        // Far off the edge is clamped, and a later drag starts from what is shown.
        assert!(b.release(&state, &after, (0, 0), (-90_000, -90_000), 1));
        let edge = b.arrange(&state, base(&state));
        assert_eq!((edge.bounds.x, edge.bounds.y), (0, 0));
        assert!(b.release(&state, &edge, (0, 0), (10, 10), 1));
        let back = b.arrange(&state, base(&state));
        assert_eq!((back.bounds.x, back.bounds.y), (10, 10));
        // A double-click puts it back under the notch.
        assert!(b.release(&state, &back, (5, 5), (0, 0), 2));
        assert_eq!(b.arrange(&state, base(&state)).bounds, before.bounds);
    }

    #[test]
    fn the_choice_is_kept_between_runs() {
        let file = std::env::temp_dir().join(format!("deskdive-bar-{}.txt", std::process::id()));
        let mut b = Bar::load(file.clone());
        assert_eq!((b.size, b.offset), (BarSize::Full, (0, 0)));
        b.size = BarSize::Mini;
        b.offset = (-40, 120);
        b.save();
        let again = Bar::load(file.clone());
        let _ = std::fs::remove_file(file);
        assert_eq!((again.size, again.offset), (BarSize::Mini, (-40, 120)));
    }
}
