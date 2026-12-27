/**
 * Every command comes in here, spoken or typed, at the computer or on the phone.
 */

import process from 'node:process'
import { afterNo, approve, asking, isAboutDraft, NOT_CONFIRMED, refuse, review, saidAfterQuestion, sendDraft, showDraft } from './asking.mjs'
import { bar, muted, setMuted } from './bar.mjs'
import { asides, big, looksBig, onTheSide, passed } from './bigjob.mjs'
import { bypassOn, sayBypass, setBypass } from './bypass.mjs'
import { toFraction } from './brief.mjs'
import { handed, onlyDropped, session, showReply, turn, turnNumber, wake } from './claude.mjs'
import { isApp, resolveApp } from './apps.mjs'
import * as guess from './guess.mjs'
import * as dutch from './dutch.mjs'
import { t } from './dutch.mjs'
import { letGo } from './handwork.mjs'
import { fail, log, say } from './log.mjs'
import { deskdive, rest, rpc } from './motor.mjs'
import { opening, startMenu } from './opening.mjs'
import { lesson } from './own.mjs'
import { phoneOff, phonePicture, phoneWord } from './phone.mjs'
import { quickSteps } from './quick.mjs'
import { askAx } from './reader.mjs'
import * as risk from './risk.mjs'
import { namesNow, observeFront, onScreen, TINY } from './screen.mjs'
import { canvas, hideAnswer, showAnswer } from './showing.mjs'
import { BADLY, direct, dive, inbox, news, newsForNow, own, plain, refresh, speech, story, tell, usage } from './state.mjs'
import { startAgain } from './startup.mjs'
import { lifted, runSteps } from './steps.mjs'
import { aboutUsage } from './usage.mjs'
import * as win from './windows.mjs'
import { WINDOWS } from './windows.mjs'
import { approves, isStop, meansGo } from './words.mjs'

/** Queues a command for Claude. */
export function send(command) {
  inbox.push(command)
  refresh()
  wake?.()
}

/** Breaks Claude off. `broken`: for something else that he said, so its last words are for nobody. */
export async function interruptClaude({ broken = false, stopped = false } = {}) {
  dive.interrupted = true
  dive.brokenOff = broken
  dive.stoppedJob = stopped
  // The next command waits for the result of this one. When that does not come, ask again:
  // ending it by the clock would mix up the two.
  const mine = turnNumber
  let tries = 0
  const again = setInterval(() => {
    if (!handed || turnNumber !== mine) return clearInterval(again)
    if (++tries > 10) fail(t('Claude Code no longer answers. Start Reflow Dive again.', 'Claude Code reageert niet meer. Start Reflow Dive opnieuw.'))
    void session.interrupt().catch(() => {})
  }, 3000)
  const receipt = await session.interrupt().catch(() => null)
  if (receipt?.still_queued?.some((id) => passed.has(id))) dive.ghosts = 1
}

/** Ends everything that is going on, now. */
/** When the user last said or pressed stop. What was said before that is not done any more. */
export let stoppedAt = 0
export async function stopAll(at = Date.now(), quiet = false) {
  // First of all: a button that is held down comes up.
  letGo()
  // Something that Claude had begun early was never his command, so "ga door" is not about it.
  const early = guess.cancel()
  // Only this one is broken off, and not one that begins while the motor stops.
  const stopped = handed ? turnNumber : null
  // A correction is about one command. The others that were waiting are told to Claude.
  const waiting = quiet ? inbox.map(({ text }) => `"${text}"`) : []
  if (waiting.length) newsForNow(`These commands were still waiting and were not started: ${waiting.join(', ')}. What he says now can be about one of them. Do what still holds as well`)
  dive.stops++
  stoppedAt = Math.max(stoppedAt, at)
  // After a correction he can still be holding the button.
  if (!quiet) speech.open = false
  dive.missed = null
  canvas.say(null)
  // After a correction he goes right on, often with the drawing that is there.
  if (!quiet) {
    canvas.clear()
    tell({ drawn: false })
  }
  inbox.length = 0
  for (const one of asides.splice(0)) one.sent()
  if (big()) dive.job.broken = quiet
  // Pauses DeskDive itself, so the bar shows it and an action under way halts.
  const { error } = await rpc('deskdive/pause', {})
  if (error) say(`  Could not pause: ${error.message}`)
  if (dive.draft) dive.draft.asked = false
  if (handed && stopped === turnNumber) await interruptClaude({ broken: quiet || early, stopped: !quiet && !early })
  else if (!quiet) say(t('  Paused. Say go to carry on.', '  Gepauzeerd. Zeg ga door.'))
  tell(quiet ? { review: null } : { review: null, status: 'Gestopt', reply: 'Gestopt. Zeg ga door om verder te gaan.' })
}

