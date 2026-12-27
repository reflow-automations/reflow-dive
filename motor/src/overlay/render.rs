// Modified by the Claude Dive project (2026): draws the size buttons.
//! Both native windows and the in-memory preview use premultiplied RGBA.

use cosmic_text::{
    Align, Attrs, Buffer, Color, Ellipsize, EllipsizeHeightLimit, FontSystem, Metrics, Shaping,
    SwashCache, Weight, Wrap,
};
use tiny_skia::{FillRule, LineCap, LineJoin, Paint, Path, PathBuilder, Pixmap, Stroke, Transform};

use super::*;
use crate::ui_copy::*;

// Claude Dive: the colours of Reflow. Dark letters on the orange, or they cannot be read.
const INK: Color = Color::rgb(244, 244, 245);
/// On the orange of the brand.
const DARK_TEXT: Color = Color::rgb(2, 6, 23);
const MUTED: Color = Color::rgb(161, 161, 170);
const ACCENT: Color = Color::rgb(247, 149, 29);
const ON_ACCENT: Color = Color::rgb(2, 6, 23);
const GLASS_GLOW: Color = Color::rgb(125, 211, 252);
const GLASS_LINE: Color = Color::rgb(240, 249, 255);
const SOFT_SHADOW: Color = Color::rgb(15, 23, 42);
const DARK: Color = Color::rgba(19, 28, 43, 248);
const RIM: Color = Color::rgba(51, 65, 85, 220);
const WHITE: Color = Color::rgb(255, 255, 255);

pub struct RenderedScene {
    pub canvas: Pixmap,
    pub pill: Pixmap,
    pub layout: PillLayout,
}

pub(super) struct Renderer {
    fonts: FontSystem,
    cache: SwashCache,
    /// Claude Dive: the host's own words in place of "Ready".
    pub(super) caption: String,
    /// Claude Dive: the host asks nothing now.
    pub(super) bypass: bool,
}

fn paint(color: Color) -> Paint<'static> {
    let mut paint = Paint::default();
    paint.set_color_rgba8(color.r(), color.g(), color.b(), color.a());
    paint
}

fn stroke(pixels: &mut Pixmap, path: &Path, color: Color, width: f32) {
    let stroke = Stroke {
        width,
        line_cap: LineCap::Round,
        line_join: LineJoin::Round,
        ..Default::default()
    };
    pixels.stroke_path(path, &paint(color), &stroke, Transform::identity(), None);
}

fn outline(canvas: &mut Pixmap, path: &Path) {
    stroke(canvas, path, alpha(SOFT_SHADOW, 0.28), 3.4);
    stroke(canvas, path, alpha(GLASS_GLOW, 0.45), 2.4);
    stroke(canvas, path, alpha(GLASS_LINE, 0.92), 1.5);
}

fn fill(pixels: &mut Pixmap, path: &Path, color: Color) {
    pixels.fill_path(
        path,
        &paint(color),
        FillRule::Winding,
        Transform::identity(),
        None,
    );
}

fn rounded(b: Rect, radius: f32) -> Option<Path> {
    let (x, y, w, h) = (b.x as f32, b.y as f32, b.width as f32, b.height as f32);
    if w <= 0.0 || h <= 0.0 {
        return None;
    }
    let r = radius.min(w.min(h) * 0.5);
    let mut p = PathBuilder::new();
    p.move_to(x + r, y);
    p.line_to(x + w - r, y);
    p.quad_to(x + w, y, x + w, y + r);
    p.line_to(x + w, y + h - r);
    p.quad_to(x + w, y + h, x + w - r, y + h);
    p.line_to(x + r, y + h);
    p.quad_to(x, y + h, x, y + h - r);
    p.line_to(x, y + r);
    p.quad_to(x, y, x + r, y);
    p.close();
    p.finish()
}

