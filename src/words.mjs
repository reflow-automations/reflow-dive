/**
 * What a few words mean: stop, yes and go on. The Dutch ones are in dutch.mjs.
 */

import * as dutch from './dutch.mjs'
import { plain } from './state.mjs'
import { WINDOWS } from './windows.mjs'

/** A bare stop or pause interrupts whatever is running. "Go" picks it up again. */
const STOP = /^(?:(?:ok|okay|no|claude|please|just)[\s,]+)*(?:stop|pause|cancel|wait|hold on|hold it|hold up|enough|never ?mind)(?:\s+(?:that|it|this|there|now|please|for a (?:second|minute|moment)|a (?:second|minute|moment)))*(?:[\s,.!?]+(?:stop|pause|cancel|wait|hold on|hold it|hold up|enough|never ?mind)(?:\s+(?:that|it|this|there|now|please|for a (?:second|minute|moment)|a (?:second|minute|moment)))*)*[\s,.!?]*$/i

/**
 * Whether the user is approving what is waiting: "yes", "yeah", "just send it", "do it",
 * "I confirm", "it's fine", "sounds good", "go for it", "can you send what you just typed".
 * Every word has to fit, so "don't send it", "it's not fine", "yes but change the date" and
 * "send it to Bob" are not approvals. A soft word alone ("ok", "fine", "good") does not
 * count in a question, so "is that ok?" is not one. Only asked while something is waiting.
 */
const APPROVING = new Set(
  'yes yeah yep yup yea yess ya yah yeh aye affirmative absolutely definitely certainly send confirm confirmed approve approved allow allowed accept accepted agree agreed granted submit return enter'.split(' ').concat(dutch.APPROVING),
)
/** Words that mean yes on their own, but not when asked as a question. */
const SOFT_APPROVING = new Set('ok okay alright sure fine good great perfect cool awesome correct right works totally course'.split(' ').concat(dutch.SOFT))
const FILLER = new Set(
  'i you we can could would will please just and then now so go ahead do it that this the what you typed wrote said text message action for me um uh well claude press hit key is s re let lets all looks sounds by to of thing permission yes'.split(' ').concat(dutch.FILLER),
)
export function approves(text) {
  // A question is never a yes: "what do you want to send?", "can you confirm that?".
  if (WINDOWS && (text.includes('?') || /\bnou ja\b/i.test(text) || dutch.meansNo(text))) return false
  const words = dutch.withoutMaar(plain(dutch.unaccented(text).replace(/[,.!]/g, ' ')))
    .replace(/\b(?:mm+[\s-]*hmm+|uh[\s-]*huh)\b/g, 'yes')
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  const fits = (word) => APPROVING.has(word) || SOFT_APPROVING.has(word) || FILLER.has(word)
  if (dutch.goesAhead(words.join(' '))) return true
  if (!words.length || words.length > 12 || !words.every(fits)) return false
  if (words.some((word) => APPROVING.has(word))) return !dutch.asks(words[0]) && !/\bwat (?:is|wil|ga)\b/.test(words.join(' '))
  // "Goed" alone is a yes, "goed, en dan nu dit" is somebody talking.
  if (WINDOWS && words.length > 3) return false
  if (words.some((word) => SOFT_APPROVING.has(word))) return !text.includes('?') && !dutch.asks(words[0])
  return /^(?:(?:just|please|and|now|let s|lets|you|can|could) )*(?:do it|do that|go ahead|go for it)(?: (?:please|now|and|do|it|then))*$/.test(words.join(' '))
}

/** "Go", "resume", "I said go, continue": carry on after a pause. */
const GOING = new Set('go resume continue unpause proceed going'.split(' ').concat(dutch.GOING))
const AROUND_GO = new Set('i said ok okay alright please now and it again the job you can claude just on keep carry ahead then with lets let s'.split(' ').concat(dutch.AROUND_GO))
export function meansGo(text) {
  const words = plain(dutch.unaccented(text)).replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean)
  return words.length <= 8 && words.some((word) => GOING.has(word)) && words.every((word) => GOING.has(word) || AROUND_GO.has(word))
}

export const isStop = (text) => STOP.test(text) || dutch.isDutchStop(text)
