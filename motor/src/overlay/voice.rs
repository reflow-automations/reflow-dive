// Added by the Claude Dive project (2026).
//! What the host hears, for the bar: sound waves and a few words of status.
//! The host sends it many times a second. It never touches the desktop or the session.

use std::sync::Mutex;

pub(super) const WAVES: usize = 16;

#[derive(Clone, Debug, PartialEq)]
pub(super) struct Voice {
    /// Loudness from 0 to 1, newest last.
    pub levels: [f32; WAVES],
    /// The host is hearing someone talk.
    pub hearing: bool,
    /// Shown in place of "Ready". Empty when the host never sent anything.
    pub caption: String,
    /// Whether the host asks nothing now. None when it never said so: then there is no button.
    pub bypass: Option<bool>,
}

impl Voice {
    const fn quiet() -> Self {
        Self {
            levels: [0.; WAVES],
            hearing: false,
            caption: String::new(),
            bypass: None,
        }
    }

    fn update(&mut self, level: Option<f64>, hearing: Option<bool>, caption: Option<&str>) {
        if let Some(level) = level.filter(|level| level.is_finite()) {
            self.levels.rotate_left(1);
            self.levels[WAVES - 1] = level.clamp(0., 1.) as f32;
        }
        if let Some(hearing) = hearing {
            self.hearing = hearing;
        }
        if let Some(caption) = caption {
            self.caption = caption
                .chars()
                .map(|c| if c.is_control() { ' ' } else { c })
                .take(80)
                .collect();
        }
    }
}

static VOICE: Mutex<Voice> = Mutex::new(Voice::quiet());

pub(crate) fn set_bypass(on: bool) {
    VOICE.lock().unwrap().bypass = Some(on);
}

pub(crate) fn set(level: Option<f64>, hearing: Option<bool>, caption: Option<&str>) {
    VOICE.lock().unwrap().update(level, hearing, caption);
}

pub(super) fn now() -> Voice {
    VOICE.lock().unwrap().clone()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn waves_move_along_and_bad_input_is_tamed() {
        let mut voice = Voice::quiet();
        voice.update(Some(0.5), Some(true), Some("Luistert\n"));
        voice.update(Some(7.), None, None);
        voice.update(Some(f64::NAN), None, None);
        assert_eq!(voice.levels[WAVES - 2..], [0.5, 1.]);
        assert!(voice.hearing);
        assert_eq!(voice.caption, "Luistert ");
        voice.update(None, Some(false), Some(&"a".repeat(500)));
        assert_eq!(voice.caption.len(), 80);
    }
}