fn inset(b: Rect, dx: u32, dy: u32) -> Rect {
    Rect {
        x: b.x.saturating_add_unsigned(dx),
        y: b.y.saturating_add_unsigned(dy),
        width: b.width.saturating_sub(2 * dx),
        height: b.height.saturating_sub(2 * dy),
    }
}

fn raster(bounds: Rect) -> Result<Pixmap, OverlayError> {
    Pixmap::new(bounds.width, bounds.height)
        .ok_or_else(|| OverlayError::Backend(format!("pixmap {bounds:?}")))
}

fn arrow(a: (f32, f32), b: (f32, f32)) -> Option<Path> {
    let (dx, dy) = (b.0 - a.0, b.1 - a.1);
    let len = dx.hypot(dy);
    if len < 1.0 {
        return PathBuilder::from_circle(a.0, a.1, 2.0);
    }
    let (ux, uy) = (dx / len, dy / len);
    let head = (0.42 * len).min(18.0);
    let mut p = PathBuilder::new();
    p.move_to(a.0, a.1);
    p.line_to(b.0, b.1);
    for side in [-0.55, 0.55] {
        p.move_to(b.0, b.1);
        p.line_to(b.0 - head * (ux + side * uy), b.1 - head * (uy - side * ux));
    }
    p.finish()
}

impl Renderer {
    pub(super) fn new() -> Self {
        Self {
            fonts: FontSystem::new(),
            cache: SwashCache::new(),
            caption: String::new(),
            bypass: false,
        }
    }

    /// Source-over compositing into the premultiplied tiny-skia byte buffer.
    fn text(
        &mut self,
        pixels: &mut Pixmap,
        b: Rect,
        text: &str,
        color: Color,
        style: (f32, Weight, Align),
        editing: bool,
    ) -> i32 {
        if b.width == 0 || b.height == 0 || text.is_empty() {
            return 0;
        }
        let (size, weight, align) = style;
        let mut buffer = Buffer::new_empty(Metrics::new(size, b.height as f32));
        buffer.set_size(Some(b.width as f32), Some(b.height as f32));
        buffer.set_wrap(Wrap::None);
        let limit = EllipsizeHeightLimit::Lines(1);
        buffer.set_ellipsize(if editing {
            Ellipsize::Start(limit)
        } else {
            Ellipsize::End(limit)
        });
        buffer.set_text(
            text.lines().next().unwrap_or_default(),
            &Attrs::new().weight(weight),
            Shaping::Advanced,
            Some(align),
        );
        buffer.shape_until_scroll(&mut self.fonts, false);
        let width = buffer
            .layout_runs()
            .next()
            .map_or(0, |r| r.line_w.ceil() as i32);
        let (pw, ph) = (pixels.width() as i32, pixels.height() as i32);
        let dst = pixels.data_mut();
        buffer.draw(&mut self.fonts, &mut self.cache, color, |x, y, w, h, c| {
            for py in y..y + h as i32 {
                for px in x..x + w as i32 {
                    let (dx, dy) = (b.x + px, b.y + py);
                    if px < 0
                        || py < 0
                        || px >= b.width as i32
                        || py >= b.height as i32
                        || !(0..pw).contains(&dx)
                        || !(0..ph).contains(&dy)
                    {
                        continue;
                    }
                    let i = 4 * (dy as usize * pw as usize + dx as usize);
                    let alpha = u32::from(c.a());
                    for (d, s) in dst[i..i + 4].iter_mut().zip([c.r(), c.g(), c.b(), 255]) {
                        *d = ((u32::from(s) * alpha + u32::from(*d) * (255 - alpha) + 127) / 255)
                            as u8;
                    }
                }
            }
        });
        width
    }

    pub(super) fn render(
        &mut self,
        scene: &Scene,
        workspace: Rect,
        dock: Rect,
        command: &str,
        top_offset: u32,
    ) -> Result<RenderedScene, OverlayError> {
        let layout = PillLayout::with_top_offset(scene, dock, top_offset);
        let canvas = self.annotations(scene, workspace)?;
        let pill = self.pill(&scene.pill, &layout, command, None)?;
        Ok(RenderedScene {
            canvas,
            pill,
            layout,
        })
    }

