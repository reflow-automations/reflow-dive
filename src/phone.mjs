/**
 * The page on the phone.
 */

import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { PICTURE } from './aim.mjs'
import { refuse, review, sendDraft, showDraft, YES_LASTS } from './asking.mjs'
import { bar } from './bar.mjs'
import { big } from './bigjob.mjs'
import { bypassOn, pressBypass, showBypass } from './bypass.mjs'
import { handle, stopAll } from './commands.mjs'
import * as dutch from './dutch.mjs'
import * as guess from './guess.mjs'
import { Camera } from './live.mjs'
import { log, say } from './log.mjs'
import { rpc } from './motor.mjs'
import { clearHelp, STEPS, writeHelp } from './phonehelp.mjs'
import { askAx, nameReader } from './reader.mjs'
import { Phones, startRemote } from './remote.mjs'
import { glance, likelyWords, lookAhead, lookUpNames, observe } from './screen.mjs'
import { PHONE_MARK, PHONE_OFF_MARK, phoneWasOn } from './settings.mjs'
import { canvas, drawnNow, wipe } from './showing.mjs'
import { quickHasTime, quickTranscribe, whisperReady, whisperTranscribe } from './speech.mjs'
import { dive, pause, refresh, speech, tell } from './state.mjs'
import { listOf, otherScreen } from './steps.mjs'
import * as tailscale from './tailscale.mjs'
import * as win from './windows.mjs'
import { Watched } from './watched.mjs'
import { WINDOWS } from './windows.mjs'

/** The picture for the phone that is being taken right now, as a promise. */
export let phonePicture = null

/** Takes a picture for the phone, without touching what Claude's clicks belong to. */
async function takePhonePicture() {
  const { info } = await glance()
  const { image } = await observe(PICTURE, win.displayOf(info.monitors, info.active_window))
  dive.lastImage = image
  dive.lastImageAt = Date.now()
}

/** What the phone gets to see, with the time it was taken: while paused it can be old. */
async function phoneScreen(fresh) {
  // Behind the lock screen there is nothing to see, and an old picture would say otherwise.
  if (dive.remote?.state.locked) return null
  if (fresh && !dive.busy && review === null) {
    phonePicture ??= takePhonePicture().finally(() => (phonePicture = null))
    await phonePicture.catch(() => {})
  }
  return dive.lastImage && { type: dive.lastImage.mimeType, data: Buffer.from(dive.lastImage.data, 'base64'), at: dive.lastImageAt }
}

/** The live picture. A reader of its own takes it, so it never holds up a click or a name. */
let camera = null
const watched = new Watched()
process.on('exit', () => camera?.stop())
async function liveScreen(seen) {
  if (!dive.remote || dive.remote.state.locked) return null
  camera ??= new Camera(nameReader)
  const drawn = await drawnNow()
  const wanted = watched.now(dive.busy)
  const shot = await camera.take(seen, drawn, wanted)
  if (shot) watched.saw(shot.front, wanted)
  if (!shot || !dive.remote || dive.remote.state.locked) return null
  return { same: Boolean(shot.same), tag: shot.tag, screens: shot.screens, screen: shot.screen, type: 'image/jpeg', data: shot.image && Buffer.from(shot.image, 'base64') }
}

export const phones = WINDOWS ? new Phones(join(homedir(), '.claude-dive/phones.json')) : null
let lockWatch = null

/** Pieces of speech from the phone that are not a command yet. */
let inHand = 0

