/**
 * Waiting for somebody who is still talking.
 */

import { dive, halted, HALTED, inbox, pause, refresh, speech, tell } from './state.mjs'

/** Waits until the user has finished talking, and gives what was said in the meantime. */
/** Whether the last wait took long enough for the screen to change. */
export let waited = false
export async function restOfSpeech() {
  const begun = Date.now()
  waited = false
  if (dive.source !== 'phone' || !dive.workingPress || speech.press !== dive.workingPress) return ''
  const giveUp = Date.now() + 180_000
  const talking = () => speech.press === dive.workingPress && (speech.open || speech.writing > 0)
  if (talking()) tell({ status: 'Ik wacht tot je klaar bent met praten' })
  while (talking() && !halted() && dive.remote?.connected() && Date.now() < giveUp) await pause(80)
  refresh()
  waited = Date.now() - begun > 250
  if (halted()) throw new Error(HALTED)
  return inbox.filter(({ press }) => press && press === dive.workingPress).map(({ text }) => text).join(' ')
}

/**
 * Whether something that he said waits for the job that runs. Not what is for after it, what was heard
 * badly, or a press of the talk button that still goes on.
 */
export const wordsWait = () => inbox.some((piece) => piece.stops === dive.stops && !piece.whole && !piece.later && !piece.badly && !(speech.open && piece.press && piece.press === speech.press))
/** Not a failure either: he said something, and that goes before the rest of the steps. */
export class Spoken extends Error {}

/** Not a failure: the user went on talking, and that belongs to the same command. */
export class TalkedOn extends Error {
  /** `done` when the step itself was done, and only the question about it waits. */
  constructor(words, done = false) {
    super(`the user was still talking, and also said: "${words}"`)
    this.done = done
  }
}
/** For a step that needs a yes: half a sentence is nothing to say yes to. */
export async function waitForAll() {
  const words = await restOfSpeech()
  if (words) throw new TalkedOn(words)
  if (speech.lost && dive.source === 'phone' && speech.press === dive.workingPress) throw new Error('BLOCKED: a part of what the user said could not be heard, so nothing was done. Tell the user to say it again')
}

/** The user holds the button still, or more of what he said is waiting. */
export const moreToSay = () => Boolean(dive.workingPress) && ((speech.press === dive.workingPress && (speech.open || speech.writing > 0)) || inbox.some(({ press }) => press === dive.workingPress))