    pub(super) fn annotations(
        &mut self,
        scene: &Scene,
        workspace: Rect,
    ) -> Result<Pixmap, OverlayError> {
        let mut canvas = raster(workspace)?;
        // Annotation sizes and coordinates are physical desktop pixels.
        let pos = |p: NormPoint| -> Result<_, OverlayError> {
            let (x, y) = p
                .to_pixel(scene.bounds)
                .map_err(|e| OverlayError::Backend(e.to_string()))?;
            Ok((
                (i64::from(x) - i64::from(workspace.x)) as f32 + 0.5,
                (i64::from(y) - i64::from(workspace.y)) as f32 + 0.5,
            ))
        };
        for shape in &scene.shapes {
            let path = match shape {
                OverlayShape::Circle { center, radius_px } => {
                    let (x, y) = pos(*center)?;
                    if !radius_px.is_finite() || *radius_px <= 0.0 {
                        return Err(OverlayError::Backend(format!("radius_px {radius_px}")));
                    }
                    PathBuilder::from_circle(x, y, *radius_px as f32)
                }
                OverlayShape::Box { bounds } => rounded(
                    Rect {
                        x: bounds.x.saturating_sub(workspace.x),
                        y: bounds.y.saturating_sub(workspace.y),
                        ..*bounds
                    },
                    6.0,
                ),
                OverlayShape::Arrow { from, to } => arrow(pos(*from)?, pos(*to)?),
                OverlayShape::Label { at, text } => {
                    let (x, y) = pos(*at)?;
                    let tall = 32;
                    let width = (text.chars().count().min(40) as u32 * 10 + 24).min(workspace.width);
                    let b = Rect {
                        x: (x as i32).min((workspace.width - width) as i32),
                        y: (y as i32).min(workspace.height.saturating_sub(tall) as i32),
                        width,
                        height: tall,
                    };
                    if let Some(bg) = rounded(b, 8.0) {
                        fill(&mut canvas, &bg, DARK);
                        outline(&mut canvas, &bg);
                        self.text(
                            &mut canvas,
                            inset(b, 8, 0),
                            text,
                            INK,
                            (14.0, Weight::SEMIBOLD, Align::Center),
                            false,
                        );
                    }
                    continue;
                }
                OverlayShape::Fresh {} => continue,
                OverlayShape::Ink {
                    points,
                    color,
                    width,
                } => {
                    let [r, g, b, a] = *color;
                    let mut line = PathBuilder::new();
                    for (i, [x, y]) in points.iter().enumerate() {
                        let (x, y) = (x - workspace.x as f32, y - workspace.y as f32);
                        if i == 0 {
                            line.move_to(x, y);
                        } else {
                            line.line_to(x, y);
                        }
                    }
                    let Some(line) = line.finish() else { continue };
                    // A thin dark edge keeps it readable on any background. Not for a marker.
                    if a == 255 {
                        stroke(&mut canvas, &line, alpha(SOFT_SHADOW, 0.35), width + 4.);
                    }
                    stroke(&mut canvas, &line, Color::rgba(r, g, b, a), *width);
                    continue;
                }
                OverlayShape::Words {
                    bounds,
                    text,
                    size,
                    color,
                    plate,
                } => {
                    let [r, g, b, a] = *color;
                    let place = Rect {
                        x: bounds.x.saturating_sub(workspace.x),
                        y: bounds.y.saturating_sub(workspace.y),
                        ..*bounds
                    };
                    let style = (*size, Weight::SEMIBOLD, Align::Center);
                    if *plate {
                        if let Some(bg) = rounded(place, 10.0) {
                            fill(&mut canvas, &bg, DARK);
                            // On a dark page a dark plate is hard to see.
                            stroke(&mut canvas, &bg, ACCENT, 3.);
                        }
                    } else {
                        // Without a plate a dark edge around the letters does the same.
                        let edge = (size / 22.).clamp(1., 6.) as i32;
                        for (dx, dy) in [(-edge, 0), (edge, 0), (0, -edge), (0, edge)] {
                            let shifted = Rect {
                                x: place.x + dx,
                                y: place.y + dy,
                                ..place
                            };
                            self.text(&mut canvas, shifted, text, DARK, style, false);
                        }
                    }
                    self.text(&mut canvas, place, text, Color::rgba(r, g, b, a), style, false);
                    continue;
                }
            }
            .ok_or_else(|| OverlayError::Backend("annotation path".into()))?;
            if crate::control::host_speaks_for_user() {
                // Drawn for a person to look at, so easy to see from a distance.
                stroke(&mut canvas, &path, alpha(SOFT_SHADOW, 0.35), 9.);
                stroke(&mut canvas, &path, ACCENT, 5.);
            } else {
                outline(&mut canvas, &path);
            }
        }
        Ok(canvas)
    }