const phoneHooks = {
  /** `about`: when it was said, which press of the button it belongs to, and whether that goes on. */
  async talk(audio, type, { said, pressed, press, more }) {
    const [mine, during, ended] = [dive.stops, listOf, Date.now()]
    if (press !== speech.press) Object.assign(speech, { press, writing: 0, lost: false })
    speech.open = more
    // The start of the press can have been lost on the way.
    if (!(speech.from <= pressed && speech.until >= pressed)) speech.from = pressed
    speech.until = more ? Infinity : Date.now()
    speech.at = Date.now()
    speech.writing++
    let counted = false
    const written = () => {
      if (!counted && speech.press === press) speech.writing--
      counted = true
    }
    if (!whisperReady()) {
      written()
      return refresh({ reply: 'Spraak doet het nu even niet. Typen werkt wel.' })
    }
    tell({ status: 'Ik schrijf op wat je zei', heard: '', reply: '' })
    // The last piece: by the time it is written out, the picture is there.
    if (!more) lookAhead()
    let over = false
    const first = inHand++ === 0
    const key = Symbol('recording')
    // Everything of this press is in here, so what the quick listener hears can be a beginning. Something
    // harmless is done at once, and an ordinary command goes to Claude while the large one still writes.
    const quick = more || speech.writing !== 1 || !quickHasTime() ? null : quickTranscribe(audio, type, likelyWords()).catch(() => null)
    // One after the other: at the same time on one card they make each other slow.
    const write = () => whisperTranscribe(audio, type, likelyWords()).catch(() => ({ text: null }))
    const large = quick ? quick.then(write) : write()
    const early = quick?.then(async (heard) => {
      if (!heard?.text || over || !dive.remote || !phones.list.length) return null
      // What he said before it goes first. While something runs this can only be a stop.
      if ((first || dive.busy) && guess.doesAtOnce(heard.text, heard.sure)) return heard
      await guess.offer(heard.text, { key, from: 'phone', press, stops: mine, saidAt: said, ended, sure: heard.sure, still: () => !over })
      return null
    })
    const { text, sure } = await Promise.race([large, ...(early ? [early.then((heard) => heard ?? large)] : [])]).finally(() => inHand--)
    over = true
    if (!text || dutch.isNoise(text)) void guess.drop('it was nothing', 'phone')
    // Switched off or forgotten while the speech was being written out.
    if (!dive.remote || !phones.list.length) return written()
    // Not the same as silence: something was said, and it is not known what.
    if (text === null) {
      speech.lost = true
      written()
      return refresh({ reply: 'Een stukje kon ik niet verstaan. Zeg het nog eens.' })
    }
    // A cough between two sentences is nothing to complain about.
    if (!text || dutch.isNoise(text)) {
      written()
      return refresh(more || dive.busy ? {} : { reply: 'Ik verstond je niet. Probeer het nog eens.' })
    }
    // Counted as written out once it is in the queue, so nobody misses it.
    await handle(text, { from: 'phone', mine, saidAt: said, during, press, pressedAt: pressed, ended, sure, key, registered: written }).finally(written)
  },
  /** The button went down. */
  pressed() {
    Object.assign(speech, { from: Date.now(), until: Infinity })
    lookUpNames()
  },
  /** Which press goes on, if any. Letting go can get lost on a bad connection. */
  here(press) {
    if (speech.open && press !== speech.press && Date.now() - speech.at > 3000) speech.open = false
    if (!press && speech.until === Infinity && Date.now() - speech.from > 3000) speech.until = Date.now()
  },
  released(press) {
    if (press === speech.press) speech.open = false
    speech.until = Math.min(speech.until, Date.now())
  },
  async wipe() {
    // DeskDive does not draw while a question is open, so then it waits for the answer.
    if (review !== null) dive.wipeLater = true
    else await wipe()
  },
  async text(words) {
    await handle(words, { from: 'phone' })
  },
  async answer(id, yes) {
    log(`phone answered ${yes ? 'yes' : 'no'}`)
    if (dive.draft && id === dive.draft.id) {
      if (!yes) return void (await refuse())
      if (!bypassOn() && (!dive.draft.asked || Date.now() - dive.draft.shownAt > YES_LASTS)) return showDraft()
      return sendDraft().then(() => tell({ reply: 'Verstuurd.' }), (error) => tell({ reply: `Niet verstuurd: ${error.message}` }))
    }
    if (id !== review) return tell({ reply: 'Die vraag was al verlopen. Er is niets gedaan.' })
    if (!yes) return void (await refuse())
    dive.yesBySelf = id
    const { error } = await rpc('deskdive/confirm', { review_id: id })
    if (error) {
      dive.confirmFailed = error.message
      tell({ reply: 'Het scherm was veranderd, dus er is niets gedaan.' })
    }
  },
  stop: () => handle('stop', { from: 'phone' }),
  wrong() {
    return handle('dat ging fout', { from: 'phone' })
  },
  lock: () => win.lockComputer(),
  bypass(on) {
    pressBypass('phone', on)
  },
  screen: phoneScreen,
  live: liveScreen,
  /**
   * The user picked another screen on the phone. He always gets to see it. Its window comes to the
   * front as well, so the next command goes there, but not in the middle of a job: that types there.
   */
  async view(number) {
    if (review !== null) return false
    if (dive.busy) return watched.choose(number, true), true
    dive.source = 'phone'
    try {
      await otherScreen(number)
    } catch ({ message }) {
      if (/screens?\b.*(?:switched off|only)|only one screen|only \d+ screens/.test(message)) {
        tell({ reply: 'Dat scherm is er nu niet.' })
        return false
      }
      const why = /no window is open/.test(message) ? 'Daar staat geen open venster.' : 'Het venster daar kwam niet naar voren.'
      tell({ reply: `Je kijkt naar scherm ${number}. ${why} Een opdracht gaat nog naar het scherm waar je was.` })
    }
    watched.choose(number, dive.busy)
    return true
  },
  /** Nobody can see or stop it any more, so it stops by itself. */
  gone() {
    if (big() && dive.source === 'phone') return say('  Telefoon even weg. De klus wacht tot hij terug is.')
    if (dive.busy && dive.source === 'phone') {
      say('  Telefoon weggevallen, dus gestopt.')
      void stopAll()
    }
  },
}


