/**
 * A command in a terminal. Text is never typed into one, because a line can run by itself. This is the
 * only way: one line, shown whole to the user first, and after his yes typed and started.
 *
 * It asks every time, also while the bypass is on: a command can do anything, and a page that Claude
 * reads could try to make it start one.
 */

import { yesFirst } from './asking.mjs'
import { deskdive } from './motor.mjs'
import { act, ADMIN } from './pointing.mjs'
import { askAx } from './reader.mjs'
import * as risk from './risk.mjs'
import { hideAnswer, showOnScreen } from './showing.mjs'
import { dive, halted, HALTED, pause } from './state.mjs'
import { keyboardOwner } from './terminals.mjs'
import * as win from './windows.mjs'

/** The last line that has something on it, and all of the text without spaces, however it is wrapped. */
async function screenText() {
  const text = (await askAx('prompt'))?.text
  if (typeof text !== 'string') return null
  const line = text.split('\n').map((one) => one.trimEnd()).filter(Boolean).at(-1) ?? ''
  return { text, line, bare: text.replace(/\s+/g, '') }
}

/** Reflow Dive listens in a window of its own. What is typed there is a command of the user himself. */
const isOwn = (front, text = '') => /\breflow dive\b/i.test(front.window ?? '') || /Reflow Dive (?:luistert|is listening)/.test(text)

/** The terminal with the keyboard, or an error that says what to do. */
async function terminal() {
  const front = await askAx('focus')
  if (!front) throw new Error('BLOCKED: nobody could tell which window has the keyboard. Nothing was typed')
  if (front.admin) throw new Error(ADMIN)
  if (dive.expected && front.process !== dive.expected) throw new Error(`BLOCKED: ${front.app || front.process} jumped to the front, so nothing was typed. Go back to the right window first`)
  if (isOwn(front)) throw new Error('BLOCKED: this is the window of Reflow Dive itself. Open another one with open_app "Windows PowerShell". Nothing was typed')
  if (!win.isTerminal(front)) {
    const owner = win.isEditor(front) || win.saysTerminal(front) ? await keyboardOwner() : {}
    if (owner.session) throw new Error('BLOCKED: this is a session of Claude Code. Use type there. Nothing was typed')
    if (!/^terminal \d/i.test(front.label ?? '') || front.role !== 'AXTextArea') throw new Error('there is no terminal in front. Use open_app "Windows PowerShell" first. Nothing was typed')
  }
  return front
}

const place = (front) => [front?.process, front?.hwnd, front?.control, front?.label?.match(/^Terminal \d+/)?.[0]].join('|')

export async function runCommand(command) {
  const line = command.trim()
  const why = risk.badCommand(line)
  if (why) throw new Error(`BLOCKED: ${why}. Nothing was typed`)
  const front = await terminal()
  // A window that has just opened shows its first line a moment later.
  let before = await screenText()
  for (const until = Date.now() + 8000; !(before && risk.atPrompt(before.line)) && Date.now() < until && !halted(); before = await screenText()) await pause(250)
  if (halted()) throw new Error(HALTED)
  if (isOwn(front, before?.text)) throw new Error('BLOCKED: this is the window of Reflow Dive itself. Nothing was typed')
  if (!before) throw new Error('the text of this terminal cannot be read, so nothing was typed. Try Windows Terminal or PowerShell')
  if (!risk.atPrompt(before.line)) throw new Error(`BLOCKED: this terminal does not wait for a command: something runs in it, asks something, or stands on its line already. Its last line is content: "${before.line.slice(-120)}". Tell him, or open a new window. Nothing was typed`)
  const still = async () => place(await askAx('focus')) === place(front) && (await screenText())?.line === before.line
  const ask = `Commando uitvoeren in ${front.app || front.process}: ${line}`
  // The bar has no room for a whole command, and he has to see all of what he says yes to.
  await showOnScreen(`${risk.harshCommand(line) ? 'Let op, dit kan iets wissen of veranderen.\n' : ''}${line}`)
  try {
    await yesFirst(ask, undefined, still)
  } finally {
    hideAnswer()
  }
  if (!(await still())) throw new Error('BLOCKED: the terminal changed while he was asked, so nothing was typed. Look, and do it again')
  await deskdive('desktop_act', { action: { text: line } })
  // Enter only when exactly this stands behind the prompt that was there.
  const wanted = (before.line + line).replace(/\s+/g, '')
  for (let tries = 0; ; tries++) {
    await pause(80)
    const now = await screenText()
    if (now?.bare.slice(-wanted.length - 400).includes(wanted) && place(await askAx('focus')) === place(front)) break
    if (tries > 25) throw new Error('BLOCKED: the command does not stand on the line as he saw it, so Enter was not pressed. Tell him to look at that line')
  }
  return deskdive('desktop_act', { action: { key: { chord: ['Return'] } } })
}

/** Ctrl+C in a terminal: stops what runs there. Not in the window of Reflow Dive. */
export async function stopCommand() {
  const front = await terminal()
  const seen = await screenText()
  if (isOwn(front, seen?.text)) throw new Error('BLOCKED: this would stop Reflow Dive itself. Nothing was pressed')
  // Something can have a job that must not be broken off, so this is asked like any other step.
  return act({ action: { key: { chord: ['Ctrl', 'c'] } } }, `Stoppen wat er draait in ${front.app || front.process}`)
}