    pub(super) fn pill(
        &mut self,
        state: &PillState,
        layout: &PillLayout,
        command: &str,
        phase: Option<HudPhase>,
    ) -> Result<Pixmap, OverlayError> {
        let s = layout.scale;
        let px = |n: f32| (s * n).round() as u32;
        let mut p = raster(layout.bounds)?;
        let b = Rect {
            x: 0,
            y: 0,
            ..layout.bounds
        };
        if let Some(bg) = rounded(inset(b, px(1.), px(1.)), 23.0 * s) {
            fill(&mut p, &bg, DARK);
            // Claude Dive: an orange edge, in every state, while nothing is asked.
            let (rim, width) = if self.bypass { (ACCENT, 2.5) } else { (RIM, 1.25) };
            stroke(&mut p, &bg, rim, width * s);
        }
        let orb = match state {
            PillState::Running => Color::rgb(34, 197, 94),
            PillState::Listening | PillState::Editing => ACCENT,
            PillState::Reviewing(_) | PillState::Paused => Color::rgb(229, 154, 43),
            PillState::Ready => Color::rgb(214, 211, 203),
            PillState::Terminated => Color::rgb(113, 117, 126),
        };
        let (cx, cy) = (24.0 * s, layout.orb.y as f32 + 18.0 * s);
        for (radius, color) in [
            (11.0, Color::rgba(orb.r(), orb.g(), orb.b(), 45)),
            (6.0, orb),
        ] {
            fill(
                &mut p,
                &PathBuilder::from_circle(cx, cy, radius * s).unwrap(),
                color,
            );
        }
        self.status(&mut p, layout, state, phase, orb);
        self.editor(&mut p, layout, command, *state == PillState::Editing);
        self.buttons(&mut p, layout);
        sizers(&mut p, layout, self.bypass);
        self.bypass_label(&mut p, layout);
        Ok(p)
    }

    /// Claude Dive: the word on the bypass button.
    fn bypass_label(&mut self, p: &mut Pixmap, layout: &PillLayout) {
        let button = layout
            .sizers
            .iter()
            .flatten()
            .find(|(_, sizer)| *sizer == super::bar::Sizer::Bypass);
        let Some((rect, _)) = button else { return };
        let color = if self.bypass { DARK_TEXT } else { MUTED };
        let style = (13. * layout.scale, Weight::BOLD, Align::Center);
        self.text(p, *rect, "Bypass", color, style, false);
    }

