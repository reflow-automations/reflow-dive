/**
 * The microphone of the computer, and where a sentence ends.
 */

import { spawn } from 'node:child_process'
import process from 'node:process'
import { review } from './asking.mjs'
import { bar, muted } from './bar.mjs'
import { aboutNow, handle } from './commands.mjs'
import * as dutch from './dutch.mjs'
import * as guess from './guess.mjs'
import { fail, log, say } from './log.mjs'
import { quickSteps } from './quick.mjs'
import { askAx } from './reader.mjs'
import { likelyWords, lookAhead, lookUpNames } from './screen.mjs'
import { quickHasTime, quickTranscribe, whisperHasTime, whisperTranscribe } from './speech.mjs'
import { phoneByItself } from './phone.mjs'
import { phoneWanted } from './startup.mjs'
import { BADLY, dive, heardByPhone } from './state.mjs'
import { listOf } from './steps.mjs'
import { WINDOWS } from './windows.mjs'
import { approves, isStop } from './words.mjs'

const RATE = 16_000
const FRAME_MS = 30
const FRAME_BYTES = (RATE * 2 * FRAME_MS) / 1000
const frames = (ms) => Math.round(ms / FRAME_MS)
const PRE_ROLL = frames(600)
const START = frames(120)
/** A pause this long ends a phrase. Short, so work starts while you keep talking. */
const END = frames(dutch.DUTCH ? 650 : 450)
const MIN_VOICED = frames(300)
/** "Stop", "ja" and "nee" are shorter. Anything else this short is a tick or a cough. */
const SHORTEST = frames(150)
/** After this pause the words so far are written out on the side. They tell what the pause means. */
const EARLY = frames(240)
/** After this one the quick listener writes them out, so that Claude can begin. See guess.mjs. */
const QUICK = frames(120)
/** When Claude has begun already, waiting a little longer costs nothing, and cuts fewer sentences in two. */
const BEGUN = frames(850)
/** A sentence that is clearly not finished gets this much time to go on. */
const LATEST = frames(1800)
const MAX_LENGTH = frames(25_000)

/** "Stop" and a whole simple command need no longer pause. A half sentence gets a longer one. */
function pauseMeans(text) {
  if (isStop(text)) return 'over'
  if (approves(text) || dutch.meansNo(text)) return 'usual'
  // A whole command first: "scherm een" ends in a word that can also be the start of more.
  if (!dive.busy && review === null && !dive.draft?.asked && !dive.lastReply.endsWith('?') && quickSteps(text, aboutNow())) return 'over'
  return dutch.halfSentence(text) ? 'not finished' : 'usual'
}

function loudness(frame) {
  let sum = 0
  for (let i = 0; i < frame.length; i += 2) sum += frame.readInt16LE(i) ** 2
  return Math.sqrt(sum / (frame.length / 2))
}

