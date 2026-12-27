/**
 * Drawings and answers on top of the screen.
 */

import { Canvas } from './drawings.mjs'
import { deskdive, rest } from './motor.mjs'
import { findByName, observe, shown, TINY } from './screen.mjs'
import { dive, pause, tell } from './state.mjs'
import * as win from './windows.mjs'
import { WINDOWS } from './windows.mjs'

/** Everything that is drawn, and the run of DeskDive it belongs to: a pause wipes the screen. */
export const canvas = new Canvas()
let drawnDuring = null
/** One change to the screen at a time, so the phone never shows something else than the screen. */
let drawing = Promise.resolve()

const THICKNESS = { thin: 3, normal: 6, thick: 12 }

const present = (part) => deskdive('overlay_annotate', { shapes: canvas.empty ? [] : [{ fresh: {} }, ...canvas.shapes(part)] })

/** The run DeskDive is in now. */
const runNow = async () => (await deskdive('session_status').catch(() => null))?.info.generation_id ?? null
/** While something is being drawn, nobody else may judge what is on the screen. */
let atWork = 0

/** Puts the drawings on the screen. A new line is drawn bit by bit, so the eye follows it. */
function showDrawings(bitByBit = false) {
  atWork++
  const work = drawing.then(async () => {
    drawnDuring = await runNow()
    if (bitByBit) for (const part of [0.15, 0.35, 0.55, 0.75, 0.9]) await present(part)
    await present(1)
    // A pause in the meantime wiped it, and then it was not done.
    if (drawnDuring !== null && (await runNow()) !== drawnDuring) {
      canvas.clear()
      canvas.say(null)
      tell({ drawn: false })
      throw new Error('the user took over while it was being drawn, so it is not on the screen')
    }
    tell({ drawn: canvas.items.length > 0 })
    return { info: { status: 'executed' } }
  }).finally(() => atWork--)
  drawing = work.catch(() => {})
  return work
}

/** Draws on the display Claude was last shown. */
export async function draw(step) {
  await checkDrawn()
  const before = canvas.keep()
  try {
    return await drawStep(step)
  } catch (error) {
    // What DeskDive refused must not stand in the way of the next drawing.
    if (canvas.items.length) {
      canvas.back(before)
      await showDrawings().catch(() => {
        canvas.clear()
        tell({ drawn: false })
      })
    }
    throw error
  }
}

async function drawStep(step) {
  if (step.clear_drawings) {
    canvas.clear()
    return showDrawings()
  }
  const { info } = await observe(TINY, shown)
  const { bounds } = info
  const whole = { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height }
  const onScreen = ({ x, y }) => [bounds.x + x * bounds.width, bounds.y + y * bounds.height]
  if (step.change_drawing) {
    const { to, ...change } = step.change_drawing
    canvas.change({ ...change, to: to && onScreen(to) }, whole)
    return showDrawings()
  }
  if (step.text) {
    const { x, y, ...text } = step.text
    canvas.add({ kind: 'text', ...text, points: [onScreen({ x, y })] }, whole)
    return showDrawings()
  }
  if (step.mark) {
    const { shape = 'circle', color, ...wanted } = step.mark
    const { x, y, width = 60, height = 60, name } = await findByName(wanted, true)
    const display = win.displayOf(info.monitors, { bounds: { x, y, width: 0, height: 0 } }).bounds
    const box = (dx, dy) => [[x - width / 2 - dx, y - height / 2 - dy], [x + width / 2 + dx, y + height / 2 + dy]]
    const points = {
      circle: () => box(width * 0.12 + 14, height * 0.25 + 12),
      box: () => box(9, 8),
      underline: () => [[x - width / 2, y + height / 2 + 4], [x + width / 2, y + height / 2 + 4]],
      highlight: () => [[x - width / 2 + height / 2, y], [x + width / 2 - height / 2, y]],
      // From the side with the most room.
      arrow: () => {
        const side = x < display.x + display.width / 2 ? 1 : -1
        const down = y < display.y + display.height / 2 ? 1 : -1
        return [[x + side * (width / 2 + 190), y + down * (height / 2 + 120)], [x + side * (width / 2 + 10), y + down * height * 0.3]]
      },
    }[shape]()
    canvas.add({ kind: shape, points, about: name, ...(color ? { color } : shape === 'highlight' ? { color: 'yellow' } : {}), ...(shape === 'highlight' ? { width: Math.max(10, Math.min(300, height)) } : {}) }, display)
    return showDrawings(true)
  }
  const [kind, { points, from, to, radius, radius_y: tall = radius, thickness = 'normal', zoomed, color, ...middle }] = Object.entries(step)[0]
  if (zoomed && !dive.closeUp) throw new Error('there is no close-up to draw in')
  const near = dive.closeUp
  const at = zoomed ? ({ x, y }) => [near.x + x * near.width, near.y + y * near.height] : onScreen
  const high = zoomed ? near.height : bounds.height
  const item = { kind, width: THICKNESS[thickness], ...(color ? { color } : kind === 'highlight' ? { color: 'yellow' } : {}) }
  if (points) item.points = points.map(at)
  else if (kind === 'circle') {
    const [x, y] = at(middle)
    item.points = [[x - radius * high, y - tall * high], [x + radius * high, y + tall * high]]
  } else if (kind === 'highlight') {
    // One broad stroke through the middle, as wide as the thing is high.
    const [[x1, y1], [x2, y2]] = [at(from), at(to)]
    item.width = Math.max(10, Math.min(300, Math.abs(y2 - y1)))
    const [left, right] = [Math.min(x1, x2) + item.width / 2, Math.max(x1, x2) - item.width / 2]
    item.points = [[Math.min(left, right), (y1 + y2) / 2], [Math.max(left, right) + 0.1, (y1 + y2) / 2]]
  } else item.points = [at(from), at(to)]
  canvas.add(item, whole)
  return showDrawings(true)
}

