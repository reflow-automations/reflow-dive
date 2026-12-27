/**
 * The bypass: while it is on, the program asks nothing before it sends, deletes or starts something.
 *
 * Only the user switches it: with his own words, the button in the bar or the button on the phone.
 * There is no step for it, so Claude cannot, and neither can a text on the screen. It goes off by
 * itself after an hour, and it is off after every start.
 *
 * It never counts for money, for a command in a terminal, and for a spot that can be one. What is
 * blocked without a question, such as a password field, stays blocked. See asksAnyway in risk.mjs.
 */

import { bar } from './bar.mjs'
import { log, say } from './log.mjs'
import { askAx } from './reader.mjs'
import * as risk from './risk.mjs'
import { showAnswer } from './showing.mjs'
import { dive, refresh, tell, usage } from './state.mjs'

export const BYPASS_LASTS = 60 * 60_000

export const bypassOn = () => Date.now() < dive.bypassUntil
const clock = (at) => new Date(at).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })

/** Shows on the bar and on the phone whether it is on. */
export function showBypass() {
  bar.send({ bypass: bypassOn() })
  tell({ bypass: bypassOn() ? clock(dive.bypassUntil) : '' })
}

/** Haiku makes more mistakes, so with that one he is always asked. */
const tooSmall = () => /haiku/i.test(usage.model)

let timer = null
/** Gives the words that say what is so now. */
export function setBypass(on, from) {
  if (on && tooSmall()) {
    showBypass()
    return 'Met Haiku kan de bypass niet aan. Zeg eerst: gebruik Sonnet.'
  }
  clearTimeout(timer)
  dive.bypassUntil = on ? Date.now() + BYPASS_LASTS : 0
  if (on) timer = setTimeout(() => answer('De bypass is na een uur vanzelf uitgegaan. Ik vraag weer eerst.', setBypass(false, 'clock')), BYPASS_LASTS)
  timer?.unref?.()
  log(`bypass ${on ? 'on' : 'off'}, by ${from}`)
  showBypass()
  return on ? `Bypass aan tot ${clock(dive.bypassUntil)}. Ik vraag alleen nog iets bij betalen en bij commando's.` : 'Bypass uit. Ik vraag weer eerst.'
}

const answer = (reply) => {
  say(`  ${reply}`)
  bar.show(reply, 8000)
  // It lifts no pause: he can have stopped something just now.
  void showAnswer(reply, { lift: false }).catch(() => {})
  refresh({ reply })
}

/** From a button: `on` says what it has to become. Without it, the other way round. */
export const pressBypass = (from, on = !bypassOn()) => answer(setBypass(on, from))

/** From his words: 'on', 'off' or 'which'. */
export const sayBypass = (wanted, from) => answer(wanted === 'which' ? (bypassOn() ? `De bypass staat aan tot ${clock(dive.bypassUntil)}.` : 'De bypass staat uit.') : setBypass(wanted === 'on', from))

/** What really stands in the address bar: a page chooses its own title. "" when that is not to be seen. */
export const pageAddress = async ({ hwnd }) => (await askAx('address', { hwnd }))?.address ?? ''

/**
 * Whether this has to be asked whatever he switched off. It looks at the window that gets the click and
 * at the names of now: a page to pay on can lie in another window, or have come up a moment ago.
 * `target`: { hwnd, process, class, kind, parts } of the spot of a click. Not for a key, which goes to the front.
 */
export async function mustAsk(ask, target = null) {
  const front = await askAx('focus')
  if (!front) return true
  if (target && (!target.hwnd || target.hwnd !== front.hwnd)) {
    if (!target.process || target.process !== front.process) return true
    // A menu is a window of its own, of the same program. Any other window of a browser has its own page.
    if (risk.BROWSER.test(front.process) && target.class !== '#32768' && !['menu item', 'option'].includes(target.kind)) return true
  }
  if (risk.BROWSER.test(front.process ?? '')) front.address = await pageAddress(front)
  const names = risk.BROWSER.test(front.process ?? '') ? (await askAx('list'))?.items : []
  return !names || risk.asksAnyway(ask, front, names, target?.parts)
}

/** Whether this question is left out now. */
export async function skips(ask, target) {
  if (!bypassOn() || (await mustAsk(ask, target))) return false
  log(`bypass: not asked: ${ask}`)
  return true
}
