/**
 * DeskDive: starting it, and asking it to look, click, type and draw.
 */

import { spawn } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { pressBypass } from './bypass.mjs'
import { handle, stopAll } from './commands.mjs'
import { jsonLines } from './lines.mjs'
import { fail } from './log.mjs'
import { BAR_FILE, BIN, INSTALLER, REVIEW_SECONDS } from './settings.mjs'
import { halted, HALTED } from './state.mjs'
import * as win from './windows.mjs'
import { WINDOWS } from './windows.mjs'

/**
 * Reflow Dive runs its own copy of DeskDive. macOS screen capture times out (error 60)
 * for a second DeskDive started from the same path as one that has already captured.
 */
function deskdivePath() {
  const path = join(BIN, WINDOWS ? 'deskdive.exe' : 'deskdive')
  if (!existsSync(path)) fail(`Part of Reflow Dive is missing (DeskDive). Run ${INSTALLER} again.`)
  return path
}

const replies = new Map()
let lastId = 0

export let desk = null
/** Starts DeskDive. The two functions are for what the user does in its bar. */
export async function startMotor() {
  if (WINDOWS && !existsSync(BAR_FILE)) writeFileSync(BAR_FILE, 'compact 0 0\n')
  desk = spawn(deskdivePath(), ['mcp'], {
    stdio: ['pipe', 'pipe', 'ignore'],
    windowsHide: true,
    // Lets a spoken yes confirm an action. Claude has no way to reach this.
    // The bar file lets the user move the bar and pick its size, kept between runs.
    // On Windows it is started without any of the user's keys: it does not need them here.
    env: {
      ...(WINDOWS ? win.plainEnvironment(process.env) : process.env),
      DESKDIVE_HOST_CONFIRM: '1',
      DESKDIVE_BAR_FILE: BAR_FILE,
      // Long enough to answer from a phone in another room.
      DESKDIVE_REVIEW_SECONDS: String(REVIEW_SECONDS),
      // Which keys and texts need a yes is decided in risk.mjs, which knows what has the keyboard.
      ...(WINDOWS ? { DESKDIVE_HOST_TYPING: '1' } : {}),
    },
  })
  desk.on('exit', () => fail('Reflow Dive lost its connection to the screen (DeskDive closed). Start it again.'))
  process.on('exit', () => desk.kill())
  jsonLines(desk.stdout, (message) => {
    // Typed into the bar at the top of the screen.
    if (message.method === 'deskdive/typed') return void handle(message.params.text.trim())
    // The button in the bar. DeskDive does not count a press of its own or of the hands.
    if (message.method === 'deskdive/bypass') return pressBypass('pc')
    // Stop in the bar, or Escape twice. It counts like a spoken stop.
    if (message.method === 'deskdive/stopped') return void stopAll()
    replies.get(message.id)?.(message)
    replies.delete(message.id)
    // Somebody waits for that answer, without end. Starting again is better than hanging.
  }, () => fail('DeskDive gaf een onleesbaar antwoord. Start Reflow Dive opnieuw.'))
  await rpc('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'claude-dive', version: '0.1.0' },
  })
  desk.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n')
}

export function rpc(method, params) {
  const id = ++lastId
  desk.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
  return new Promise((resolve) => replies.set(id, resolve))
}

/** Calls a DeskDive tool. Throws with DeskDive's own words when it refuses. */
export async function deskdive(name, args = {}) {
  if (name === 'desktop_act' && halted()) throw new Error(HALTED)
  const { result, error } = await rpc('tools/call', { name, arguments: args })
  if (error) throw new Error(error.message)
  const text = result.content.find((block) => block.type === 'text')?.text ?? ''
  if (result.isError) throw new Error(text)
  return { info: JSON.parse(text), image: result.content.find((block) => block.type === 'image') }
}

/** Done for now: the mouse is the user's own again, and moving it does not wipe a drawing. */
export const rest = () => rpc('deskdive/rest', {}).catch(() => {})