/** Commands typed in this window: telefoon aan, uit, koppel, weg. Not by voice. */
/** Why the phone could not be switched on, so the same reason is given only once. */
let phoneProblem = ''
async function phoneCommand(what, again = false) {
  try {
    if (what === 'uit') {
      if (guide) endGuide()
      if (dive.busy && dive.source === 'phone') await stopAll()
      return say((await phoneOff()) ? 'Telefoon uit.' : 'De pagina is gestopt, maar Tailscale houdt het adres nog vast. Typ nog eens: telefoon uit')
    }
    if (what === 'weg') {
      phones.forgetAll()
      dive.remote?.sweep()
      if (dive.busy && dive.source === 'phone') await stopAll()
      return say('Alle gekoppelde telefoons zijn vergeten.')
    }
    if (!dive.remote) await turnOn(again)
    if (what === 'koppel' || !phones.list.length) process.stdout.write(`Koppelcode (15 minuten geldig): ${phones.newCode()}\n`)
  } catch (error) {
    if (!again || error.message !== phoneProblem) say(`Telefoon niet aangezet. ${error.message}`)
    phoneProblem = error.message
  }
}

/** Puts the page on the network. Throws with what stands in the way. */
async function turnOn(again) {
  if (!again) say('Telefoon aanzetten...')
  const { host, owner, self } = await tailscale.network()
  const server = await startRemote({ port: 0, host, owner, self, phones, hooks: phoneHooks, log })
  try {
    writeFileSync(PHONE_MARK, '')
    await tailscale.serve(server.port, host)
  } catch (error) {
    server.close()
    if ((await tailscale.unserve()).ok) rmSync(PHONE_MARK, { force: true })
    throw error
  }
  dive.remote = server
  dive.ownHost = host.replace(/:\d+$/, '').toLowerCase()
  showBypass()
  tell({ drawn: canvas.items.length > 0, ...(process.argv.includes('--opnieuw') ? { reply: 'Reflow Dive is net opnieuw gestart. Wat je daarvoor vroeg is misschien niet af.' } : {}) })
  let locked = null
  lockWatch = setInterval(async () => {
    const now = (await askAx('locked'))?.locked ?? locked ?? false
    if (now !== locked) tell({ locked: (locked = now) })
    void drawnNow()
  }, 4000)
  phoneProblem = ''
  say(`Telefoon aan. Open op je telefoon: https://${host}`)
  address = `https://${host}`
}

/** Where the page is, while it is on. */
let address = ''
/** The help that is open now, or null. */
let guide = null
const GUIDE_LASTS = 45 * 60_000
const CODE_LASTS = 14 * 60_000

/**
 * "Telefoon aan" or "telefoon koppel": looks what is missing, and shows one step at a time until a phone
 * is paired. When nothing is missing it only switches on, as before.
 */