    /// Claude Dive: the sound waves, and a dot that lights up while someone talks.
    pub(super) fn voice(p: &mut Pixmap, layout: &PillLayout, voice: &super::voice::Voice) {
        let s = layout.scale;
        let loudest = voice.levels[super::voice::WAVES - 3..]
            .iter()
            .copied()
            .fold(0., f32::max);
        if voice.hearing {
            let (cx, cy) = (24. * s, layout.orb.y as f32 + 18. * s);
            for (radius, color) in [(8. + 6. * loudest, alpha(ACCENT, 0.35)), (6.5, ACCENT)] {
                if let Some(circle) = PathBuilder::from_circle(cx, cy, radius * s) {
                    fill(p, &circle, color);
                }
            }
        }
        let Some(area) = layout.wave else { return };
        let step = area.width as f32 / super::voice::WAVES as f32;
        for (index, level) in voice.levels.iter().enumerate() {
            let height = (3. * s).max(area.height as f32 * level);
            let bar = tiny_skia::Rect::from_xywh(
                area.x as f32 + index as f32 * step,
                area.y as f32 + (area.height as f32 - height) / 2.,
                (step * 0.6).max(1.),
                height,
            );
            if let Some(bar) = bar {
                let color = if voice.hearing { ACCENT } else { MUTED };
                p.fill_rect(bar, &paint(color), Transform::identity(), None);
            }
        }
    }

    fn status(
        &mut self,
        p: &mut Pixmap,
        layout: &PillLayout,
        state: &PillState,
        phase: Option<HudPhase>,
        orb: Color,
    ) {
        let s = layout.scale;
        let px = |n: f32| (s * n).round() as u32;
        let status = layout.status;
        if let PillState::Reviewing(prompt) = state {
            let row = Rect {
                y: px(14.) as i32,
                height: px(22.),
                ..status
            };
            let compact = layout.bounds.width <= 280 || row.width < px(280.);
            let timer = state.review_timer(Instant::now(), compact).unwrap();
            let title_width = px(134.).min(row.width.saturating_sub(px(42.)));
            self.text(
                p,
                Rect {
                    width: title_width,
                    ..row
                },
                state.status(),
                INK,
                (14.0 * s, Weight::BOLD, Align::Left),
                false,
            );
            self.text(
                p,
                Rect {
                    x: row.x + title_width as i32,
                    width: row.width.saturating_sub(title_width),
                    ..row
                },
                &timer,
                orb,
                (13.0 * s, Weight::MEDIUM, Align::Left),
                false,
            );
            self.text(
                p,
                Rect {
                    y: px(39.) as i32,
                    ..row
                },
                &prompt.summary,
                MUTED,
                (14.0 * s, Weight::NORMAL, Align::Left),
                false,
            );
        } else {
            self.text(
                p,
                status,
                &match (phase, state) {
                    (Some(phase), _) => phase.label().to_owned(),
                    (None, PillState::Ready | PillState::Listening | PillState::Running)
                        if !self.caption.is_empty() =>
                    {
                        self.caption.clone()
                    }
                    _ => state.status().to_owned(),
                },
                INK,
                (14.0 * s, Weight::SEMIBOLD, Align::Left),
                false,
            );
        }
    }

    fn editor(&mut self, p: &mut Pixmap, layout: &PillLayout, command: &str, editing: bool) {
        let s = layout.scale;
        let px = |n: f32| (s * n).round() as u32;
        if let Some(input) = layout.editor
            && let Some(bg) = rounded(input, 12.0 * s)
        {
            fill(p, &bg, Color::rgb(26, 35, 50));
            if editing {
                stroke(p, &bg, ACCENT, 1.5 * s);
            }
            let (text, color) = if command.is_empty() && !editing && input.width < px(228.) {
                (STATUS_EDITING, MUTED)
            } else if command.is_empty() && !editing {
                (PLACEHOLDER_INPUT, MUTED)
            } else {
                (command, INK)
            };
            let area = inset(input, px(11.), 0);
            let width = self.text(
                p,
                area,
                text,
                color,
                (13.0 * s, Weight::NORMAL, Align::Left),
                editing,
            );
            if editing && area.width > 0 {
                let x = area.x + width.min(area.width as i32);
                if let Some(cursor) =
                    tiny_skia::Rect::from_xywh(x as f32, area.y as f32 + 8.0 * s, 1.5 * s, 20.0 * s)
                {
                    p.fill_rect(cursor, &paint(ACCENT), Transform::identity(), None);
                }
            }
        }
    }