function wav(pcm) {
  const head = Buffer.alloc(44)
  head.write('RIFF', 0)
  head.writeUInt32LE(36 + pcm.length, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(1, 22)
  head.writeUInt32LE(RATE, 24)
  head.writeUInt32LE(RATE * 2, 28)
  head.writeUInt16LE(2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36)
  head.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([head, pcm])
}

/** Cuts the open microphone into utterances, against a floor that follows the room. */
export function utterances(onUtterance) {
  let floor = 150
  let recent = []
  let clip = null
  /** How much of the clip is from before his first word. When he began to talk decides what a "ja" is for. */
  let lead = 0
  let loudRun = 0
  let quietRun = 0
  let voiced = 0
  let count = 0
  /** The words so far, written out in a pause: { words, text, means }. Gone when he talks on. */
  let early = null
  /** The same from the quick listener: { text, sure, atOnce }. It is asked once in every pause. */
  let quick = null
  /** Loud frames in a row, and soft ones after the words were sent to be written out. */
  let run = 0
  let soft = 0
  /** Where he went on after a pause that would have ended an ordinary sentence. */
  let again = 0

  /** Says which recording some words are from. */
  let key = Symbol('recording')

  return (frame) => {
    if (muted) {
      if (guess.guessing()) void guess.drop('the microphone went off', 'pc')
      clip = early = quick = null
      again = run = soft = 0
      recent = []
      return
    }
    const level = loudness(frame)
    const loud = level > Math.max(floor * 3, 250)
    // That sentence is certain already, so this frame can be the start of something new.
    if (clip && quick?.atOnce) finish()
    if (++count % 2 === 0) bar.sound(level, floor, Boolean(clip) && quietRun < 10)
    if (!clip) {
      floor = level < floor ? floor * 0.9 + level * 0.1 : floor * 0.995 + level * 0.005
      recent.push(frame)
      if (recent.length > PRE_ROLL) recent.shift()
      loudRun = loud ? loudRun + 1 : 0
      if (loudRun >= START) {
        // Right after another sentence there is less in front of the first word.
        lead = recent.length - loudRun
        clip = recent
        recent = []
        voiced = loudRun
        quietRun = 0
        lookUpNames()
      }
      return
    }
    clip.push(frame)
    run = loud ? run + 1 : 0
    if (loud) voiced++
    // In the long pause after half a sentence one tick in the room is not a voice.
    if (loud && (quietRun < END || run >= START)) {
      if (quietRun >= END) again = clip.length - run
      quietRun = 0
      early = quick = null
      // One tick in the room is not a voice, but this is: he goes on.
      if (run >= START && guess.guessing()) void guess.drop('he goes on', 'pc')
    } else quietRun++
    // Soft words after the loud ones belong to the sentence too. Then the whole clip counts.
    // Later than that it is the start of something new.
    if (!early) soft = 0
    else if (quietRun < END && level > Math.max(floor * 1.8, 150)) soft++
    if (early && soft >= frames(150)) early = { failed: true }
    if (!quick && quietRun >= QUICK && quietRun < END && voiced >= SHORTEST && quickHasTime()) {
      const mine = (quick = {})
      const [recording, { stops }] = [key, dive]
      const [begun, ended] = [Date.now() - (clip.length - lead) * FRAME_MS, Date.now() - quietRun * FRAME_MS]
      const long = voiced >= MIN_VOICED
      if (long) lookAhead()
      if (long && WINDOWS && !dive.busy) dive.pointed = askAx('pointer')
      const locked = WINDOWS ? askAx('locked') : null
      const heard = quickTranscribe(wav(Buffer.concat(clip)), 'audio/wav', likelyWords())
      mine.done = heard.catch(() => {})
      heard.then(async ({ text, sure }) => {
        // He talked on while it was written out, so it is only a part.
        if (quick !== mine || !text || (await locked)?.locked || quick !== mine) return
        if (guess.doesAtOnce(text, sure)) Object.assign(mine, { atOnce: true, words: { text, sure } })
        else if (long && !heardByPhone(text, begun, ended)) await guess.offer(text, { key: recording, stops, saidAt: begun, ended, sure, still: () => quick === mine })
      }).catch(() => {})
    }
    if (quietRun === EARLY && voiced >= MIN_VOICED && whisperHasTime()) {
      // One after the other: at the same time on one card they make each other slow.
      const sound = wav(Buffer.concat(clip))
      const write = () => whisperTranscribe(sound, 'audio/wav', likelyWords())
      const mine = (early = { words: quick?.done ? quick.done.then(write) : write() })
      mine.words.then(({ text }) => Object.assign(mine, { text, means: pauseMeans(text) }), () => Object.assign(mine, { failed: true }))
      if (!quick) lookAhead()
      if (WINDOWS && !dive.busy && !quick) dive.pointed = askAx('pointer')
    }
    // While the words are on their way there is nothing to win by ending it.
    const enough = !early || early.failed ? END : early.means === undefined ? LATEST : { over: EARLY, 'not finished': LATEST }[early.means] ?? (guess.guessing() ? BEGUN : END)
    // Not in the middle of a sound that can be his voice again: a moment later that is known.
    if ((quietRun >= enough && !run) || clip.length >= MAX_LENGTH) finish()
  }

  function finish() {
    // The clip starts a little before the first word.
    if (voiced >= SHORTEST) onUtterance(quick?.atOnce ? Promise.resolve(quick.words) : early && !early.failed ? early.words : wav(Buffer.concat(clip)), Date.now() - (clip.length - lead) * FRAME_MS, Date.now() - quietRun * FRAME_MS, again ? wav(Buffer.concat(clip.slice(Math.max(0, again - frames(300))))) : null, voiced < MIN_VOICED, key)
    else void guess.drop('it was no sentence', 'pc')
    key = Symbol('recording')
    early = quick = null
    again = run = soft = 0
    clip = null
    loudRun = 0
  }
}

/** The phone is on, or is about to be. */
const phoneToo = () => Boolean(dive.remote) || phoneWanted || phoneByItself()

/** The microphone picked in Windows. ffmpeg has no word for "the default one" there. */
async function windowsMicrophone() {
  const name = process.env.CLAUDE_DIVE_MIC ?? (await askAx('microphone'))?.device
  if (!name && phoneToo()) return null
  if (!name) fail('No microphone found. Pick one under Settings > System > Sound, or put its name in CLAUDE_DIVE_MIC.')
  if (!micGone) say(`Microphone: ${name}`)
  return ['-f', 'dshow', '-audio_buffer_size', '50', '-i', `audio=${name}`]
}

/** The running ffmpeg, and whether it was said that the microphone is gone. */
let mic = null
let micGone = false
process.on('exit', () => mic?.kill())
async function openMicrophone(onFrame) {
  const at = process.argv.indexOf('--input')
  const sound = at > 0 ? ['-re', '-i', process.argv[at + 1]] : WINDOWS ? await windowsMicrophone() : ['-f', 'avfoundation', '-i', ':default']
  // The phone does not need this microphone: a headset that went along must not end everything.
  const optional = at < 0 && phoneToo()
  const again = (why) => {
    if (!micGone) say(`Microfoon van de pc doet het niet (${why}). Ik probeer het af en toe weer.`)
    micGone = true
    setTimeout(() => void openMicrophone(onFrame), 30_000)
  }
  if (!sound) return again('geen microfoon gevonden')
  const tape = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', ...sound, '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-'], { windowsHide: true })
  mic = tape
  let rest = Buffer.alloc(0)
  tape.stdout.on('data', (data) => {
    micGone = false
    rest = Buffer.concat([rest, data])
    while (rest.length >= FRAME_BYTES) {
      onFrame(rest.subarray(0, FRAME_BYTES))
      rest = rest.subarray(FRAME_BYTES)
    }
  })
  tape.stderr.on('data', (data) => micGone || log(`microphone: ${data.toString().trim().slice(0, 300)}`))
  tape.on('error', (error) => optional ? again(error.message) : fail(`ffmpeg is needed for the microphone: ${WINDOWS ? 'winget install Gyan.FFmpeg' : 'brew install ffmpeg'}`))
  tape.on('exit', (code) => {
    if (at < 0 && phoneToo()) return again(code)
    if (at < 0) fail(`The microphone stopped (${code}). Check that this terminal is allowed under ${WINDOWS ? 'Settings > Privacy & security > Microphone' : 'System Settings > Privacy & Security > Microphone'}.`)
  })
}

/** A sentence is over: writes it out when that was not done yet, and hands it on. */
export function onSentence(clip, begun, ended, tail, brief, key) {
  const [mine, during] = [dive.stops, listOf]
  // Behind a locked screen nobody is talking to the computer.
  const locked = WINDOWS ? askAx('locked') : null
  const write = (sound) => whisperTranscribe(sound, 'audio/wav', likelyWords())
  const whole = () => (Buffer.isBuffer(clip) ? write(clip) : clip)
  // "Ga naar de", a pause, "stop": those last words stand on their own.
  const alone = ({ text }) => isStop(text) || dutch.corrects(text) || dutch.meansNo(text)
  const words = tail ? write(tail).then((last) => (alone(last) ? last : whole()), whole) : whole()
  words.then(async ({ text, sure }) => ((!isStop(text) && heardByPhone(text, begun, ended)) || (await locked)?.locked || dutch.isNoise(text) || (brief && !(sure > BADLY && (isStop(text) || dutch.meansNo(text) || approves(text)))) ? void guess.drop('it was not for the computer', 'pc') : handle(text, { mine, saidAt: begun, during, ended, sure, key })), (err) => {
    void guess.drop('it could not be heard', 'pc')
    say(`  Could not hear that: ${err.message}`)
  })
}

/** Listens from now on. */
export const startListening = () => openMicrophone(utterances(onSentence))