async function helpWithPhone(what) {
  if (guide) return void (guide.page && win.openPath(guide.page))
  if (what === 'aan' && dive.remote && phones.list.length) return say(`De telefoon staat al aan. Open op je telefoon: ${address}`)
  const mine = (guide = { page: '', until: Date.now() + GUIDE_LASTS, paired: phones.list.length, code: '', codeAt: 0 })
  const known = what === 'aan' && mine.paired > 0
  let shownNow = ''
  while (mine === guide && Date.now() < mine.until) {
    let now = await tailscale.situation()
    // It worked with a phone before, so that one is there, also when it has another owner now.
    if (now.step === 'phone' && mine.paired) now = { ...now, step: 'ready' }
    if (now.step === 'ready' && !dive.remote) {
      await (phoneWork = phoneWork.then(() => (mine === guide && !dive.remote ? turnOn(shownNow !== '') : null)).catch((error) => (now = error.link ? { step: 'allow', link: error.link } : { step: 'problem', message: error.message })))
    }
    if (mine !== guide) return
    if (now.step === 'ready') {
      if (known || phones.list.length > mine.paired) now = { step: 'done' }
      else {
        if (Date.now() - mine.codeAt > CODE_LASTS) Object.assign(mine, { code: phones.newCode(), codeAt: Date.now() })
        now = { step: 'open', address, code: mine.code, away: now.away }
      }
    }
    // Nothing was missing, so there is nothing to show.
    if (known && now.step === 'done' && !mine.page) return void (guide = null)
    const key = JSON.stringify(now)
    if (key !== shownNow) {
      const first = !mine.page
      if (JSON.parse(shownNow || '{}').step !== now.step) {
        const words = STEPS[now.step].say(now)
        say(words)
        bar.show(words, 8000)
        // The code is never in the log.
        if (now.code) process.stdout.write(`Koppelcode (15 minuten geldig): ${now.code}\n`)
      }
      shownNow = key
      mine.page = writeHelp(now.step, now, new URL('./phone/icon.svg', import.meta.url).href)
      if (first) await win.openPath(mine.page)
    }
    if (now.step === 'done') return void (guide = null)
    await pause(now.step === 'allow' || now.step === 'problem' ? 8000 : 2500)
  }
  if (mine === guide) endGuide()
}
function endGuide() {
  guide = null
  writeHelp('over', {})
}
/** The page of the last time holds an old code. */
process.on('exit', () => {
  try {
    clearHelp()
  } catch {
    /* it is only a page */
  }
})

/** Takes the page off the network. Says whether that worked. Only touches what we put there. */
export async function phoneOff() {
  clearInterval(lockWatch)
  const was = dive.remote
  dive.remote = null
  dive.ownHost = ''
  was?.close()
  if (!was && !existsSync(PHONE_MARK)) return true
  const { ok } = await tailscale.unserve()
  if (ok) rmSync(PHONE_MARK, { force: true })
  return ok
}
/**
 * Turning the phone on and off happens one after another. The first is cleaning up what a
 * crash or a closed window left behind: nothing of ours listens there any more.
 */
let phoneWork = Promise.resolve()
export function tidyPhone() {
  if (phoneWasOn) phoneWork = phoneOff().catch(() => {})
}
/** "telefoon aan", "uit", "koppel" or "weg", typed in the window. */
export function phoneWord(word) {
  // What he says about it counts for the next start too.
  if (word === 'uit') writeFileSync(PHONE_OFF_MARK, '')
  else if (word !== 'weg') rmSync(PHONE_OFF_MARK, { force: true })
  if (word === 'uit') wantPhone = false
  if (word === 'aan' || word === 'koppel') return void helpWithPhone(word).catch((error) => say(`Telefoonhulp: ${error.message}`))
  phoneWork = phoneWork.then(() => phoneCommand(word))
}

/** With a phone that is paired it goes on at every start, unless he switched it off himself. */
export const phoneByItself = () => Boolean(phones?.list.length) && !existsSync(PHONE_OFF_MARK)

/** Switches the phone on, and tries again every minute until it works: Tailscale can be late. */
let wantPhone = false
export async function phoneOn() {
  wantPhone = true
  for (let tries = 0; wantPhone && !dive.remote; tries++) {
    if (tries) await pause(60_000)
    // Right after signing in, Tailscale needs a moment before it is connected.
    await tailscale.ready(60_000)
    if (!wantPhone || dive.remote) return
    phoneWork = phoneWork.then(() => phoneCommand('aan', tries > 0))
    await phoneWork
  }
}