/**
 * Does what was said or typed. `mine` is the count of stops from when it was said: turning
 * speech into text takes a second, and a stop in that second counts for it as well.
 */
/** Does what the user wants remembered or forgotten, and says it. */
let lessonAt = 0
let justTaught = false
function learned({ refused, forget, ...line }) {
  if (refused) return refused
  if (forget) return `Vergeten: ${own.forget(forget)}.`
  const app = line.said && startMenu.find(({ name }) => plain(name) === plain(line.said))
  if (app) return `${app.name} is al een programma op je pc, dus die naam laat ik zo.`
  const { line: written, was } = own.learn(line)
  lessonAt = Date.now()
  justTaught = true
  return `Onthouden: ${written}.${was && was !== written ? ` Dat was: ${was}.` : ''} Klopt het niet? Zeg: vergeet dat.`
}

/**
 * `saidAt` is when the user began to say it, and `pressedAt` when the talk button went down for
 * it: a whole story in one press is one thing, also when a question opens halfway.
 */
let heardPress = {}
/**
 * Whether these words can only be an ordinary command for Claude. It asks the same questions as
 * handle(), in one go: what one of them knows is never given to Claude early.
 */
export function plainForClaude(text) {
  if (text.trim().split(/\s+/).length < 2 || /(?:\.\.\.|…|,)\s*$/.test(text)) return false
  if (dutch.isNoise(text) || isStop(text) || approves(text) || meansGo(text)) return false
  const own = [dutch.onlyPause, dutch.bypassWord, dutch.stopsJob, dutch.aboutItself, dutch.phoneWord, dutch.grants, dutch.asksProgress, dutch.reports, dutch.corrects, dutch.meansNo, dutch.nearlyYes, dutch.halfSentence, dutch.waitsForText, dutch.afterwards, dutch.isRemark, aboutUsage, looksBig]
  return !own.some((is) => is(text)) && !lesson(text, [...onScreen(), ...startMenu.map(({ name }) => name)]) && !quickSteps(text, aboutNow())
}