    fn buttons(&mut self, p: &mut Pixmap, layout: &PillLayout) {
        let s = layout.scale;
        for (rect, label, background, foreground) in [
            (layout.stop, BTN_STOP, Color::rgb(200, 30, 30), WHITE),
            (layout.resume, BTN_RESUME, ACCENT, ON_ACCENT),
            (layout.confirm, BTN_CONFIRM, INK, Color::rgb(2, 6, 23)),
            (layout.cancel, BTN_CANCEL, Color::rgb(42, 51, 68), INK),
        ] {
            let Some(rect) = rect else { continue };
            if let Some(bg) = rounded(rect, 12.0 * s) {
                fill(p, &bg, background);
                self.text(
                    p,
                    rect,
                    label,
                    foreground,
                    (14.0 * s, Weight::BOLD, Align::Center),
                    false,
                );
            }
        }
    }
}

/// Claude Dive: the size buttons, a minus to shrink and a plus to grow.
fn sizers(p: &mut Pixmap, layout: &PillLayout, bypass: bool) {
    let s = layout.scale;
    for (rect, sizer) in layout.sizers.iter().flatten() {
        if let Some(bg) = rounded(*rect, 10.0 * s) {
            let on = bypass && *sizer == super::bar::Sizer::Bypass;
            fill(p, &bg, if on { ACCENT } else { Color::rgb(39, 42, 48) });
        }
        if *sizer == super::bar::Sizer::Bypass {
            continue;
        }
        let (cx, cy) = (
            rect.x as f32 + rect.width as f32 / 2.,
            rect.y as f32 + rect.height as f32 / 2.,
        );
        let r = 5.0 * s;
        let mut mark = PathBuilder::new();
        mark.move_to(cx - r, cy);
        mark.line_to(cx + r, cy);
        if *sizer == super::bar::Sizer::Grow {
            mark.move_to(cx, cy - r);
            mark.line_to(cx, cy + r);
        }
        if let Some(path) = mark.finish() {
            stroke(p, &path, INK, 1.75 * s);
        }
    }
}

impl HudPhase {
    fn label(self) -> &'static str {
        match self {
            Self::Thinking => PHASE_THINKING,
            Self::Locating => PHASE_LOCATING,
            Self::Moving => PHASE_MOVING,
            Self::Clicking => PHASE_CLICKING,
            Self::Dragging => PHASE_DRAGGING,
            Self::Scrolling => PHASE_SCROLLING,
            Self::Typing => PHASE_TYPING,
            Self::Checking => PHASE_CHECKING,
        }
    }
}

pub(super) fn breathe(base: &Pixmap, layout: &PillLayout, listening: bool, elapsed: f32) -> Pixmap {
    let mut p = base.clone();
    let s = layout.scale;
    let amplitude = 0.5 - 0.5 * (elapsed * std::f32::consts::TAU / 2.).cos();
    let color = if listening {
        ACCENT
    } else {
        Color::rgb(34, 197, 94)
    };
    if let Some(circle) = PathBuilder::from_circle(
        24. * s,
        layout.orb.y as f32 + 18. * s,
        (10. + 5. * amplitude) * s,
    ) {
        fill(&mut p, &circle, alpha(color, 0.08 + 0.17 * amplitude));
    }
    p
}

fn alpha(c: Color, opacity: f32) -> Color {
    Color::rgba(c.r(), c.g(), c.b(), (c.a() as f32 * opacity) as u8)
}

struct Marks<'a> {
    pixels: &'a mut Pixmap,
    damage: Vec<Rect>,
    scale: f32,
}

