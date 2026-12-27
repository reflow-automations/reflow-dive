/**
 * The hands begin while Claude still writes. Claude gives its steps in one list, and the first of
 * them is there long before the last: a drawing waited eight to twenty seconds for its first line.
 *
 * What keeps it safe:
 *   - A step only runs when all of it is there, and when the tool itself would take it.
 *   - The order stays, with the same checks and the same questions for each step.
 *   - What cannot be taken back waits until the whole list is there.
 *   - A step never runs twice. When a message is cut off and comes again, the new one goes on
 *     where the old one was, or it is told what was done already.
 *   - Only the call of the tool gives an answer, as always.
 */

import { checkOrder, toFractions } from './aim.mjs'
import { refuse, review } from './asking.mjs'
import { big } from './bigjob.mjs'
import { STEP } from './brief.mjs'
import { bypassOn } from './bypass.mjs'
import { handed, turnStops } from './claude.mjs'
import { log } from './log.mjs'
import * as risk from './risk.mjs'
import { currentScreen, describe, sight } from './screen.mjs'
import { dive, news, pause, story } from './state.mjs'
import { runSteps } from './steps.mjs'
import { WINDOWS } from './windows.mjs'

/**
 * Takes the steps out of a call that is still being written: `{"steps":[{...},{...`. A drawing is one
 * step with many strokes, so those come out one by one, before the step itself.
 */
export class StepReader {
  #text = ''
  #at = 0
  #inString = false
  #escaped = false
  #opened = 0
  /** Where we are: { from, name, last }. `name` is the key it belongs to, `last` the last string in it. */
  #open = []