export async function handle(text, { from = 'pc', mine = dive.stops, saidAt = Date.now(), during = null, press = '', pressedAt = saidAt, ended = Date.now(), sure = 0, key, registered = () => {} } = {}) {
  // A stop waits for nothing, and takes along what was begun early.
  if (guess.guessing() && !(text && isStop(text))) {
    if (await guess.settle(text, { key, from, sure })) {
      say(`${from === 'phone' ? t('phone', 'telefoon') : ''}> ${text}`)
      dive.heard = `"${text}"`
      justTaught = false
      tell({ heard: text, reply: '' })
      bar.show(dive.heard, 30_000)
      hideAnswer()
      return registered()
    }
  }
  if (!text) return
  say(`${from === 'phone' ? t('phone', 'telefoon') : ''}> ${text}`)
  dive.heard = `"${text}"`
  if (WINDOWS && dutch.onlyPause(text) && !dive.busy && review === null && !dive.draft?.asked && !dive.stoppedJob) text = 'pauzeer de video'
  // Less may always, so it goes before all the rest, also when it was heard badly.
  const bypass = WINDOWS ? dutch.bypassWord(text) : null
  if (bypass === 'off') {
    tell({ heard: text })
    dive.source = dive.busy || review !== null ? dive.source : from
    if (dive.busy && dutch.stopsToo(text)) await stopAll(saidAt)
    return sayBypass('off', from)
  }
  if (isStop(text) || (dive.busy && dutch.stopsJob(text))) {
    tell({ heard: text })
    return stopAll(saidAt)
  }
  // Said after the stop, but it was on its way before the stop was understood.
  if (mine !== dive.stops && saidAt > stoppedAt) [mine, during] = [dive.stops, null]
  if (mine !== dive.stops || saidAt < stoppedAt) {
    tell({ heard: text, reply: 'Gestopt, dus niet uitgevoerd.' })
    return say(t('  Stopped, so not done.', '  Gestopt, dus niet uitgevoerd.'))
  }
  // Only a whole sentence of his own. An open question stays open: that one still needs its answer.
  if (bypass) {
    tell({ heard: text })
    dive.source = dive.busy || review !== null ? dive.source : from
    // A video can say it too. The button cannot be pressed by one.
    if (bypass === 'on' && sure >= BADLY && from === 'pc' && ended > saidAt && (await askAx('playing'))?.playing !== false) {
      const reply = 'Er speelt geluid op je pc. Zet de bypass aan met de knop in de balk.'
      say(`  ${reply}`)
      bar.show('Speelt geluid: gebruik de knop Bypass', 8000)
      return refresh({ reply })
    }
    if (bypass !== 'on' || sure >= BADLY) return sayBypass(bypass, from)
    say('  Ik hoorde dat niet goed. Zeg het nog eens.')
    return refresh({ reply: 'Ik hoorde dat niet goed. Zeg het nog eens.' })
  }
  const itself = WINDOWS && review === null && sure >= BADLY ? dutch.aboutItself(text) : null
  if (itself) {
    // From far away nobody can open it again.
    if (itself === 'quit' && from === 'phone') return refresh({ heard: text, reply: 'Dan kun je er vanaf je telefoon niet meer bij. Doe dat op je pc.' })
    await stopAll()
    const reply = itself === 'quit' ? 'Tot straks. Openen kan met: dive' : 'Ik start opnieuw. Dat duurt ongeveer een minuut.'
    say(`  ${reply}`)
    bar.show(reply, 8000)
    tell({ reply })
    if (itself === 'quit') return phoneOff().finally(() => process.exit(0))
    return void setTimeout(() => startAgain(muted), 500)
  }
  const phone = WINDOWS && review === null && !dive.draft?.asked && sure >= BADLY ? dutch.phoneWord(text) : null
  if (phone) {
    // The code has to be read from the screen of the computer, by somebody who sits there.
    if (from === 'phone') return refresh({ heard: text, reply: 'Dat doe je op je pc. Zeg daar: koppel mijn telefoon.' })
    const reply = phone === 'uit' ? 'De telefoon gaat uit.' : 'Ik kijk wat er nog nodig is voor je telefoon.'
    say(`  ${reply}`)
    bar.show(reply, 5000)
    return phoneWord(phone)
  }
  if (review === null && dive.lastAsk && Date.now() - dive.lastAsk.at < 180_000 && dutch.grants(text)) dive.granted = { what: dive.lastAsk.what, place: dive.lastAsk.place, until: Date.now() + 60_000 }
  if (dive.busy && !onlyDropped() && review === null && !dutch.waitsForText(dive.working) && dutch.asksProgress(text)) {
    const reply = big()?.where() ?? `Ik ben bezig met "${dive.working}".`
    say(`  ${reply}`)
    bar.show(big()?.progress() || reply, 8000)
    void showAnswer(reply).catch(() => {})
    return refresh({ heard: text, reply })
  }
  // The phone shows all of one press, to put right and send again.
  const said = press && press === heardPress.press ? `${heardPress.said} ${text}` : text
  if (press) heardPress = { press, said }
  // Claude waits for a text, so whatever comes now can be that text.
  const expectsText = dive.lastReply.endsWith('?') || (dive.busy && dutch.waitsForText(dive.working))
  tell(dutch.reports(text) ? { reply: '' } : { heard: said, reply: '' })
  bar.show(dive.heard, 30_000)
  hideAnswer()
  if (dutch.reports(text) && !expectsText) {
    if (dive.busy && from === dive.source && review === null && !dive.draft?.asked) {
      await stopAll(saidAt, true)
      mine = dive.stops
    }
    // Said right after a name was learned, it is about that name.
    if (own.last && justTaught && Date.now() - lessonAt < 60_000) {
      const reply = `Vergeten: ${own.forget(true)}.`
      say(`  ${reply}`)
      bar.show(reply, 8000)
      return refresh({ reply })
    }
    const what = story.wrong()
    if (what) newsForNow(`The user says that this command went wrong: "${what}". What he says next is what he had meant`)
    const reply = what ? 'Genoteerd. Wat had ik moeten doen?' : 'Ik heb nog geen opdracht gedaan.'
    say(`  ${reply}`)
    bar.show(reply, 8000)
    return refresh({ reply })
  }
  // Only from the user's own words: there is no step for Claude that writes a name down. Not
  // while a text is expected: "vergeet de sleutels niet" can be the message itself.
  const taught = expectsText ? null : lesson(text, [...onScreen(), ...startMenu.map(({ name }) => name)])
  const counts = taught && (taught.forget === true ? own.last && Date.now() - lessonAt < 120_000 : taught.forget ? own.has(taught.forget) : true)
  if (counts && review === null && !dive.draft?.asked) {
    const reply = learned(taught)
    say(`  ${reply}`)
    bar.show(reply, 8000)
    dive.source = from
    void showAnswer(reply).catch(() => {})
    return refresh({ reply })
  }
  // What it costs and which model it uses, it knows without asking Claude.
  const wanted = WINDOWS && !expectsText && sure >= BADLY && review === null && !dive.draft?.asked ? aboutUsage(text) : null
  if (wanted) {
    let reply = usage.answer(wanted)
    if (wanted.model === 'haiku' && bypassOn()) {
      setBypass(false, 'the model')
      reply += ' De bypass is uitgegaan, want die kan niet met Haiku.'
    }
    say(`  ${reply.replaceAll('\n', ' ')}`)
    bar.show(reply.split('\n')[0], 8000)
    void showAnswer(reply).catch(() => {})
    return refresh({ reply })
  }
  // "Oke, duidelijk": nothing to do, and nothing that waits for an answer.
  if (WINDOWS && dutch.isRemark(text) && !expectsText && !dive.lastReply.includes('?') && !dive.busy && review === null && !dive.draft && !dive.stoppedJob && !(dive.job && !dive.job.ended)) return refresh({ reply: '' })
  justTaught = false
  const entry = story.heard(text, from, ended)
  if ((dutch.corrects(text) || (dutch.meansNo(text) && dutch.onlyNo(text))) && review === null && !dive.draft?.asked) {
    if ((turn || dive.quick) && from === dive.source && !dutch.waitsForText(dive.working)) {
      const wrong = dive.working
      log(`broken off "${wrong}"`)
      await stopAll(saidAt, true)
      mine = dive.stops
      during = null
      if (dutch.onlyWrong(text)) {
        news.push(`The user broke off "${wrong}" because it was wrong. Some of its steps may be done. Do not go on with it. What he wants will follow.`)
        say('  Gestopt. Wat wel?')
        bar.show('Gestopt. Wat wel?', 8000)
        return refresh({ reply: 'Gestopt. Wat wel?' })
      }
      newsForNow(`The user broke off "${wrong}" because it went wrong. Some of its steps may be done. Put right what is wrong if that is safe, then do what he means now`)
    } else if (!dive.busy && dive.working && !dive.lastReply.endsWith('?')) newsForNow(`This is about the last command, "${dive.working}", which did not go the way he meant`)
  }
  if (sure < BADLY && approves(text) && (review !== null || dive.draft?.asked)) {
    const reply = 'Ik hoorde dat niet goed. Zeg ja of nee.'
    say(`  ${reply}`)
    bar.show(reply, 5000)
    return refresh({ reply })
  }
  if (dutch.meansNo(text) && (review !== null || dive.draft?.asked)) {
    // The rest of the sentence can hold a new command: "nee, klik op annuleren".
    await refuse()
    if (dutch.onlyNo(text)) return refresh({ reply: 'Niet gedaan.' })
  } else if (approves(text) && !(from === 'phone' && (review !== null || dive.draft?.asked) && !saidAfterQuestion(saidAt))) {
    const waiting = review !== null || dive.draft?.asked
    if (waiting && from === 'pc' && !saidAfterQuestion(saidAt)) return say(t('  That was said before the question, so it does not count.', '  Dat zei je voor de vraag er stond, dus het telt niet. Zeg het nog eens.'))
    // Someone at home must not answer for the user who is somewhere else.
    if (waiting && from === 'pc' && dive.source === 'phone') return say('  Deze vraag staat op je telefoon. Druk daar op Ja of Nee.')
    if (from === 'phone') {
      // From a phone only the button counts: it shows what the yes is for.
      if (dive.remote?.state.review) return refresh({ reply: 'Druk op Ja of Nee op je scherm.' })
      if (review !== null) return refresh({ reply: 'Die vraag staat op je pc. Zeg nee om hem te laten vervallen.' })
      if (dive.draft && (dive.draft.asked || isAboutDraft(text))) {
        // Still talking: the question comes by itself when the button is let go.
        if (speech.open && press === speech.press && press === dive.workingPress) return refresh()
        dive.source = 'phone'
        if (bypassOn()) return sendDraft().then(() => refresh({ reply: 'Verstuurd.' }), (error) => refresh({ reply: `Niet verstuurd: ${error.message}` }))
        return showDraft()
      }
    } else if (await approve(text)) return
  } else if ((review !== null || dive.draft?.asked) && dutch.nearlyYes(text)) {
    const reply = from === 'phone' ? 'Druk op Ja of Nee op je scherm.' : 'Zeg alleen ja of nee.'
    say(`  ${reply}`)
    return refresh({ reply })
  } else if (from === 'pc' && dive.source === 'phone' && (review !== null || dive.draft?.asked)) {
    // Both microphones are on. Talk in the room must not take away a question on his phone.
    return say('  Er staat een vraag op je telefoon. Die gaat voor.')
  } else if (review !== null && saidAfterQuestion(pressedAt)) {
    // Neither yes nor no, so the user has gone on to something else. Then the question is off.
    const what = asking
    await refuse()
    bar.show(t(`Not done: ${what}`, `Niet gedaan: ${what}`), 8000)
    tell({ reply: `Niet gedaan: ${what}` })
  }
  const { info } = await deskdive('session_status').catch(() => ({ info: {} }))
  // Said while a list ran: grabbing the mouse after that still counts.
  dive.mayLift = during ?? info.generation_id ?? -1
  if (meansGo(text)) await deskdive('session_resume').catch((error) => say(`  Could not resume: ${error.message}`))
  story.meant(text)
  const command = { text, from, tried: expectsText, stops: mine, press, entry, saidAt, ended, spoken: ended > saidAt, badly: sure < BADLY }
  // From here the piece is a command. A direct one can ask for a yes, and that question waits
  // until everything he said has been written out. It must not wait for itself.
  registered()
  if (!command.tried && (await quickly(command))) return
  if (big() && !command.tried) {
    if (await onTheSide(command)) return
    command.later = dutch.afterwards(text)
    tell({ reply: command.later ? 'Dat doe ik hierna.' : 'Dat neem ik mee.' })
    bar.show(`${command.later ? 'Hierna' : 'Gehoord'}: ${text}`, 8000)
  } else if (dive.busy && !dive.brokenOff) {
    // At once, because the step that runs can take a while.
    tell({ reply: 'Gehoord. Ik kijk er zo naar.' })
    bar.show(`Gehoord: ${text}`, 8000)
  }
  send(command)
}

