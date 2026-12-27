/**
 * What DeskDive cannot do with the mouse: draw, drag along a path, hold a key meanwhile, hover and
 * scroll sideways. The steps Claude may ask for, their positions on the screen, what the lock says
 * about them, and the line to hands.exe that does them.
 */

import { spawn } from 'node:child_process'

// -- the steps ---------------------------------------------------------------------

/**
 * For STEP in brief.mjs. `z` and `point` come from there, so this file needs nothing.
 * Points are [x,y] here: a drawing has hundreds, and {"x":..,"y":..} takes twice as long to write.
 */
export function handSteps(z, point) {
  const spot = z.array(z.number()).length(2).describe('[x,y] in the picture')
  const four = (what) => z.array(z.number()).length(4).describe(what)
  const hold = z.array(z.enum(['Ctrl', 'Shift', 'Alt', 'Space'])).min(1).max(3).optional().describe('Keys held down meanwhile')
  const thing = z.object({ name: z.string().min(1).describe('As listed'), kind: z.string().optional(), nth: z.number().int().min(1).optional() }).strict()
  const place = z.union([z.object(point).strict(), thing])
  const button = z.enum(['left', 'right', 'middle']).optional()
  return {
    hold,
    button,
    // The pen before the strokes: they are drawn while Claude still writes the rest of them.
    paint: z.object({ paint: z.object({
      button,
      hold,
      strokes: z.array(z.union([
        z.object({ curve: z.array(spot).min(2).max(80) }).strict().describe('Smooth, through these points'),
        z.object({ line: z.array(spot).min(1).max(80) }).strict().describe('Straight from point to point. One point is a dot'),
        // The same four numbers as a box. With a middle and half sizes Claude mixed the two up, and drew
        // circles as large as the screen.
        z.object({ oval: four('[left, top, right, bottom] of the box it fits in') }).strict(),
        z.object({ box: four('[left, top, right, bottom]') }).strict(),
      ])).min(1).max(60).describe('Each one is drawn without lifting the pen'),
    }) }).strict().describe('Draws INSIDE the program in front, with the mouse button down, such as in Paint. Pick the tool and the colour first'),
    drag: z.object({ drag: z.object({ from: place, to: place, through: z.array(spot).max(20).optional().describe('Spots to pass on the way'), button, hold }).strict() }).strict(),
    hover: z.object({ hover: place }).strict().describe('Puts the mouse there without clicking, for a menu or a hint that opens by itself'),
  }
}

/** Which steps go to hands.exe. The ordinary ones stay with DeskDive, which has proved itself. */
export const isForHands = (step) =>
  Boolean(step.paint || step.hover || step.drag || step.hold_ms || step.click?.hold || step.click?.button === 'middle' || step.scroll?.hold || ['left', 'right'].includes(step.scroll?.direction))

// -- positions -----------------------------------------------------------------------

function inPicture([x, y, ...rest], size) {
  if (!size) throw new Error('there is no picture to point at yet. Look first, with an empty list')
  if ((x > 0 && x < 1) || (y > 0 && y < 1)) throw new Error(`positions are pixels of the picture, which is ${size.width} by ${size.height}, and not fractions. Nothing was done`)
  if (!(x >= 0 && y >= 0 && x <= size.width && y <= size.height)) throw new Error(`${x},${y} is outside the picture, which is ${size.width} by ${size.height} pixels. Nothing was done`)
  return [x, y, ...rest]
}

/** Pixels of the picture to fractions, for toFractions in aim.mjs. Null for a step of another kind. */
export function handFractions(step, picture) {
  const at = (spot) => {
    const [x, y] = inPicture(spot, picture)
    return [Math.min(1, x / picture.width), Math.min(1, y / picture.height)]
  }
  if (step.paint) {
    const strokes = step.paint.strokes.map((stroke) => {
      if (stroke.oval) {
        const [left, top, right, bottom] = stroke.oval
        const [x, y, wide, high] = [(left + right) / 2, (top + bottom) / 2, (right - left) / 2, (bottom - top) / 2]
        if (!(wide > 0 && high > 0)) throw new Error('an oval is left, top, right, bottom, and right and bottom are the larger ones. Nothing was drawn')
        // All of it has to be in the picture, and not only its middle.
        at([x - wide, y - high])
        at([x + wide, y + high])
        return { oval: [...at([x, y]), wide / picture.width, high / picture.height] }
      }
      if (stroke.box) return { box: [...at(stroke.box.slice(0, 2)), ...at(stroke.box.slice(2))] }
      return stroke.curve ? { curve: stroke.curve.map(at) } : { line: stroke.line.map(at) }
    })
    return { paint: { ...step.paint, strokes } }
  }
  // A name is looked up when it is the turn of this step.
  const spot = (one) => {
    if (one.name) return one
    const [x, y] = at([one.x, one.y])
    return { x, y }
  }
  if (step.hover) return { hover: spot(step.hover) }
  if (step.drag) return { drag: { ...step.drag, from: spot(step.drag.from), to: spot(step.drag.to), ...(step.drag.through ? { through: step.drag.through.map(at) } : {}) } }
  return null
}

