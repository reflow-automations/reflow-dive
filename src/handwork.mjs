/**
 * Drawing, dragging, hovering and holding keys: hands.exe does it, and the checks are here.
 * DeskDive keeps the last word about who has the mouse.
 */

import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { yesFirst } from './asking.mjs'
import { actsFor, doActs, Hands, heldDropNeeds, paintNeeds, pressesOf } from './hands.mjs'
import { say } from './log.mjs'
import { deskdive, rpc } from './motor.mjs'
import { askAx } from './reader.mjs'
import * as risk from './risk.mjs'
import { findByName, observe, shown, TINY } from './screen.mjs'
import { BIN } from './settings.mjs'
import { dive, halted } from './state.mjs'
import { startsSomething } from './typing.mjs'
import * as win from './windows.mjs'

let hands = null

/** Built from hands.cs the first time, and again when that has changed. */
function program() {
  const source = fileURLToPath(new URL('./hands.cs', import.meta.url))
  const built = join(BIN, 'hands.exe')
  if (!existsSync(built) || statSync(source).mtimeMs > statSync(built).mtimeMs) win.buildNameReader(source, built)
  return built
}

/** Started before it is needed: the first time costs a second. */
export function startHands() {
  try {
    hands ??= new Hands(program())
    hands.start()
  } catch (error) {
    hands = null
    say(`De extra hand start niet, dus tekenen en slepen lukt niet: ${error.message.split('\n')[0]}`)
  }
}
process.on('exit', () => hands?.child?.kill())

/** Lets go of everything at once. Called first of all when he says stop. */
export const letGo = () => void hands?.stop()

/** Does acts on the screen. `ask` goes to the user first, `over` is the window that must be there. */
export async function byHands(acts, { ask = null, where, still, over, within, target } = {}) {
  if (!hands?.child) startHands()
  if (!hands) throw new Error('drawing and dragging do not work now. Nothing was done')
  // A held Space presses the button that has the keyboard, or lands in a text.
  if (acts.some(({ hold }) => hold?.includes('Space'))) {
    const front = await askAx('focus')
    if (!front || front.role === 'AXTextArea' || risk.enterDoes(front, 'Spatie')) throw new Error('BLOCKED: Space would press or type something where the keyboard is. Nothing was done')
  }
  return doActs(hands, acts, {
    ready: async () => {
      const byMouse = ask ? await yesFirst(ask, where, still, target) : false
      // This refuses when DeskDive is paused, and from then on it watches the real mouse too.
      await deskdive('desktop_act', { action: { wait: { secs: 0, nanos: 1_000_000 } } })
      return byMouse
    },
    paused: async () => {
      const { info } = await deskdive('session_status')
      return halted() || info.state === 'paused' || info.state === 'terminated'
    },
    pause: () => rpc('deskdive/pause', {}),
    over,
    within,
  })
}

const area = ({ x, y, width, height }) => [Math.round(x), Math.round(y), Math.round(x + width), Math.round(y + height)]

/**
 * A press here must not be a click in disguise. Down and up on one button is a click, and that has
 * checks of its own. What a file or a chat is called says nothing, but a bin inside its row does.
 */
function blockPress(spots, done) {
  for (const spot of spots.filter(Boolean)) {
    const own = ['item', 'row'].includes(spot.kind) ? [] : [spot.name]
    const name = [...own, spot.inner, ...(spot.under ?? [])].find((one) => one && (risk.risky(one, 'button') || risk.costsMoney(one, 'button')))
    if (name) throw new Error(`BLOCKED: this would press "${name}". Use click_name for that. Nothing was ${done}`)
    if (spot.unnamed || (!spot.name && ['button', 'menu item'].includes(spot.kind))) throw new Error(`BLOCKED: this would press a button without a name. Click it instead. Nothing was ${done}`)
  }
}

/**
 * Draws. `part`: these are the first strokes of a step that is still being written. They stay in one
 * window, `into`, and when there is something to ask, nothing is drawn until all of it is there.
 */
async function paint(step, bounds) {
  const { part = false, into } = step.paint
  const acts = actsFor(step, bounds)
  const spots = (await askAx('spots', { at: pressesOf(acts) }))?.spots ?? pressesOf(acts).map(() => null)
  const hold = step.paint.hold ?? []
  const ask = paintNeeds(spots, { hold, shell: win.shellReason, front: hold.length ? await askAx('focus') : null })
  blockPress(spots, 'drawn')
  if (part && ask) return { info: { status: 'whole' } }
  if (into !== undefined && spots.some((spot) => spot && spot.hwnd !== into)) throw new Error('BLOCKED: this stroke starts in another window than the first one. It was not drawn')
  const over = into ?? spots[0]?.hwnd
  return { ...(await byHands(acts, { ask, over, within: area(bounds) })), into: over }
}

/** A place of a drag, on the screen: by name or by position. */
async function placeOf(spot, bounds) {
  if (spot.name) {
    const { x, y } = await findByName(spot, true)
    return { x, y }
  }
  return { x: bounds.x + spot.x * bounds.width, y: bounds.y + spot.y * bounds.height }
}

async function drag({ from, to, through = [], button, hold }, bounds) {
  const [a, b] = [await placeOf(from, bounds), await placeOf(to, bounds)]
  const [what, target] = [await askAx('at', a), await askAx('at', b)]
  if (!through.length && Math.hypot(a.x - b.x, a.y - b.y) < 6) throw new Error('BLOCKED: that is a click and no drag, so use click or click_name. Nothing was dragged')
  blockPress([what, target], 'dragged')
  if (target?.password) throw new Error('BLOCKED: that is a password field. The user has to fill that in. Nothing was dragged')
  let ask = heldDropNeeds(what, target, { shell: win.shellReason }) ?? risk.dropNeeds(what, target)
  if (!ask && (!what || !target)) ask = 'Slepen: een plek die ik niet kon controleren'
  // A file that is dropped on a program is opened by it.
  if (!ask && target.process === 'explorer' && target.kind !== '' && target.name && what.process === 'explorer' && ['item', 'row'].includes(what.kind) && /\.\w{2,5}$/.test(target.name) && (await startsSomething(target.name))) ask = `Slepen: ${what.name || '?'} op ${target.name}`
  const round = ({ x, y }) => [Math.round(x), Math.round(y)]
  const passing = through.map(([x, y]) => round({ x: bounds.x + x * bounds.width, y: bounds.y + y * bounds.height }))
  return byHands([{ drag: [round(a), ...passing, round(b)], ...(button ? { button } : {}), ...(hold ? { hold } : {}) }], { ask, over: what?.hwnd })
}

/** Any step that is for the hands, except a click and a key: those have checks of their own. */
export async function handStep(step) {
  const { info } = await observe(TINY, shown)
  if (step.paint) return paint(step, info.bounds)
  if (step.drag) return drag(step.drag, info.bounds)
  if (step.hover?.name) {
    const { x, y } = await findByName(step.hover, true)
    return byHands([{ hover: [Math.round(x), Math.round(y)], ms: 700 }])
  }
  return byHands(actsFor(step, info.bounds))
}
