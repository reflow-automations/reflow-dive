/**
 * Questions to the user, and what his yes and no do.
 */

import { bar } from './bar.mjs'
import { big } from './bigjob.mjs'
import { bypassOn, skips } from './bypass.mjs'
import { given } from './claude.mjs'
import { stoppedAt } from './commands.mjs'
import { t } from './dutch.mjs'
import { say } from './log.mjs'
import { deskdive, rest, rpc } from './motor.mjs'
import { waitForApp } from './opening.mjs'
import { act } from './pointing.mjs'
import { askAx } from './reader.mjs'
import * as risk from './risk.mjs'
import { REVIEW_SECONDS } from './settings.mjs'
import { wipe } from './showing.mjs'
import { dive, halted, HALTED, news, pause, tell } from './state.mjs'
import { abandoned, oneByOne, runStep } from './steps.mjs'
import { keyboardOwner } from './terminals.mjs'
import { field, typedIn, typeStep } from './typing.mjs'

/** A yes counts for this long after the text was shown. Later, it is shown again first. */
export const YES_LASTS = 120_000

/** An action DeskDive is holding until the user confirms it. */
export let review = null
/** The words of the open question. */
export let asking = ''
/** When the open question appeared. A yes that was said before that is about something else. */
let askedAt = 0
/** Speech is written out a second later, so what counts is when someone started talking. */
export const saidAfterQuestion = (saidAt) => saidAt > askedAt + 400

/** Waits while DeskDive holds an action, then says whether the user let it through. */
export const NOT_CONFIRMED = 'the user did not confirm it, so it was not done'

/** `own`: DeskDive came up with the question by itself, so nobody looked yet whether the bypass is on. */
export async function confirmed(reviewId, what, where, own = false) {
  review = reviewId
  // Where it was, so a yes that comes later does not count on another page.
  dive.lastAsk = { what, at: Date.now(), place: own ? null : dive.askPlace }
  askedAt = Date.now()
  asking = what
  dive.confirmFailed = null
  // From here a bare yes or no is about this step, not about a text that waits.
  if (dive.draft) dive.draft.asked = false
  if (dive.source === 'phone') {
    const words = risk.inPlainWords(what)
    // What is in the field now, from the field itself. Else what was typed there, as far as known.
    const inField = /^Enter/.test(what) ? (await askAx('content'))?.text : undefined
    const command = what.match(/^Commando uitvoeren in .*?: (.+)$/s)?.[1]
    const known = command ?? inField ?? (/^Enter/.test(what) && field === typedIn ? dive.typed : '')
    tell({ review: { id: reviewId, what, ...words, asked: dive.working, typed: known.length > 2000 ? `${known.slice(0, 1000)}\n(…)\n${known.slice(-1000)}` : known, certain: inField !== undefined, where, seconds: REVIEW_SECONDS } })
  }
  say(t('\n  Waiting for you: click Confirm in the bar, press Return, or say yes.\n', '\n  Wacht op jou: klik op Confirm in de balk, druk op Enter, of zeg ja.\n'))
  say(`  ${what}`)
  bar.show(t(`${what}? Say yes`, `${what}? Zeg ja`), REVIEW_SECONDS * 1000)
  try {
    if (own && !abandoned() && (await skips(what)) && !abandoned()) {
      dive.yesBySelf = reviewId
      await rpc('deskdive/confirm', { review_id: reviewId })
    }
    // Every pause gives another number, and a yes does not. So a no is seen, also when it was very short.
    const { info: held } = await deskdive('session_status')
    for (;;) {
      // Its message was cut off, so the answer would be for nobody. That counts as a no.
      if (abandoned() && review !== null && !refused) await refuse()
      await pause(120)
      const { info } = await deskdive('session_status')
      if (info.review_id === reviewId) continue
      if (info.generation_id !== held.generation_id || info.state === 'paused' || info.state === 'terminated') throw new Error(NOT_CONFIRMED)
      if (dive.confirmFailed) throw new Error(`the user said yes, but it could not be done: ${dive.confirmFailed}`)
      dive.askedYes = true
      dive.lastAsk = null
      // A hand that clicked in the bar needs a moment to leave the mouse. A yes by voice or from
      // the phone has no hand on it.
      if (dive.yesBySelf !== reviewId) await pause(700)
      return { info: { status: 'executed' } }
    }
  } finally {
    review = null
    big()?.wait(Date.now() - askedAt)
    tell({ review: null })
    if (dive.wipeLater) await wipe().catch(() => {})
  }
}

/**
 * Asks the user about something that DeskDive does not do itself. Comes back after his yes, and
 * throws otherwise. True when he gave it with the mouse, so his hand is still on it.
 */
export async function yesFirst(what, where, still, target) {
  // DeskDive holds a wait of nothing, with the same question, the same bar and the same time.
  const { info } = await act({ action: { wait: { secs: 0, nanos: 1_000_000 } } }, what, where, still, target)
  if (info.granted) return false
  if (info.status !== 'reviewing') throw new Error(NOT_CONFIRMED)
  await confirmed(info.review_id, what, where)
  return dive.yesBySelf !== info.review_id
}

