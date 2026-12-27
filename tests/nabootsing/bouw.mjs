/**
 * Makes a copy of src/ that runs without a computer to control: the motor, the reader, Claude,
 * the microphone and the phone are all pretend. The rest is the real text, so the order of things
 * can be tested. Gives the path of a file that starts it, and hands out what a test needs.
 */
import { appendFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const HERE = import.meta.dirname
const SRC = join(HERE, '..', '..', 'src')
const NEP = pathToFileURL(join(HERE, 'nep.mjs')).href
const PRETEND = ['@anthropic-ai/claude-agent-sdk', 'node:child_process', 'node:os', './speech.mjs', './windows.mjs', './remote.mjs', './tailscale.mjs', './live.mjs']

/** The start of listen.mjs, without the microphone, the keyboard and the phone. */
const START = `
import { bar } from './bar.mjs'
import * as claude from './claude.mjs'
import * as commands from './commands.mjs'
import * as asking from './asking.mjs'
import { lookUpNames } from './screen.mjs'
import { startMotor } from './motor.mjs'
import { startHands } from './handwork.mjs'
import { readStartMenu } from './opening.mjs'
import { phoneByItself, phoneHooks, phones } from './phone.mjs'
import { startReader } from './reader.mjs'
import { canvas } from './showing.mjs'
import * as guess from './guess.mjs'
import { onSentence, utterances } from './microphone.mjs'
import { dive, heardByPhone, inbox, news, speech, story } from './state.mjs'
import { listOf } from './steps.mjs'

await startMotor()
startReader()
startHands()
claude.startClaude()
await readStartMenu()
void claude.readReplies()

export { bar, canvas, heardByPhone, inbox, news, phoneByItself, phoneHooks, phones, speech, story }
export const { handle, stopAll, plainForClaude } = commands
export const { offer, guessing, doesAtOnce } = guess
/** The sound of the microphone, frame by frame. */
export const listen = () => utterances(onSentence)
export const listenTo = utterances
export const setRemote = (it) => (dive.remote = it)
export const bypassUntil = () => dive.bypassUntil
export const setBypassUntil = (at) => (dive.bypassUntil = at)
export const setOwnHost = (host) => (dive.ownHost = host)
export const lookNames = lookUpNames
export const theJob = () => dive.job
export const setRest = (ms) => (dive.bigEnded = claude.setIdle(Date.now() - ms))
export const state = () => {
  const { turn, handed, forgetting, finished, memory } = claude
  const { busy, interrupted, brokenOff, stops, lastReply, source, stoppedJob } = dive
  return { busy, turn, handed, quick: dive.quick !== null, forgetting, interrupted, brokenOff, finished, listOf, stops, lastReply, source, review: asking.review, stoppedJob, memory, answer: canvas.answer?.words ?? '' }
}
`

export function build() {
  const folder = join(tmpdir(), `claude-dive-nabootsing-${process.pid}`)
  // Empty files: the program looks whether they are there, and starts the pretend ones.
  mkdirSync(join(folder, '.claude-dive', 'bin'), { recursive: true })
  for (const name of ['names.cs', 'hands.cs']) writeFileSync(join(folder, name), '')
  for (const name of ['deskdive.exe', 'names.exe', 'hands.exe']) writeFileSync(join(folder, '.claude-dive', 'bin', name), '')
  const pretend = (text) => text.replace(/ from '([^']+)'/g, (all, name) => (PRETEND.includes(name) ? ` from '${NEP}'` : /^(?:node:|\.\/)/.test(name) ? all : ` from '${import.meta.resolve(name)}'`))
  for (const name of readdirSync(SRC).filter((file) => file.endsWith('.mjs') && file !== 'listen.mjs')) {
    // Everything can be read from outside, so a test can look at what is going on.
    writeFileSync(join(folder, name), pretend(readFileSync(join(SRC, name), 'utf8')).replace(/^(?=(?:const|let|function|async function|class) )/gm, 'export '))
  }
  // Only a module itself can change what it holds.
  appendFileSync(join(folder, 'claude.mjs'), '\nexport const setIdle = (at) => (idleSince = at)\n')
  const file = join(folder, 'start.mjs')
  writeFileSync(file, START)
  return { file, folder }
}