/** The strokes as points of the screen, for hands.exe. An oval is 16 points and a smooth curve. */
export function strokesOn({ strokes, button, hold }, { x, y, width, height }) {
  const on = ([fx, fy]) => [Math.round(x + Math.min(fx * width, width - 1)), Math.round(y + Math.min(fy * height, height - 1))]
  const more = { ...(button && button !== 'left' ? { button } : {}), ...(hold ? { hold } : {}) }
  return strokes.map((stroke) => {
    if (stroke.oval) {
      const [cx, cy, wide, high] = stroke.oval
      const points = Array.from({ length: 17 }, (_, i) => on([cx + wide * Math.cos((i * Math.PI) / 8), cy + high * Math.sin((i * Math.PI) / 8)]))
      return { stroke: points, curve: true, ...more }
    }
    if (stroke.box) {
      const [l, t, r, b] = stroke.box
      return { stroke: [[l, t], [r, t], [r, b], [l, b], [l, t]].map(on), ...more }
    }
    return stroke.curve ? { stroke: stroke.curve.map(on), curve: true, ...more } : { stroke: stroke.line.map(on), ...more }
  })
}

/** Any other step for the hands, on the display with these bounds. */
export function actsFor(step, bounds) {
  const on = ({ x, y }) => [Math.round(bounds.x + Math.min(x * bounds.width, bounds.width - 1)), Math.round(bounds.y + Math.min(y * bounds.height, bounds.height - 1))]
  if (step.paint) return strokesOn(step.paint, bounds)
  if (step.hover) return [{ hover: on(step.hover), ms: 700 }]
  if (step.hold_ms) return [{ keys: step.keys, ms: step.hold_ms }]
  if (step.click) return [{ click: on(step.click), button: step.click.button ?? 'left', count: step.click.count ?? 1, ...(step.click.hold ? { hold: step.click.hold } : {}) }]
  if (step.scroll) {
    // toFractions has made the amount plus for up, and leaves the word for left and right.
    const { direction, amount, hold } = step.scroll
    const sideways = direction === 'left' || direction === 'right'
    return [{ wheel: on(step.scroll), steps: sideways ? Math.abs(amount) * (direction === 'right' ? 1 : -1) : amount, ...(sideways ? { sideways } : {}), ...(hold ? { hold } : {}) }]
  }
  const { from, to, through = [], button, hold } = step.drag
  return [{ drag: [on(from), ...through.map(([x, y]) => on({ x, y })), on(to)], ...(button ? { button } : {}), ...(hold ? { hold } : {}) }]
}

/** Where a button goes down. Those are the spots the lock has to know. */
export const pressesOf = (acts) => acts.flatMap(({ stroke, drag, click }) => (stroke || drag || (click ? [click] : [])).slice(0, 1))

// -- the lock ----------------------------------------------------------------------------

/** On one of these a line begins by pressing or picking something up. */
const NOT_A_CANVAS = new Set(['button', 'link', 'menu item', 'menu', 'checkbox', 'option', 'slider', 'tab', 'item', 'row', 'header'])

/**
 * Whether a drawing may start. `spots` is what names.exe says about every place where the button goes
 * down, in order. Gives null, or the question for the user, or throws.
 *
 *   far     the user is at his phone      asked   he said yes to this window for this command already
 *   shell   shellReason of windows.mjs    front   what has the keyboard, for a key that is held
 */
export function paintNeeds(spots, { far = false, asked = false, hold = [], shell = () => null, front = null } = {}) {
  const wrong = (what) => new Error(`BLOCKED: ${what}. Nothing was drawn`)
  for (const [i, spot] of spots.entries()) {
    if (!spot) continue
    if (spot.terminal || shell({ process: spot.process ?? '', class: spot.class ?? '', control: 'x' })) throw wrong('that is a terminal, and not a place to draw')
    if (spot.unnamed) throw wrong(`stroke ${i + 1} starts on a button without a name`)
    if (NOT_A_CANVAS.has(spot.kind)) throw wrong(`stroke ${i + 1} starts on the ${spot.kind} "${(spot.name || '').slice(0, 60)}", and not on the canvas`)
    if (spot.hwnd !== undefined && spots[0]?.hwnd !== undefined && spot.hwnd !== spots[0].hwnd) throw wrong(`stroke ${i + 1} starts in another window than the first one`)
  }
  if (hold.includes('Space') && front?.role === 'AXTextArea') throw wrong('a text field has the keyboard, and Space would be typed there')
  if (spots.some((spot) => !spot)) return 'Tekenen op een plek die ik niet kon controleren'
  return far && !asked ? `Tekenen in ${spots[0]?.app || spots[0]?.process || 'dit venster'}` : null
}

const WEB = /^(?:chrome|msedge|firefox|brave|opera|opera_gx|vivaldi|arc|zen|thorium|chromium)$/i

/** What a held key adds to a click. Everything that a click needs by itself still counts. */
export const heldClickNeeds = (hold = [], there) => (hold.includes('Alt') && WEB.test(there?.process ?? '') && (there?.kind === 'link' || !there?.name) ? `Downloaden: ${there?.name || 'een plek zonder naam'}` : null)

