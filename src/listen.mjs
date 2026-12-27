/**
 * Reflow Dive: silent, hands-free control of this Mac or Windows PC from one terminal.
 *
 *   microphone → local Whisper → your own Claude Code → DeskDive
 *
 * No browser, no voice, no sounds. It listens the whole time it is running and
 * acts on each phrase as it is spoken, so work starts before you finish talking.
 *
 * Claude gets one tool, `do`: a short list of steps that runs in order and comes
 * back with a fresh picture of the screen. Every command also carries a picture.
 * Each picture comes with the names and positions of the buttons and fields in the
 * front window, read from the accessibility tree by names.swift (macOS) or names.cs
 * (Windows), so they can be
 * clicked by name. Apps that expose no names are worked from the picture alone.
 *
 * Text can be typed into Claude Code sessions in the VS Code terminal. It is shown
 * here first and Return waits for a yes. Plain shells are always blocked: see
 * "typing into terminals" below.
 * That keeps the number of round trips, which is where the time goes, to a minimum.
 *
 * Type a command instead of speaking it, or: stop, mute, unmute, quit.
 * Pass --input <audio file> to feed a recording in place of the microphone.
 */

import process from 'node:process'
import { createInterface } from 'node:readline'
import { bar, setMuted } from './bar.mjs'
import { showBypass } from './bypass.mjs'
import { readReplies, startClaude } from './claude.mjs'
import { handle } from './commands.mjs'
import { t } from './dutch.mjs'
import { startHands } from './handwork.mjs'
import { fail, say } from './log.mjs'
import { startListening } from './microphone.mjs'
import { startMotor } from './motor.mjs'
import { readStartMenu } from './opening.mjs'
import { phoneByItself, phoneOff, phoneOn, phones, phoneWord, tidyPhone } from './phone.mjs'
import { startReader } from './reader.mjs'
import { INSTALLER } from './settings.mjs'
import { startWhisper, whisperReady, whisperUnavailable } from './speech.mjs'
import { keepGoing, phoneWanted, takeOver } from './startup.mjs'
import { usage } from './state.mjs'
import { WINDOWS } from './windows.mjs'

if (WINDOWS && process.argv.includes('--opstart')) {
  await keepGoing()
  process.exit(0)
}
// Its own window has to say what it is: commands are never typed in here.
process.title = 'Reflow Dive'
await takeOver()
await startMotor()
startReader()
if (WINDOWS) startHands()
startClaude()
if (WINDOWS) void readStartMenu()
tidyPhone()

startWhisper()
while (!whisperReady()) {
  if (whisperUnavailable()) fail(`Local speech-to-text is missing. Run ${INSTALLER} again.`)
  await new Promise((resolve) => setTimeout(resolve, 100))
}
await startListening()

createInterface({ input: process.stdin }).on('line', (line) => {
  const text = line.trim()
  if (/^(quit|exit)$/i.test(text)) return void phoneOff().finally(() => process.exit(0))
  if (/^(mute|unmute)$/i.test(text)) return setMuted(text.toLowerCase() === 'mute')
  const about = WINDOWS && text.match(/^telefoon(?: (aan|uit|koppel|weg))?$/i)
  if (about) return phoneWord((about[1] ?? 'aan').toLowerCase())
  void handle(text)
})
for (const signal of ['SIGINT', 'SIGHUP', 'SIGBREAK']) process.on(signal, () => void phoneOff().finally(() => process.exit(0)))
// One command that goes wrong must not take the rest with it.
process.on('unhandledRejection', (error) => say(`  Error: ${error?.message ?? error}`))

say(t(`Reflow Dive is listening · ${usage.model}. Just talk. Type stop, mute, unmute or quit.`, `Reflow Dive luistert · ${usage.model}. Praat maar. Of typ: stop, mute, unmute of quit.`))
bar.rest()
if (WINDOWS) showBypass()
if (phoneWanted || phoneByItself()) void phoneOn()
else if (phones?.list.length) say('De telefoon staat uit. Zeg of typ: telefoon aan')
await readReplies().catch((error) => fail(`${t('Claude Code has stopped', 'Claude Code is gestopt')}: ${error?.message ?? error}`))
fail(t('Claude Code has stopped. Start Reflow Dive again.', 'Claude Code is gestopt. Start Reflow Dive opnieuw.'))