  /** Gives what became whole with this piece: { step } or { stroke, pen }. */
  push(piece) {
    this.#text += piece
    const whole = []
    const cut = (from, to) => JSON.parse(this.#text.slice(from, to))
    for (; this.#at < this.#text.length; this.#at++) {
      const sign = this.#text[this.#at]
      const here = this.#open.at(-1)
      if (this.#inString) {
        if (this.#escaped) this.#escaped = false
        else if (sign === '\\') this.#escaped = true
        else if (sign === '"') {
          this.#inString = false
          if (here) Object.assign(here, { last: this.#text.slice(this.#opened + 1, this.#at), lastAt: this.#opened })
        }
      } else if (sign === '"') {
        this.#inString = true
        this.#opened = this.#at
      } else if (sign === '{' || sign === '[') {
        this.#open.push({ from: this.#at, name: here && this.#text[here.from] === '{' ? here.last : '', keyAt: here?.lastAt })
      } else if (sign === '}' || sign === ']') {
        this.#open.pop()
        const path = this.#open.map(({ name }) => name).join('/')
        if (sign !== '}') continue
        if (path === '/steps') whole.push({ step: cut(here.from, this.#at + 1) })
        else if (path === '/steps//paint/strokes') {
          const [, , , drawing, strokes] = this.#open
          whole.push({ stroke: cut(here.from, this.#at + 1), pen: JSON.parse(`${this.#text.slice(drawing.from, strokes.keyAt).replace(/,\s*$/, '')}}`) })
        }
      }
    }
    return whole
  }
}

/** Something that can still grow. Whoever waits for more of it looks again when it did, or after a stop. */
class Growing {
  /** All of it is there. */
  closed = false
  /** The rest never comes: the message was cut off. */
  dropped = false
  #wakes = []

  wake() {
    for (const wake of this.#wakes.splice(0)) wake()
  }
  drop() {
    this.dropped = true
    this.wake()
  }
  async until(enough, halted) {
    while (!enough() && !this.closed && !this.dropped && !halted()) await Promise.race([new Promise((wake) => this.#wakes.push(wake)), pause(50)])
  }
  /** Waits until all of it is there. False when that never happens. */
  async whole(halted) {
    await this.until(() => false, halted)
    return this.closed
  }
}

/** The strokes of a drawing that is still being written. */
export class Strokes extends Growing {
  strokes = []
  raw = []
  /** How many were drawn. */
  drawn = 0
  /** Why the rest of them cannot be drawn. */
  error = null
  /** The window that they are in. */
  into = undefined
  /** Some of the next ones can be on the paper: it broke off while they were drawn. */
  unsure = false
  constructor(pen) {
    super()
    this.pen = pen
  }
  add(strokes, raw) {
    this.strokes.push(...strokes)
    this.raw.push(...raw)
    this.wake()
  }
  close() {
    this.closed = true
    this.wake()
  }
  /** The ones that were not drawn yet. Waits for them. Empty when there are no more. */
  async more(halted) {
    await this.until(() => this.strokes.length > this.drawn, halted)
    return this.dropped || this.error || halted() ? [] : this.strokes.slice(this.drawn)
  }
}

/** A list of steps that can still grow while it runs. */
export class StepList extends Growing {
  steps = []
  /** The same steps as Claude gave them, for when it gets them back. */
  raw = []
  /** The drawings that came in stroke by stroke, by the number of their step. */
  drawings = []
  /** One of its steps went wrong. */
  failed = false
  /** What was read, and what the screen was like before the last step. For when another message goes on with it. */
  seen = { read: [], before: null, landed: null }
  /** Why the step after the last one is refused. */
  error = null
  last = false
  /** How many were done. Also those of a message before this one, that was cut off. */
  done = 0

  static of(steps, raw = steps, { last = false, done = 0 } = {}) {
    return Object.assign(new StepList(), { steps, raw, last, done, closed: true })
  }

  add(step, raw) {
    this.steps.push(step)
    this.raw.push(raw)
    this.wake()
  }
  /** The whole list, once it is there. `error` when a step of the rest cannot be used. */
  close({ steps, raw, last = false, error = null }) {
    Object.assign(this, { steps, raw, last, error, closed: true })
    this.wake()
  }
  drop() {
    for (const drawing of this.drawings) drawing?.drop()
    super.drop()
  }

  /** The step with this number, or undefined when there is none. Waits for it. A drawing comes with its first stroke. */
  async at(number, halted) {
    await this.until(() => this.steps[number] || this.drawings[number], halted)
    if (this.dropped) return undefined
    if (this.drawings[number]) return { paint: this.drawings[number].pen, grows: this.drawings[number] }
    const step = this.steps[number]
    if (!step) {
      if (this.closed && this.error && number < this.raw.length) throw this.error
      return undefined
    }
    if (!isFinal(step)) return step
    if (!(await this.whole(halted))) return undefined
    // Something after it is wrong, and this cannot be taken back. Then Claude looks at all of it first.
    if (this.error) throw this.error
    return step
  }
  /** The last step that does something, or null while nobody knows. */
  get final() {
    return this.closed ? this.steps.findLastIndex((one) => !one.wait_ms) : null
  }
}

/** Keys that only move, look or select. Any other one waits for the whole list: an arrow or End moves a slider. */
const SAFE_KEYS = /^(?:(?:shift\+)?tab|escape|ctrl\+(?:a|f|k|l|n|t|tab|shift\+tab))$/

/** What sends, deletes, closes or starts something is not done from half a message. */
export function isFinal(step) {
  if (step.run_command !== undefined || step.open_file !== undefined || step.type !== undefined || step.drag || step.set) return true
  if (step.keys) return Boolean(step.times || step.hold_ms) || !SAFE_KEYS.test(step.keys.map((key) => key.toLowerCase()).join('+'))
  if (step.arrange) return ['close', 'kill'].includes(step.arrange.to)
  if (step.click_name && risk.clickNeeds({ name: step.click_name.name, kind: step.click_name.kind ?? 'button' }) !== null) return true
  // Nobody knows yet what is really there. A question comes by itself, but not while the bypass is on.
  return bypassOn() && Boolean(step.click || step.click_name || (step.open_url && risk.linkNeeds(step.open_url)))
}

/** The call that is being written, and what runs of it: { id, index, reader, list, run }. */
let now = null
/** The next call in this message may start ahead. Only the first one does. */
let first = false
/** The calls that the tool has had. What still comes in of their words is late. */
const had = new Set()
/** The calls that the tool gets next, in order. Claude Code says so just before that. */
const coming = []
/**
 * Until when a call is one that Claude wrote together with the one that just got "look first". The next
 * call of the same message comes at once, and a new message takes far longer than this.
 */
let looksFirst = 0
const TOGETHER = 300
/** A list of a message that was cut off, and what still runs of it. */
let cutOff = null

export function callComes(id) {
  coming.push(id)
}
/** The call that the tool has now. Ask this first of all, also when nothing is done with it. */
export function callIsHere() {
  // One that Claude Code refused was announced as well, and never came here.
  const id = coming.splice(0).at(-1)
  if (id) had.add(id)
  return id
}
/** Something of this call runs already, so it was looked at whether it may. */
export const running = (id) => Boolean(now?.run) && now.id === id

/** Nothing may run ahead when the tool would refuse the whole list, or somebody has to look first. */
const mayStart = (id) => WINDOWS && handed && dive.stops === turnStops && !dive.talkedOn && !dive.inVain && !big()?.over() && !cutOff && !had.has(id)

/** A piece of what Claude writes, straight from the line. */
export function hear(event) {
  if (event.type === 'message_start') {
    story.mark('answers')
    cut()
    looksFirst = 0
    first = true
  } else if (event.type === 'content_block_start' && event.content_block.type === 'tool_use' && event.content_block.name === 'mcp__mac__do' && first) {
    first = false
    const { id } = event.content_block
    if (mayStart(id)) now = { id, index: event.index, reader: new StepReader(), picture: sight, near: dive.closeUp?.picture, list: null, run: null }
  } else if (event.type === 'content_block_delta' && event.index === now?.index && event.delta.type === 'input_json_delta') {
    // Words that make no sense yet: then the call itself decides.
    try {
      for (const { step, stroke, pen } of now.reader.push(event.delta.partial_json)) {
        if (stroke) takeStroke(stroke, pen)
        else take(step)
      }
    } catch {
      now.stuck = true
    }
  }
}

/** Checks a step as the tool does. Null when it is not one: then the call itself decides. */
function checked(raw) {
  if (now.stuck || dive.stops !== turnStops) return null
  const { success, data } = STEP.safeParse(raw)
  if (!success) {
    now.stuck = true
    return null
  }
  // Throws when this step cannot follow the others, or is beside the picture.
  checkOrder([...(now.list?.raw ?? []), data])
  return { step: toFractions(data, now.picture, now.near), raw: data }
}

function begin() {
  story.mark('written')
  if (now.run) return
  now.run = runSteps({ list: now.list })
  now.run.catch(() => {})
}

function take(raw) {
  const one = checked(raw)
  if (!one) return
  now.list ??= new StepList()
  const { list } = now
  // All its strokes are there already, and some of them are on the paper. The pen can only be another one
  // when it was written after them. Then nothing more is done, and Claude has to look.
  const drawing = list.drawings[list.steps.length]
  if (drawing && !goesOn(drawing, one.raw)) return void (now.stuck = true)
  drawing?.close()
  list.add(one.step, one.raw)
  begin()
}

function takeStroke(stroke, pen) {
  const one = checked({ paint: { ...pen, strokes: [stroke] } })
  if (!one) return
  now.list ??= new StepList()
  const { list } = now
  const { strokes, ...known } = one.step.paint
  const drawing = (list.drawings[list.steps.length] ??= new Strokes(known))
  drawing.add(one.step.paint.strokes, one.raw.paint.strokes)
  list.wake()
  begin()
}

/** The message ended without its call. What runs of it finishes the step it is at. */
function cut() {
  if (now?.run) {
    now.list.drop()
    cutOff = { list: now.list, run: now.run }
    log(`cut off after ${now.list.done} steps that ran ahead`)
  }
  now = null
}

/** The turn is over, so nothing of it counts any more. */
export async function forget() {
  cut()
  const left = cutOff
  cutOff = null
  looksFirst = 0
  coming.length = 0
  had.clear()
  if (!left) return
  // Nobody asks for it any more. An open question would take his next "ja" for itself.
  if (review !== null) await refuse()
  await Promise.race([left.run.catch(() => {}), pause(3000)])
  const { all } = doneOf(left.list)
  if (all.length) news.push(`These steps were done, from a call of yours that never came: ${JSON.stringify(all).slice(0, 1500)}`)
}

/** The steps of this list from number `from` on, as far as they can be used, and why the next one cannot. */
function rest(raw, from, picture, near) {
  const steps = []
  try {
    for (let i = from; i < raw.length; i++) {
      checkOrder(raw.slice(0, i + 1))
      steps.push(toFractions(raw[i], picture, near))
    }
    return { steps, error: null }
  } catch (error) {
    // The steps before it are done, so "nothing" would be wrong.
    return { steps, error: new Error(error.message.replace(/Nothing was (?:done|clicked|drawn)/, 'That step was not done')) }
  }
}

const same = (some, all) => JSON.stringify(some) === JSON.stringify(all.slice(0, some.length))
/** Whether this drawing goes on with the strokes that are there, and with the same pen. */
const goesOn = (drawing, step) => Boolean(step?.paint) && JSON.stringify([step.paint.button, step.paint.hold]) === JSON.stringify([drawing.pen.button, drawing.pen.hold]) && same(drawing.raw, step.paint.strokes)

/** What was done of a list that was cut off, as steps. The strokes of half a drawing too. */
function doneOf({ raw, done, drawings }) {
  const half = drawings[done]?.drawn ? drawings[done] : null
  return { whole: raw.slice(0, done), half, all: [...raw.slice(0, done), ...(half ? [{ paint: { ...half.pen, strokes: half.raw.slice(0, half.drawn) } }] : [])] }
}

/** The tool gets its call: does the rest, and gives the answer to all of it. */
export async function perform(id, raw, last) {
  if (Date.now() < looksFirst) return { content: [{ type: 'text', text: `0 of ${raw.length} steps done: this call was written together with the one before it. Look at the answer to that one first.` }], proven: false }
  const mine = now
  // Another call than the one that was heard, or one that nobody announced.
  if (mine && mine.id !== id) cut()
  now = null
  const picture = mine?.picture ?? sight
  const near = mine ? mine.near : dive.closeUp?.picture
  if (cutOff) {
    const { list, run } = cutOff
    cutOff = null
    await run.catch(() => {})
    const { whole, half, all } = doneOf(list)
    // Something of it can be done halfway, and doing it again could do it twice.
    if (list.failed || list.drawings[list.done]?.unsure) return notAgain(all, raw, true)
    if (half) half.raw.length = half.drawn
    if (!same(whole, raw) || (half && !goesOn(half, raw[whole.length]))) return notAgain(all, raw)
    if (all.length) {
      const { steps, error } = rest(raw, whole.length, picture, near)
      const next = Object.assign(StepList.of([...list.steps.slice(0, whole.length), ...steps], raw, { last, done: whole.length }), { error, seen: list.seen })
      // Only the strokes that are not on the paper yet.
      if (half && steps.length) {
        next.drawings[whole.length] = Object.assign(new Strokes(half.pen), { strokes: steps[0].paint.strokes, raw: raw[whole.length].paint.strokes, drawn: half.drawn, into: half.into, closed: true })
      }
      return runSteps({ list: next })
    }
  }
  if (!mine?.run || mine.id !== id) return runSteps({ steps: checkOrder(raw).map((step) => toFractions(step, picture, near)), raw, last })
  const { list, run } = mine
  const number = list.raw.length
  const open = list.drawings[number]
  if (!same(list.raw, raw) || (open && !goesOn(open, raw[number]))) {
    list.drop()
    await run.catch(() => {})
    return notAgain(doneOf(list).all, raw, list.failed || list.drawings[list.done]?.unsure)
  }
  const { steps, error } = rest(raw, list.raw.length, picture, near)
  if (open && steps.length) open.add(steps[0].paint.strokes.slice(open.strokes.length), raw[number].paint.strokes.slice(open.raw.length))
  else if (open) open.error = error
  open?.close()
  list.close({ steps: [...list.steps, ...steps], raw, last, error })
  return run
}

/** Steps of another list ran already. So this one does not run: Claude has to look first. */
async function notAgain(did, raw, unsure = false) {
  log(`${did.length} steps of a message that was cut off had run, and the next one is different`)
  looksFirst = Infinity
  const screen = await currentScreen().finally(() => (looksFirst = Date.now() + TOGETHER))
  return { content: [{ type: 'text', text: `0 of ${raw.length} steps done, because these were done already, from a message of yours that was cut off: ${JSON.stringify(did)}.${unsure ? ' The step after those broke off, and a part of it can be done as well.' : ''} Look what is there now, and do only what is left. ${describe(screen)}` }, screen.image], proven: false }
}