export const aboutNow = () => ({ apps: startMenu, own: own.read().lines, others: onScreen(), items: namesNow, drawn: canvas.items.map(({ kind }) => kind), alone: !dive.busy && Date.now() - (story.done.at(-1)?.ended ?? 0) > 5000, last: dive.lastQuick && Date.now() - dive.lastQuick.at < 60_000 ? dive.lastQuick : null })

/**
 * Does a simple command at once, without Claude. False when it is not one, true when it was
 * taken: also when it fails after that, because then it goes to Claude by itself.
 */
export async function quickly(command, queued = false) {
  const { text, from, stops: mine, press, entry } = command
  // Words that were heard badly get no chance to do something at once.
  const steps = WINDOWS && !command.badly && (queued || !dive.busy) && review === null && !dive.draft?.asked ? quickSteps(text, aboutNow()) : null
  if (!steps) return false
  const only = steps[0]
  if (only.lock || only.microphone !== undefined) {
    // From far away nobody can unlock it again, so there the button with the warning does it.
    if (only.lock && from === 'phone') refresh({ reply: 'Druk op Vergrendel op deze pagina.' })
    else if (only.lock) void win.lockComputer()
    else {
      setMuted(!only.microphone)
      refresh({ reply: only.microphone ? 'De microfoon van de pc staat aan.' : 'De microfoon van de pc staat uit.' })
    }
    return true
  }
  const work = async () => {
    dive.source = from
    dive.working = text
    dive.workingPress = press
    dive.typed = ''
    story.begin(entry, true)
    await phonePicture?.catch(() => {})
    dive.expected = null
    dive.ahead = null
    await lifted().catch(() => {})
    if (steps.where) {
      const front = await askAx('focus')
      if (!front || risk.BROWSER.test(front.process ?? '') !== (steps.where === 'browser')) return false
    }
    // Scrolling is for the window in front, which can be small or on one side.
    const window = steps.some((step) => step.scroll) ? (await observeFront(TINY).catch(() => null)) : null
    const bounds = window?.info.active_window?.bounds
    const middle = bounds && toFraction({ x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }, window.info)
    const list = steps.map((step) => (step.scroll && middle ? { scroll: { ...step.scroll, ...middle } } : step))
    for (const [i, step] of list.entries()) {
      if (!step.close) continue
      // Exactly one window of that program. A browser takes all its tabs along, so Claude looks at that.
      const open = ((await askAx('windows'))?.open ?? []).filter((one) => isApp({ ...one, window: one.title }, resolveApp(step.close, startMenu, own.read().lines)))
      if (open.length !== 1 || risk.BROWSER.test(open[0].process ?? '')) return false
      list[i] = { arrange: { to: 'close', of: open[0] } }
    }
    const { content, change, other, done } = await runSteps({ steps: list, quiet: true }, mine)
    unseen = change === false
    if (other !== undefined && !['open_app', 'open_url', 'screen', 'window', 'minimize'].some((kind) => steps.at(-1)[kind])) cameUp = other
    doneSteps = done ?? 0
    nothingPlays = /nothing is playing|nothing to play/.test(content[0].text)
    saidNo = content[0].text.includes(NOT_CONFIRMED)
    return content[0].text.startsWith(`${steps.length} of ${steps.length} steps done.`)
  }
  let did = false
  let unseen = false
  let saidNo = false
  let doneSteps = 0
  let nothingPlays = false
  let cameUp = null
  let finished = t('Done.', 'Klaar.')
  dive.quick = work()
  refresh()
  try {
    did = await dive.quick
    if (!did && doneSteps) command.started = steps.slice(0, doneSteps)
    if (steps.at(-1).open_app && opening) finished = t(`${opening.app.name} is in front.`, `${opening.app.name}${opening.app.option ? ` ${opening.app.option}` : ''} staat voor.`)
    else if (cameUp !== null) finished = t(`Another window came up: "${cameUp}".`, `Er kwam een ander venster: "${cameUp}".`)
    else if (unseen) finished = t('Done, but I see no change.', 'Gedaan, maar ik zie geen verschil.')
  } catch {
    /* then Claude looks at it */
  } finally {
    // Claude does it instead, and before anything that was said after it.
    command.tried = true
    if (nothingPlays && mine === dive.stops) [did, finished] = [true, 'Er speelt nu niets.']
    if (!did && !saidNo && mine === dive.stops) inbox.unshift(command)
    if (!did && !saidNo && mine !== dive.stops) story.end('', { ok: false, corrected: true })
    dive.quick = null
  }
  // The user said no to the question. Then nobody does it, also Claude not.
  if (saidNo) {
    story.end('Niet gedaan.', { ok: false })
    await afterNo()
    await rest()
    news.push(`The user asked for "${text}", and then said no when the program asked. It was not done`)
    say(t('  Not done.', '  Niet gedaan.'))
    bar.show(t('Not done.', 'Niet gedaan.'), 2500)
    wake?.()
    refresh({ reply: 'Niet gedaan.' })
    return true
  }
  if (did) {
    dive.lastReply = finished
    dive.lastQuick = steps.again ? { steps: [...steps], where: steps.where, again: true, at: Date.now() } : null
    story.end(finished)
    await rest()
    // The note first: a command that was waiting for this one goes to Claude right after.
    direct.push(`"${text}"`)
    direct.splice(0, direct.length - 6)
    say(`  ${finished}`)
  }
  refresh()
  if (did) showReply(finished)
  wake?.()
  return true
}