impl Marks<'_> {
    fn mark(&mut self, path: &Path, padding: f32) {
        let b = path.bounds();
        let pad = padding * self.scale + 1.;
        let x = (b.left() - pad).floor().max(0.) as i32;
        let y = (b.top() - pad).floor().max(0.) as i32;
        let right = ((b.right() + pad).ceil() as u32).min(self.pixels.width());
        let bottom = ((b.bottom() + pad).ceil() as u32).min(self.pixels.height());
        if right > x as u32 && bottom > y as u32 {
            self.damage.push(Rect {
                x,
                y,
                width: right - x as u32,
                height: bottom - y as u32,
            });
        }
    }

    fn ring(&mut self, (x, y): (f32, f32), radius: f32, opacity: f32, glow: bool) {
        let s = self.scale;
        if let Some(path) = PathBuilder::from_circle(x, y, radius * s) {
            self.mark(&path, 5.);
            if glow {
                stroke(
                    self.pixels,
                    &path,
                    alpha(GLASS_GLOW, opacity * 0.16),
                    7. * s,
                );
                stroke(
                    self.pixels,
                    &path,
                    alpha(SOFT_SHADOW, opacity * 0.18),
                    2.6 * s,
                );
                stroke(
                    self.pixels,
                    &path,
                    alpha(GLASS_LINE, opacity * 0.72),
                    1.35 * s,
                );
            } else {
                stroke(
                    self.pixels,
                    &path,
                    alpha(GLASS_GLOW, opacity * 0.26),
                    4.5 * s,
                );
                stroke(
                    self.pixels,
                    &path,
                    alpha(SOFT_SHADOW, opacity * 0.20),
                    2.4 * s,
                );
                stroke(
                    self.pixels,
                    &path,
                    alpha(GLASS_LINE, opacity * 0.90),
                    1.5 * s,
                );
            }
        }
    }

    fn target(&mut self, b: Option<Rect>, (x, y): (f32, f32), opacity: f32) {
        let s = self.scale;
        if let Some(rect) = b {
            if let Some(path) = rounded(rect, 8. * s) {
                self.mark(&path, 3.);
                fill(self.pixels, &path, alpha(GLASS_GLOW, opacity * 0.08));
                stroke(
                    self.pixels,
                    &path,
                    alpha(SOFT_SHADOW, opacity * 0.18),
                    2.6 * s,
                );
                stroke(
                    self.pixels,
                    &path,
                    alpha(GLASS_LINE, opacity * 0.85),
                    1.4 * s,
                );
            }
        } else if let Some(path) = PathBuilder::from_circle(x, y, 21.0 * s) {
            self.mark(&path, 4.);
            stroke(
                self.pixels,
                &path,
                alpha(GLASS_GLOW, opacity * 0.22),
                4. * s,
            );
            stroke(
                self.pixels,
                &path,
                alpha(SOFT_SHADOW, opacity * 0.18),
                2.4 * s,
            );
            stroke(
                self.pixels,
                &path,
                alpha(GLASS_LINE, opacity * 0.78),
                1.35 * s,
            );
        }
    }
}

impl Renderer {
    pub(super) fn cues(
        &mut self,
        pixels: &mut Pixmap,
        cues: &native::Cues,
        workspace: Rect,
        layout: &PillLayout,
    ) -> Vec<Rect> {
        let s = layout.scale;
        let point = |(x, y): (i32, i32)| {
            (
                x.saturating_sub(workspace.x) as f32 + 0.5,
                y.saturating_sub(workspace.y) as f32 + 0.5,
            )
        };
        let mut marks = Marks {
            pixels,
            damage: vec![],
            scale: s,
        };
        if let Some((target, opacity)) = cues.target {
            let b = target.bounds.map(|r| Rect {
                x: r.x.saturating_sub(workspace.x),
                y: r.y.saturating_sub(workspace.y),
                ..r
            });
            marks.target(b, point(target.point), opacity);
        }
        if let Some((from, to)) = cues.drag {
            let (x, y) = point(from);
            let (u, v) = point(to);
            let mut path = PathBuilder::new();
            path.move_to(x, y);
            path.line_to(u, v);
            if let Some(path) = path.finish() {
                marks.mark(&path, 2.);
                stroke(marks.pixels, &path, alpha(SOFT_SHADOW, 0.22), 2.4 * s);
                stroke(marks.pixels, &path, alpha(GLASS_GLOW, 0.85), 1.5 * s);
            }
            marks.ring((u, v), 8., 1., false);
        }
        if let Some((p, t)) = cues.ripple {
            marks.ring(point(p), 32. - 24. * (1. - t).powi(3), 1. - t, false);
        }
        if let Some(text) = &cues.shortcut {
            let mut badge = layout.badge(text);
            badge.x -= workspace.x;
            badge.y -= workspace.y;
            if let Some(path) = rounded(badge, 10. * s) {
                marks.mark(&path, 2.);
                fill(marks.pixels, &path, DARK);
                stroke(marks.pixels, &path, RIM, 1.5 * s);
                self.text(
                    marks.pixels,
                    badge,
                    text,
                    INK,
                    (14. * s, Weight::BOLD, Align::Center),
                    false,
                );
            }
        }
        marks.damage
    }
}

