/**
 * The page on the phone.
 */

import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { PICTURE } from './aim.mjs'
import { refuse, review, sendDraft, showDraft, YES_LASTS } from './asking.mjs'
import { muted, setMuted } from './bar.mjs'
import { big } from './bigjob.mjs'
import { handle, stopAll } from './commands.mjs'
import * as dutch from './dutch.mjs'
import { Camera } from './live.mjs'
import { log, say } from './log.mjs'
import { rpc } from './motor.mjs'
import { askAx, nameReader } from './reader.mjs'
import { Phones, startRemote } from './remote.mjs'
import { glance, likelyWords, lookAhead, lookUpNames, observe } from './screen.mjs'
import { PHONE_MARK, phoneWasOn } from './settings.mjs'
import { canvas, drawnNow, wipe } from './showing.mjs'
import { whisperReady, whisperTranscribe } from './speech.mjs'
import { dive, pause, refresh, speech, tell } from './state.mjs'
import { listOf, otherScreen } from './steps.mjs'
import * as tailscale from './tailscale.mjs'
import * as win from './windows.mjs'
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
process.on('exit', () => camera?.stop())
async function liveScreen(seen) {
  if (!dive.remote || dive.remote.state.locked) return null
  camera ??= new Camera(nameReader)
  const shot = await camera.take(seen, await drawnNow())
  if (!shot || !dive.remote || dive.remote.state.locked) return null
  return { same: Boolean(shot.same), tag: shot.tag, screens: shot.screens, screen: shot.screen, type: 'image/jpeg', data: shot.image && Buffer.from(shot.image, 'base64') }
}

export const phones = WINDOWS ? new Phones(join(homedir(), '.claude-dive/phones.json')) : null
let lockWatch = null

const phoneHooks = {
  /** `about`: when it was said, which press of the button it belongs to, and whether that goes on. */
  async talk(audio, type, { said, pressed, press, more }) {
    const [mine, during, ended] = [dive.stops, listOf, Date.now()]
    if (press !== speech.press) Object.assign(speech, { press, writing: 0, lost: false })
    speech.open = more
    speech.at = Date.now()
    speech.writing++
    let counted = false
    const written = () => {
      if (!counted && speech.press === press) speech.writing--
      counted = true
    }
    usedByPhone()
    if (!whisperReady()) {
      written()
      return refresh({ reply: 'Spraak doet het nu even niet. Typen werkt wel.' })
    }
    tell({ status: 'Ik schrijf op wat je zei', heard: '', reply: '' })
    // The last piece: by the time it is written out, the picture is there.
    if (!more) lookAhead()
    const { text, sure } = await whisperTranscribe(audio, type, likelyWords()).catch(() => ({ text: null }))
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
    await handle(text, { from: 'phone', mine, saidAt: said, during, press, pressedAt: pressed, ended, sure, registered: written }).finally(written)
  },
  /** The button went down. */
  pressed: lookUpNames,
  /** Which press goes on, if any. Letting go can get lost on a bad connection. */
  here(press) {
    if (speech.open && press !== speech.press && Date.now() - speech.at > 3000) speech.open = false
  },
  released(press) {
    if (press === speech.press) speech.open = false
  },
  async wipe() {
    usedByPhone()
    // DeskDive does not draw while a question is open, so then it waits for the answer.
    if (review !== null) dive.wipeLater = true
    else await wipe()
  },
  async text(words) {
    usedByPhone()
    await handle(words, { from: 'phone' })
  },
  async answer(id, yes) {
    log(`phone answered ${yes ? 'yes' : 'no'}`)
    if (dive.draft && id === dive.draft.id) {
      if (!yes) return void (await refuse())
      if (!dive.draft.asked || Date.now() - dive.draft.shownAt > YES_LASTS) return showDraft()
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
    usedByPhone()
    return handle('dat ging fout', { from: 'phone' })
  },
  lock: () => win.lockComputer(),
  screen: phoneScreen,
  live: liveScreen,
  /** The user picked another screen on the phone. Not in the middle of a job: that types there. */
  async view(number) {
    if (dive.busy || review !== null) return false
    usedByPhone()
    dive.source = 'phone'
    try {
      await otherScreen(number)
      return true
    } catch ({ message }) {
      const why = /no window is open/.test(message) ? `Op scherm ${number} staat geen open venster.` : /screens?\b.*(?:switched off|only)|only one screen|only \d+ screens/.test(message) ? 'Dat scherm is er nu niet.' : `Naar scherm ${number} gaan lukte niet.`
      tell({ reply: why })
      return false
    }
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

/** Whoever is at home must not give commands while the user is somewhere else. */
function usedByPhone() {
  if (!muted) setMuted(true)
}

/** Commands typed in this window: telefoon aan, uit, koppel, weg. Not by voice. */
/** Why the phone could not be switched on, so the same reason is given only once. */
let phoneProblem = ''
async function phoneCommand(what, again = false) {
  try {
    if (what === 'uit') {
      if (dive.busy && dive.source === 'phone') await stopAll()
      return say((await phoneOff()) ? 'Telefoon uit.' : 'De pagina is gestopt, maar Tailscale houdt het adres nog vast. Typ nog eens: telefoon uit')
    }
    if (what === 'weg') {
      phones.forgetAll()
      dive.remote?.sweep()
      if (dive.busy && dive.source === 'phone') await stopAll()
      return say('Alle gekoppelde telefoons zijn vergeten.')
    }
    if (!dive.remote) {
      if (!again) say('Telefoon aanzetten...')
      const { host, owner } = await tailscale.network()
      const server = await startRemote({ port: 0, host, owner, phones, hooks: phoneHooks, log })
      try {
        writeFileSync(PHONE_MARK, '')
        await tailscale.serve(server.port, host)
      } catch (error) {
        server.close()
        if ((await tailscale.unserve()).ok) rmSync(PHONE_MARK, { force: true })
        throw error
      }
      dive.remote = server
      tell({ drawn: canvas.items.length > 0, ...(process.argv.includes('--opnieuw') ? { reply: 'Reflow Dive is net opnieuw gestart. Wat je daarvoor vroeg is misschien niet af.' } : {}) })
      let locked = null
      lockWatch = setInterval(async () => {
        const now = (await askAx('locked'))?.locked ?? locked ?? false
        if (now !== locked) tell({ locked: (locked = now) })
        void drawnNow()
      }, 4000)
      phoneProblem = ''
      say(`Telefoon aan. Open op je telefoon: https://${host}`)
    }
    if (what === 'koppel' || !phones.list.length) process.stdout.write(`Koppelcode (15 minuten geldig): ${phones.newCode()}\n`)
  } catch (error) {
    if (!again || error.message !== phoneProblem) say(`Telefoon niet aangezet. ${error.message}`)
    phoneProblem = error.message
  }
}

/** Takes the page off the network. Says whether that worked. Only touches what we put there. */
export async function phoneOff() {
  clearInterval(lockWatch)
  const was = dive.remote
  dive.remote = null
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
  if (word === 'uit') wantPhone = false
  phoneWork = phoneWork.then(() => phoneCommand(word))
}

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
