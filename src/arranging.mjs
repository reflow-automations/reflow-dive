/**
 * Windows, sliders and waiting: what the reader can do by itself, without the mouse.
 */

import { yesFirst } from './asking.mjs'
import { toFraction } from './brief.mjs'
import { deskdive } from './motor.mjs'
import { click } from './pointing.mjs'
import { askAx } from './reader.mjs'
import * as risk from './risk.mjs'
import { observe, openWindows, quickLook, shown, TINY } from './screen.mjs'
import { dive, halted, HALTED, pause, plain } from './state.mjs'
import { Spoken, wordsWait } from './talking.mjs'
import * as win from './windows.mjs'

const DONE = { info: { status: 'executed' } }

/** Throws when the user has taken over. What the reader does never passes DeskDive, which knows. */
export async function notPaused() {
  const { info } = await deskdive('session_status')
  if (info.state === 'paused' || info.state === 'terminated') throw new Error('Paused: the user has control')
  return info
}

/** The window with this number in the list Claude has, or the one in front. */
async function windowOf(number) {
  if (number === undefined) return askAx('focus')
  const wanted = openWindows[number - 1]
  if (!wanted) throw new Error(`there is no window ${number} in the list`)
  return { ...wanted, hwnd: wanted.id, window: wanted.title }
}

/** Puts a window in its place, or closes it. Closing only asks the program: it can ask to save. */
export async function arrange({ window: number, to, of = null }) {
  await notPaused()
  // `of` is a window that the program looked up by itself.
  const wanted = of ? { ...of, hwnd: of.id, window: of.title } : await windowOf(number)
  if (!wanted?.hwnd) throw new Error('there is no window in front')
  if (to === 'close' || to === 'kill') {
    // Reflow Dive itself can run in such a window, and then the phone cannot reach the PC any more.
    const console = win.shellReason({ process: wanted.process ?? '', class: wanted.class ?? '' }) && !/^explorer$/i.test(wanted.process ?? '')
    const itself = /^(?:node|deskdive|names|hands|tailscale.*)$/i.test(wanted.process ?? '') || (console && /\breflow dive\b/i.test(wanted.window ?? ''))
    if (to === 'kill' && itself) throw new Error('BLOCKED: Reflow Dive needs that program itself, so it is not ended. Nothing was closed')
    if (to === 'kill') await yesFirst(`Hard afsluiten: ${wanted.app || wanted.process} (niet opgeslagen werk gaat weg${console ? ', en het is een opdrachtvenster' : ''})`)
    else if (console || /^(?:node|deskdive|tailscale.*)$/i.test(wanted.process ?? '')) await yesFirst(`Sluiten: ${wanted.app || wanted.process} (een opdrachtvenster)`)
  }
  const done = await askAx('arrange', { hwnd: String(wanted.hwnd), to })
  if (!done?.ok) throw new Error(`that did not work: ${done?.problem ?? 'the window did not answer'}`)
  if (to === 'close' && !done.gone) throw new Error('the window is still there. Perhaps it asks whether to save: look')
  if (to === 'close' || to === 'kill') dive.expected = null
  return DONE
}

/** A slider to a value, or a choice in a list. */
export async function setTo({ name, kind, to }) {
  await notPaused()
  const needs = risk.clickNeeds({ name, kind: 'button' }) ?? risk.clickNeeds({ name: String(to), kind: 'button' })
  if (needs) await yesFirst(`Kiezen: ${to} bij ${name}`)
  const done = await askAx('set', { name, kind, to: String(to) })
  if (done?.ok) return DONE
  if (!done?.bar) throw new Error(`"${name}": ${done?.problem ?? 'the program did not answer in time'}`)
  // It only listens to the mouse, so press on that part of the bar.
  const [left, top, right, bottom] = done.bar
  const flat = right - left >= bottom - top
  const at = flat ? { x: left + (right - left) * done.part, y: (top + bottom) / 2 } : { x: (left + right) / 2, y: bottom - (bottom - top) * done.part }
  const { info } = await observe(TINY, shown)
  return click({ ...toFraction(at, info), sure: true }, at)
}

/** Shows what is under the mouse when it rests there: a menu that folds out, or a tip. */
export async function hover(spot) {
  return deskdive('desktop_act', { action: { move: { target: { point: spot } } } })
}

/** Waits until something is there, is gone, or stands still. Every half second it looks. */
export async function waitFor({ name, gone, title, still, seconds = still ? 8 : 30 }) {
  const until = Date.now() + seconds * 1000
  let quiet = 0
  // An advertisement or a video never stands still. For a short wait it is enough when only a part
  // moves. A long one can be for a bar that fills up, and that is a part as well.
  const short = still && seconds <= 10
  let partly = 0
  for (;;) {
    if (halted()) throw new Error(HALTED)
    if (!dive.quick && wordsWait()) throw new Spoken('he said something')
    await notPaused()
    if (still) {
      const seen = await quickLook()
      quiet = seen?.still ? quiet + 1 : 0
      partly = seen?.still || seen?.moving < 0.3 ? partly + 1 : 0
      if (quiet >= 4 || (short && partly >= 5)) return DONE
      if (short && Date.now() > until) return DONE
    } else if (title) {
      if (plain((await askAx('focus'))?.window ?? '').includes(plain(title))) return DONE
    } else {
      const names = (await askAx('list'))?.items
      const there = names && win.matchNames(names, name ?? gone).some((item) => item.state !== 'disabled')
      // No answer from the program is not the same as nothing there.
      if (names && (gone ? !there : there)) {
        dive.expected = null
        return DONE
      }
    }
    if (Date.now() > until) throw new Error(`waited ${seconds} seconds, and ${still ? 'the picture still moves' : gone ? `"${gone}" is still there` : `"${title ?? name}" did not come`}. Look, and wait again when it needs more time`)
    await pause(still ? 400 : 500)
  }
}
