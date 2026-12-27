/**
 * A big job: how Claude goes on with it, and how the user can steer it.
 */

import { randomUUID } from 'node:crypto'
import { bar, setMuted } from './bar.mjs'
import * as brief from './brief.mjs'
import { given, session, wake } from './claude.mjs'
import { aboutNow, stopAll } from './commands.mjs'
import { Job, looksBig as many } from './job.mjs'
import { log } from './log.mjs'
import { startMenu } from './opening.mjs'
import { quickSteps } from './quick.mjs'
import { namesNow } from './screen.mjs'
import { BIG_EFFORT, BIG_MODEL, EFFORT } from './settings.mjs'
import { dive, halted, inbox, own, pause, refresh, story, usage } from './state.mjs'
import { simple } from './steps.mjs'

/** A drawing gets better from looking at it, and not from thinking long before the first line. So it begins small. */
export const looksBig = (text) => (many(text) === 'making' && brief.DRAWS.test(text) ? '' : many(text))

export const big = () => (dive.job?.runs ? dive.job : null)
/** With more than this in its memory, Claude goes on with a job from its card and a new picture. */
export const BIG_MEMORY = 150_000
/** Right after a big job he often wants something changed in it, so the memory stays this long. */
export const AFTER_BIG = 120_000

/** What Claude works with now. startClaude() fills it in. */
export const gear = {}
/** Another gear before a command, or between two calls. When it fails the old one is good enough. */
export async function shift(up) {
  const [model, effort] = up ? [BIG_MODEL ?? usage.model, BIG_EFFORT] : [usage.model, EFFORT]
  try {
    if (model !== gear.model) await session.setModel(model)
    if (effort !== gear.effort) await session.applyFlagSettings({ effortLevel: effort })
    Object.assign(gear, { model, effort })
  } catch (error) {
    log(`still ${gear.model} at ${gear.effort}: ${error.message}`)
  }
}

/**
 * Messages for Claude while it works. commands() gives them to Claude Code, which hands them over
 * when the call that runs has ended, in the same turn. So they have to be on their way before that
 * call gives its result. Never use session.streamInput() for this: that closes the line afterwards.
 */
export const asides = []
/** The numbers of the ones Claude Code has. After a stop it can still have one waiting. */
export const passed = new Set()
function aside(text) {
  const uuid = randomUUID()
  return new Promise((sent) => {
    asides.push({ message: { type: 'user', message: { role: 'user', content: [{ type: 'text', text }] }, parent_tool_use_id: null, uuid }, sent: () => sent(passed.add(uuid)) })
    wake?.()
  })
}

/** It takes more than it seemed. From here it gets the time and the care of a big job. */
export async function becomesBig() {
  dive.job = new Job(dive.working, { why: 'it grew' })
  Object.assign(dive.job, { number: given, calls: story.now?.rounds ?? 0 })
  if (story.now) story.now.big = true
  log(`a big job after all: ${dive.working}`)
  await shift(!brief.DRAWS.test(dive.working))
  await aside(`[${brief.BIG_RULES}]`)
}

/** What was said during a job goes along between two calls, in his own words. */
export async function passOn() {
  const said = inbox.filter((piece) => !piece.whole && !piece.later && piece.stops === dive.stops)
  if (!said.length) return
  for (const piece of said) inbox.splice(inbox.indexOf(piece), 1)
  // From here a phone has a say in it, so its stricter rules count.
  if (said.some(({ from }) => from === 'phone')) dive.source = 'phone'
  const words = said.map(({ text }) => text).join(' ')
  big()?.hear(words)
  dive.midAnswer = /\?\s*$/.test(words) || /^(?:(?:oke|en|maar|claude|zeg|he|hey)[ ,]+)*(?:wat|wie|waar|waarom|hoe|hoeveel|welke?|wanneer)\b/i.test(words)
  const hints = brief.hintsFor(words, { items: namesNow, apps: startMenu.map(({ name }) => name), own: own.read().lines }).map((line) => `[${line}]\n`).join('')
  await aside(`${hints}[Said while you work. When it is about this job, work it in and go on. When it is something else and quick, do it now and then go on where you were. When it is a question, first answer it in one short sentence, as text before your next call, and then go on. When it is not meant for you, go on]\n${words}`)
}

/** A phone that is away sees nothing and cannot stop it. So a big job holds still until it is back. */
const AWAY = 15 * 60_000
export async function phoneBack() {
  if (!big() || dive.source !== 'phone' || !dive.remote || dive.remote.connected()) return 0
  const begun = Date.now()
  log('the phone is away, so the job holds still')
  while (!halted() && dive.remote && !dive.remote.connected() && Date.now() - begun < AWAY) await pause(250)
  const gone = Date.now() - begun
  big()?.wait(gone)
  // It counts at once. Waiting for it here would be waiting for itself.
  if (!halted() && !dive.remote?.connected()) void stopAll()
  return gone
}

/** Sound and the microphone need no mouse, so they do not wait for the job. */
export async function onTheSide({ text, badly }) {
  const steps = big() && !badly ? quickSteps(text, aboutNow()) : null
  if (!steps?.every((step) => step.sound || step.microphone === false)) return false
  let reply = 'Klaar.'
  for (const step of steps) {
    if (step.sound) await simple('sound', step.sound).catch(() => (reply = 'Dat lukte niet.'))
    else setMuted(true)
  }
  bar.show(reply, 2500)
  refresh({ reply })
  return true
}