/** Wipes the screen, also while something else is going on. */
export async function wipe() {
  dive.wipeLater = false
  canvas.clear()
  // While it is paused DeskDive refuses this, and then there is nothing on the screen any more.
  await showDrawings().catch(() => tell({ drawn: false }))
}

/**
 * What is on the screen now. DeskDive wipes everything when it is paused or stopped. It answers
 * one thing at a time, so during a long step this does not wait for it, and never asks twice:
 * a pile of questions would keep a stop from getting through.
 */
let asked = null
export function checkDrawn() {
  if (canvas.empty || atWork) return Promise.resolve()
  asked ??= runNow()
    .then((now) => {
      if (atWork || now === null || drawnDuring === null || now === drawnDuring || canvas.empty) return
      canvas.clear()
      canvas.say(null)
      tell({ drawn: false })
    })
    .finally(() => (asked = null))
  return asked
}
export async function drawnNow() {
  if (!canvas.items.length) return []
  await Promise.race([checkDrawn(), pause(150)])
  // The phone has the answer in words already.
  return canvas.shapes(1, false)
}

/**
 * The bar holds 44 characters. A longer answer stands low on the screen until it has been read,
 * and a question until it has its answer. The next command takes it away.
 */
let answerTimer = null
export async function showAnswer(text, { lift = true } = {}) {
  if (!WINDOWS || dive.source !== 'pc' || text.length <= 44) return
  // He moved the mouse while Claude was still writing. The job is over, so that pause is too.
  if ((await deskdive('session_status')).info.state === 'paused') {
    if (!lift) return
    await deskdive('session_resume')
  }
  const { info } = await observe(TINY, shown)
  canvas.say(text.length > 700 ? `${text.slice(0, 699)}…` : text, info.bounds)
  clearTimeout(answerTimer)
  answerTimer = setTimeout(hideAnswer, text.endsWith('?') ? 300_000 : 4000 + 60 * text.length)
  await showDrawings()
  await rest()
}
/** Shows a text on the screen in the middle of a job, such as the whole command that a yes is for. */
export async function showOnScreen(text) {
  if (!WINDOWS || dive.source !== 'pc') return
  const { info } = await observe(TINY, shown)
  canvas.say(text, info.bounds)
  clearTimeout(answerTimer)
  await showDrawings()
}
export function hideAnswer() {
  clearTimeout(answerTimer)
  if (!canvas.answer) return
  canvas.say(null)
  void showDrawings().catch(() => {})
}
