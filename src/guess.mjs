/**
 * Thinking while he breathes. After a short pause the quick listener has the words, and Claude gets
 * them at once. The program still waits as long as always to be sure that the sentence is over, and
 * until then nothing is done and nothing is said. So the thinking falls in a time that was lost.
 *
 * What keeps it safe:
 *   - Only a plain command for Claude, while nothing runs and nothing is asked. A yes, a no, a stop
 *     and everything that the program does itself goes the ordinary way.
 *   - The turn of Claude carries its own verdict: certain() in claude.mjs. The hands and the answer wait
 *     for it. It is yes when the large listener has the same words, of the same recording, at the end
 *     of the sentence. Else Claude is broken off, and it was as if nothing was said yet.
 */

import { review } from './asking.mjs'
import { muted } from './bar.mjs'
import { handed, turn } from './claude.mjs'
import { aboutNow, interruptClaude, plainForClaude, send } from './commands.mjs'
import { log } from './log.mjs'
import { deskdive } from './motor.mjs'
import { harmless, quickSteps } from './quick.mjs'
import * as risk from './risk.mjs'
import { namesNow } from './screen.mjs'
import { BADLY, direct, dive, inbox, news, newsForNow, refresh, speech, story } from './state.mjs'
import { WINDOWS } from './windows.mjs'
import { isStop } from './words.mjs'

/** What the quick listener heard, and that is certain enough to do at once: a stop, or something harmless. */
export function doesAtOnce(text, sure) {
  if (!(sure > BADLY)) return false
  if (dive.busy) return isStop(text)
  if (review !== null || dive.draft?.asked || dive.lastReply.endsWith('?')) return false
  const steps = quickSteps(text, aboutNow())
  // A name that stands on the screen exactly like that was not heard wrong. What sends or deletes waits, and
  // so does "Nieuw" while "Nieuw bericht" is there too: he can be in the middle of it.
  const longer = ({ click_name: { name } }) => namesNow.some((other) => other.name.toLowerCase().startsWith(`${name.toLowerCase()} `))
  const named = (step) => step.click_name && !longer(step) && risk.clickNeeds({ name: step.click_name.name, kind: step.click_name.kind }) === null
  return Boolean(steps) && steps.every((step) => (step.click_name ? named(step) : harmless([step], text)))
}

/** The command that Claude has already, and that is not certain yet. */
let now = null
/** The last few, true when it was right. When too many are wrong it costs more than it brings. */
const luck = []
let restsUntil = 0
/** Longer than any sentence end. Whatever goes wrong, Claude never waits for ever. */
const LOST = 8000

export const guessing = () => now !== null

/** Nothing runs, nothing is asked, and nothing is left over from before that his words could be about. */
const quiet = () => WINDOWS && !now && !turn && !dive.busy && !inbox.length && review === null && !dive.draft && !dive.stoppedJob && !dive.missed && !(dive.job && !dive.job.ended) && !dive.lastReply.endsWith('?') && !story.reported && !speech.open && Date.now() > restsUntil

/**
 * The words of a short pause, or of the phone when he let go of the button and the large listener is
 * still at it. `key` is the recording they are from, and `still` says whether that one still goes on.
 */
export async function offer(text, { key, saidAt, ended, sure, from = 'pc', press = '', stops = dive.stops, still = () => true }) {
  const may = () => quiet() && still() && dive.stops === stops && !(from === 'pc' && muted)
  if (!(sure >= BADLY) || !may() || !plainForClaude(text)) return false
  const { info } = await deskdive('session_status').catch(() => ({ info: {} }))
  if (!info.state || ['paused', 'terminated', 'reviewing'].includes(info.state) || !may()) return false
  let decide
  const verdict = new Promise((resolve) => (decide = resolve))
  const entry = story.heard(text, from, ended)
  const { lastQuick, source, working, workingPress, typed, mayLift } = dive
  const mine = { key, text, from, entry, verdict, decide, stops, dead: false, took: null, was: { lastQuick, source, working, workingPress, typed, mayLift } }
  now = mine
  mine.alarm = setTimeout(() => now === mine && void drop('no end came'), LOST)
  dive.mayLift = info.generation_id ?? -1
  send({ text, from, tried: true, stops, press, entry, saidAt, ended, spoken: true, badly: false, guess: mine })
  return true
}

/** Only a point or a comma between words is left out: "-5", "€ 50", "3,5", "A-B" and "bol.com" stay what they are. */
const bare = (text) => text.normalize('NFC').toLowerCase().replace(/[.,!;:…]+(?=\s|$)/g, '').replace(/\s+/g, ' ').trim()
/** Something of it can be typed for him, and there every point and capital counts. */
const WRITES = /\b(?:typ|type|typen|schrijf|stuur|zeg|app|mail|vertel|antwoord|reageer|bericht|berichtje|mailtje|noteer|vul|noem|hernoem|dicteer|veld|titel|naam|tekst|woord|regel|kop|zet\b.*\b(?:in|neer|bij|onder|boven|achter))\b/i
/** The two listeners do not agree on how to write the first word of "klik op ...". */
const verb = (text) => text.replace(/^click\b/i, 'Klik')
export const sameWords = (first, second) => sameText(verb(first), verb(second))
const sameText = (one, other) => (WRITES.test(other) ? one.normalize('NFC').trim() === other.normalize('NFC').trim() : bare(one) === bare(other))

/** The sentence is over. True when it is what Claude has: then it may go on. */
export async function settle(text, { key, from, sure }) {
  if (!now) return false
  const mine = now
  const same = key !== undefined && mine.key === key && mine.from === from && sameWords(text, mine.text)
  if (!same || !(sure >= BADLY) || dive.stops !== mine.stops || review !== null || dive.draft) {
    await drop(same ? 'it is not certain any more' : 'he said something else')
    return false
  }
  end(true)
  story.mark('sure')
  mine.decide(true)
  return true
}

function end(right) {
  clearTimeout(now.alarm)
  now = null
  luck.push(right)
  luck.splice(0, luck.length - 12)
  if (luck.length >= 6 && luck.filter((one) => !one).length > luck.length / 3) {
    restsUntil = Date.now() + 10 * 60_000
    luck.length = 0
    log('beginning early was wrong too often, so it waits for ten minutes')
  }
}

/** Nothing of it was done, so everything is as it was before. */
function undo(mine) {
  end(false)
  mine.dead = true
  mine.entry.dropped = true
  if (story.now === mine.entry) story.now = null
  const waits = inbox.findIndex(({ guess }) => guess === mine)
  if (waits >= 0) inbox.splice(waits, 1)
  // What Claude was told with it belongs to the next one.
  if (mine.took) {
    news.unshift(...mine.took.news)
    direct.unshift(...mine.took.direct)
  }
  Object.assign(dive, mine.was)
  mine.decide(false)
}

/** He goes on talking, or it was something else. Nobody has to hear about it. `from`: only one of that place. */
export async function drop(why, from = now?.from) {
  if (!now || now.from !== from) return
  const mine = now
  undo(mine)
  log(`begun early for nothing: ${why}`)
  refresh()
  if (!handed) return
  newsForNow('The message before this one was only the beginning of what he says now, and may be heard wrong. Nothing of it was done. Only this one counts')
  await interruptClaude({ broken: true })
}

/** A stop ends it as well, and does the rest itself. True when there was something. */
export function cancel() {
  if (!now) return false
  undo(now)
  return true
}