/// Keep the small patch under the cursor, including any stationary target,
/// vector or badge. Moving the pointer alone does not repaint those layers.
pub(super) fn halo(
    pixels: &mut Pixmap,
    (x, y): (i32, i32),
    workspace: Rect,
    scale: f32,
) -> Option<(Rect, Pixmap)> {
    use tiny_skia::IntRect;
    let x = x.checked_sub(workspace.x)?;
    let y = y.checked_sub(workspace.y)?;
    let radius = (19. * scale).ceil() as i32 + 1;
    let area = IntRect::from_ltrb(
        x.checked_sub(radius)?,
        y.checked_sub(radius)?,
        x.checked_add(radius + 1)?,
        y.checked_add(radius + 1)?,
    )?
    .intersect(&IntRect::from_xywh(0, 0, pixels.width(), pixels.height())?)?;
    let patch = pixels.clone_rect(area)?;
    let mut marks = Marks {
        pixels,
        damage: vec![],
        scale,
    };
    marks.ring((x as f32 + 0.5, y as f32 + 0.5), 12., 1., true);
    Some((
        Rect {
            x: area.x(),
            y: area.y(),
            width: area.width(),
            height: area.height(),
        },
        patch,
    ))
}

#[cfg(test)]
mod claude_dive_tests {
    use super::*;

    #[test]
    fn ink_and_words_are_drawn_where_they_belong() {
        let workspace = Rect {
            x: -400,
            y: 0,
            width: 800,
            height: 300,
        };
        let ink = OverlayShape::Ink {
            points: vec![[-350., 50.], [350., 50.]],
            color: [255, 106, 43, 255],
            width: 10.,
        };
        let words = OverlayShape::Words {
            bounds: Rect {
                x: -300,
                y: 120,
                width: 600,
                height: 120,
            },
            text: "HOI".into(),
            size: 90.,
            color: [250, 248, 244, 255],
            plate: true,
        };
        let scene = Scene {
            revision: 1,
            bounds: workspace,
            shapes: vec![ink, words, OverlayShape::Fresh {}],
            pill: PillState::Ready,
        };
        let canvas = Renderer::new().annotations(&scene, workspace).unwrap();
        let at = |x: i32, y: u32| {
            let c = canvas.pixel((x + 400) as u32, y).unwrap();
            (c.red(), c.green(), c.blue(), c.alpha())
        };
        assert_eq!(at(0, 50), (255, 106, 43, 255));
        assert_eq!(at(-345, 50).0, 255);
        assert_eq!(at(0, 90).3, 0);
        // The plate is dark, and somewhere in the middle there are light letters.
        assert!(at(-280, 180).3 > 200 && at(-280, 180).0 < 60);
        assert!((-120..120).any(|x| at(x, 180).0 > 220));
        if let Ok(path) = std::env::var("CLAUDE_DIVE_DRAWN") {
            canvas.save_png(path).unwrap();
        }
    }
}