/** Sends the waiting text, going back to its terminal first if the keyboard has moved. */
export function sendDraft() {
  const [mine, { id }] = [dive.stops, dive.draft]
  // Claude can still be busy with the rest of its steps, in another window.
  return oneByOne(() => sendNow(mine, id)).finally(rest)
}
async function sendNow(mine, id) {
  dive.running = mine
  if (halted()) throw new Error(HALTED)
  if (dive.draft?.id !== id) throw new Error('de tekst is intussen veranderd')
  dive.expected = null
  const { info } = await deskdive('session_status')
  if (info.state === 'paused' || info.state === 'terminated') await deskdive('session_resume')
  const isThere = (owner) => owner.number === dive.draft.number && owner.session === dive.draft.session
  if (!isThere(await keyboardOwner())) {
    await runStep({ open_app: 'Visual Studio Code' })
    await waitForApp('Code')
    const { info: went } = await runStep({ click_name: { name: `Terminal ${dive.draft.number} `, kind: 'item' } })
    if (went.status === 'reviewing') await confirmed(went.review_id, went.ask, went.where)
    await pause(200)
    // Return anywhere else would do something else there.
    if (!isThere(await keyboardOwner())) throw new Error('de terminal met die tekst kwam niet naar voren')
  }
  const { session } = dive.draft
  dive.sendApproved = true
  try {
    await typeStep({ keys: ['Return'] })
  } finally {
    dive.sendApproved = false
  }
  news.push(`The text waiting in "${session}" was sent after the user approved it.`)
  say(`  Sent to "${session}".`)
}

/** Every time a text is shown it gets a new number, so a yes never belongs to an older one. */
let drafts = 0

/** Shows the waiting text, on the phone as well when that is where it came from. */
export function showDraft() {
  dive.draft.id = `draft-${++drafts}`
  dive.draft.shownAt = askedAt = Date.now()
  // Until the user says something else, a yes is about this text.
  dive.draft.asked = true
  dive.draft.refused = false
  dive.draft.given = given
  if (dive.source === 'phone') tell({ review: { id: dive.draft.id, what: `Versturen naar "${dive.draft.session}": ${dive.draft.text}`, title: 'Mag ik dit versturen?', why: `Dit gaat naar "${dive.draft.session}". Bij Nee gaat er niets weg.`, asked: '', typed: dive.draft.text, seconds: YES_LASTS / 1000 } })
  say(`\n  In "${dive.draft.session}", ${t('not sent yet', 'nog niet verstuurd')}:\n${dive.draft.text.replace(/^/gm, '    | ')}\n  ${t('Say yes to send it.', 'Zeg ja om het te versturen.')}\n`)
}

/** The waiting text was sent, cleared or refused. */
export function dropDraft() {
  if (dive.draft && dive.remote?.state.review?.id === dive.draft.id) tell({ review: null })
  dive.draft = null
}

/** Handles an approval of something that is waiting. False when nothing is. */
/** "Stuur het" is about the waiting text, unless the user refused it or went on to something else. */
export const isAboutDraft = (text) => /send|stuur|verzend/i.test(text) && !dive.draft.refused && given <= (dive.draft.given ?? given)
export async function approve(text) {
  if (review !== null) {
    // The message that it belongs to was cut off, so there is nothing to say yes to.
    if (abandoned()) return refuse()
    dive.yesBySelf = review
    const { error } = await rpc('deskdive/confirm', { review_id: review })
    if (error) dive.confirmFailed = error.message
    say(error ? `  Not confirmed: ${error.message}` : t('  Confirmed.', '  Bevestigd.'))
    return true
  }
  if (!dive.draft) return false
  // The talk went on to something else, so a bare "yes" is about that. "Send it" is still
  // about the text, which is shown again first.
  if (!dive.draft.asked && !isAboutDraft(text)) return false
  if (!bypassOn() && (!dive.draft.asked || Date.now() - dive.draft.shownAt > YES_LASTS)) {
    showDraft()
    return true
  }
  await sendDraft().catch((error) => say(`  Not sent: ${error.message}`))
  return true
}

/** Handles a no to something that is waiting. False when nothing is. */
export async function refuse() {
  if (review !== null) {
    const { result } = await rpc('deskdive/pause', {})
    refused = true
    refusedAt = result?.generation_id ?? -1
    say(t('  Not done.', '  Niet gedaan.'))
    return true
  }
  if (!dive.draft?.asked) return false
  dive.draft.asked = false
  dive.draft.refused = true
  tell({ review: null })
  news.push('The user said no to sending the text that is waiting.')
  say(t('  Not sent.', '  Niet verstuurd.'))
  return true
}

/** The user said no to one step. That is not a stop, so DeskDive goes on after this turn. */
let refused = false

/** Saying no pauses DeskDive. That pause is over when the job is, unless the user stopped it since. */
export async function afterNo() {
  if (!refused) return
  refused = false
  const { info } = await deskdive('session_status').catch(() => ({ info: {} }))
  if (info.state === 'paused' && info.generation_id === refusedAt) await deskdive('session_resume').catch(() => {})
}

export const stoppedSince = ({ made }) => stoppedAt > made

/** The pause that came from saying no. */
let refusedAt = -1
