/**
 * The bar on the screen.
 */

import { t } from './dutch.mjs'
import { say } from './log.mjs'
import { desk } from './motor.mjs'
import { MUTED_AT_START } from './settings.mjs'
import { WINDOWS } from './windows.mjs'

/** The microphone is off. */
export let muted = MUTED_AT_START

/** Shows sound waves and a few words in the bar, so it is clear that it hears you. */
export const bar = {
  until: 0,
  send(params) {
    if (WINDOWS) desk.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'deskdive/voice', params })}\n`)
  },
  /** A few words for a while, then back to "listening". */
  show(caption, ms) {
    this.until = Date.now() + ms
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.rest(), ms)
    this.send({ caption: caption.length > 44 ? `${caption.slice(0, 43)}…` : caption })
  },
  rest() {
    this.until = 0
    this.send({ level: 0, hearing: false, caption: muted ? t('Muted', 'Microfoon uit') : t('Listening', 'Luistert') })
  },
  quiet: 0,
  /** One piece of sound: how loud it is, against the noise of the room. */
  sound(level, floor, hearing) {
    if (this.until && Date.now() > this.until) this.rest()
    const loud = Math.min(1, Math.max(0, Math.log2(level / Math.max(floor * 1.5, 120)) / 5))
    // A flat line does not have to be drawn again and again.
    this.quiet = loud > 0 || hearing ? 0 : this.quiet + 1
    if (this.quiet <= 20) this.send({ level: loud, hearing })
  },
}

/** Turns the microphone of this computer on or off. */
export function setMuted(on) {
  muted = on
  bar.rest()
  say(muted ? t('Muted', 'Microfoon uit') : t('Listening', 'Luistert'))
}