/** On top of dropNeeds: dropping in a terminal types the name there, and in a page or a chat it uploads. */
export function heldDropNeeds(from, to, { shell = () => null } = {}) {
  if (to && (to.terminal || shell({ process: to.process ?? '', class: to.class ?? '', control: 'x' }))) throw new Error('BLOCKED: dropping something on a terminal types there. Nothing was dragged')
  return from && to && from.process !== to.process ? `Slepen: ${from.name || '?'} van ${from.process || '?'} naar ${to.process || '?'}` : null
}

/** Keys that may be held. Win, and anything that sends, runs or deletes over and over, may not. */
export function holdKeyNeeds(keys, front, chordDoes) {
  const chord = keys.map((key) => key.toLowerCase())
  if (chord.some((key) => ['win', 'windows', 'meta', 'super', 'enter', 'return', 'delete', 'del'].includes(key))) throw new Error(`BLOCKED: ${keys.join('+')} is not held down. Nothing was pressed`)
  return chordDoes(chord, front)
}

// -- the line to hands.exe -------------------------------------------------------------

const STOPPED = {
  program: 'another program moved the mouse or pressed a key meanwhile, so it stopped halfway',
  window: 'something else came under the mouse, so it stopped',
  refused: 'Windows did not take it. The screen is locked or shows a secure prompt',
  blind: 'the mouse of the user could not be watched, so it stopped',
  told: 'The user said stop',
}
/** Words for Claude. Null when the user took over: that is a pause, like any other. */
export const whyStopped = ({ stopped, about, act = 0 }) => (stopped === 'hand' ? null : `${STOPPED[stopped] ?? stopped}${about ? ` (${about})` : ''}. ${act} of the parts were done`)

/** All that hands.exe gets to know of the computer it is started on. Nothing of the user goes along. */
const BARE = { SystemRoot: 'C:\\Windows' }

/** hands.exe, started when it is needed first and again when it died. */
export class Hands {
  constructor(program, args = []) {
    Object.assign(this, { program, args, answers: new Map(), last: 0, child: null })
  }

  start() {
    if (this.child) return
    const child = spawn(this.program, this.args, { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, env: BARE })
    this.child = child
    const lost = () => {
      if (this.child !== child) return
      this.child = null
      for (const { done } of this.answers.values()) done({ stopped: 'blind', about: 'the hands stopped working' })
    }
    child.on('exit', lost)
    child.on('error', lost)
    child.stdin.on('error', () => {})
    let rest = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (data) => {
      const lines = (rest + data).split('\n')
      rest = lines.pop()
      for (const line of lines) {
        const { id, ...reply } = JSON.parse(line)
        const waiting = this.answers.get(id)
        // It says how long it is going to take, and only then the clock runs.
        if (reply.event === 'begun') waiting?.within(reply.ms + 3000)
        else waiting?.done(reply)
      }
    })
  }

  ask(cmd, more = {}, ms = 6000) {
    this.start()
    const id = ++this.last
    return new Promise((resolve) => {
      let timer
      const done = (reply) => {
        clearTimeout(timer)
        this.answers.delete(id)
        resolve(reply)
      }
      const within = (time) => {
        clearTimeout(timer)
        // Killed is safe: the guard lets go of what was down.
        timer = setTimeout(() => (this.child?.kill(), done({ stopped: 'blind', about: 'no answer in time' })), time)
      }
      this.answers.set(id, { done, within })
      within(ms)
      this.child?.stdin.write(`${JSON.stringify({ id, cmd, ...more, until: Date.now() + ms })}\n`)
    })
  }

  /** Call this first in stopAll, before anything that waits. Harmless when nothing goes on. */
  stop() {
    return this.child ? this.ask('stop', {}, 1000) : Promise.resolve({ ok: true })
  }

  quit() {
    this.child?.stdin.end()
  }
}

/**
 * Does acts with the mouse, so that DeskDive and the hands agree all the time.
 *
 *   ready    asks the user when there is a question, and brings DeskDive to "running" with a wait of a
 *            millisecond. DeskDive refuses that when it is paused, and from then on it pauses by itself
 *            when the user touches the mouse. Gives true when his hand has just been on the mouse
 *   paused   whether DeskDive is paused or stopped now, or the user said stop
 *   pause    pauses DeskDive
 */
export async function doActs(hands, acts, { ready, paused, pause, over, within } = {}) {
  const quiet = (await ready()) ? { quiet: 300 } : {}
  const armed = await hands.ask('arm', quiet)
  // First watching, then looking: whatever the user does falls in one of the two.
  if (await paused()) throw new Error('Paused: the user has control')
  const reply = armed.ok ? await hands.ask('run', { do: acts, ...(over ? { over: String(over) } : {}), ...(within ? { within } : {}), ...quiet }) : armed
  if (reply.error) throw new Error(`${reply.error}. Nothing was done`)
  if (reply.stopped === 'hand') await pause()
  if (reply.stopped) throw new Error(whyStopped(reply) ?? 'Paused: the user has control')
  if (await paused()) throw new Error('Paused: the user has control')
  return { info: { status: 'executed' }, ms: reply.ms }
}
