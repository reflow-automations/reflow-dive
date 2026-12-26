/**
 * The program that reads the names of buttons and fields: names.cs, or names.swift on a Mac.
 */

import { execFileSync, spawn } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { muted, setMuted } from './bar.mjs'
import { t } from './dutch.mjs'
import { jsonLines } from './lines.mjs'
import { say } from './log.mjs'
import { BIN } from './settings.mjs'
import * as win from './windows.mjs'
import { WINDOWS } from './windows.mjs'

/** Builds the reader the first time, and again whenever its source changes. */
export function nameReader() {
  const source = fileURLToPath(new URL(WINDOWS ? './names.cs' : './names.swift', import.meta.url))
  const built = join(BIN, WINDOWS ? 'names.exe' : 'names')
  if (!existsSync(built) || statSync(source).mtimeMs > statSync(built).mtimeMs) {
    say('Building the accessibility reader. This happens once.')
    if (WINDOWS) win.buildNameReader(source, built)
    else execFileSync('swiftc', ['-O', source, '-o', built], { stdio: 'ignore' })
  }
  return built
}

const axReplies = new Map()
let lastQuestion = 0
let ax = null
let axStarts = 0
let axBegun = 0

process.on('exit', () => ax?.kill())

/** Starts the reader, and again when it has died: without it nobody knows what a click presses. */
export function startReader() {
  try {
    // Counted from the start again when it ran well for a while.
    if (Date.now() - axBegun > 5 * 60_000 && axStarts) axStarts = 1
    axStarts++
    axBegun = Date.now()
    const reader = spawn(nameReader(), WINDOWS ? ['--hotkey'] : [], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true })
    ax = reader
    const lost = () => {
      if (ax !== reader) return
      ax = null
      for (const answer of axReplies.values()) answer({ error: 'the reader stopped' })
      axReplies.clear()
      if (WINDOWS) setTimeout(startReader, axStarts < 10 ? 500 : 30_000)
    }
    reader.on('exit', lost)
    reader.on('error', lost)
    reader.stdin.on('error', () => {})
    jsonLines(reader.stdout, (reply) => {
      if (reply.event === 'microphone') return setMuted(!muted)
      if (reply.event === 'hotkey') return void (reply.key && axStarts === 1 && say(`  ${reply.key}: ${t('microphone on or off', 'microfoon aan of uit')}`))
      axReplies.get(reply.id)?.(reply)
      axReplies.delete(reply.id)
    })
  } catch {
    say('No accessibility reader, so working from pictures only.')
  }
}

/** Asks the reader something. Null when it is missing, slow or has no answer. */
export function askAx(cmd, extra = {}) {
  if (!ax) return Promise.resolve(null)
  const id = ++lastQuestion
  // After two seconds nobody waits for it, and then it must not happen any more either.
  ax.stdin.write(`${JSON.stringify({ id, cmd, ...extra, until: Date.now() + 2000 })}\n`)
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      axReplies.delete(id)
      resolve(null)
    }, 2000)
    axReplies.set(id, (reply) => {
      clearTimeout(timer)
      resolve(reply.error ? null : reply)
    })
  })
}
