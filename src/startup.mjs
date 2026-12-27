/**
 * Taking over from another copy, and starting again by itself.
 */

import { execFileSync, spawn } from 'node:child_process'
import { basename } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { t } from './dutch.mjs'
import { say } from './log.mjs'
import { FOR_PHONE, phoneWasOn } from './settings.mjs'
import * as win from './windows.mjs'
import { WINDOWS } from './windows.mjs'

/** Every other DeskDive or listener running on this Mac, whoever started it. */
function otherDeskDives() {
  if (WINDOWS) {
    return win.runningPrograms().filter(
      // Not itself, and not the one that watches over it.
      ({ pid, program, argument }) => pid !== process.pid && pid !== process.ppid && (program === 'deskdive' || (program === 'node' && win.isListener(argument))),
    )
  }
  return execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8' })
    .split('\n')
    .map((line) => line.trim().match(/^(\d+) (\S+)(?: (\S+))?/))
    .filter(Boolean)
    .map(([, pid, program, argument = '']) => ({ pid: Number(pid), program: basename(program), argument }))
    .filter(
      ({ pid, program, argument }) =>
        pid !== process.pid &&
        (program === 'deskdive' ||
          (program === 'node' && /claude-dive\/(app\/)?src\/listen\.mjs$/.test(argument))),
    )
}

/** Only one DeskDive is ever open: starting this one closes the rest. */
async function closeOthers(phoneWasOn) {
  const started = ({ argument }, how) => argument.includes(how)
  // The one that watches first, or it starts the other one again.
  const others = otherDeskDives().sort((a, b) => started(b, '--opstart') - started(a, '--opstart'))
  // It was still in its first minute, so the phone was not on yet.
  const phoneToCome = others.some((other) => started(other, '--opstart')) && !others.some((other) => started(other, '--bewaakt'))
  for (const { pid } of others) {
    try {
      process.kill(pid)
    } catch {
      /* already gone */
    }
  }
  // The mark alone can be from a crash, and after that the phone stays off.
  if (!others.length) return false
  say(t('Closed the Reflow Dive that was already open.', 'De Reflow Dive die al open stond is gesloten. Deze neemt het over.'))
  await new Promise((resolve) => setTimeout(resolve, 1000))
  return phoneToCome || phoneWasOn
}

/**
 * Started by Windows itself, right after signing in. It runs Reflow Dive in a process of its
 * own and starts that again when it ends by itself, because nobody has to be at the
 * computer. It stops when the user quits, or has opened Reflow Dive by hand.
 */
export async function keepGoing() {
  const rest = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const another = () => otherDeskDives().some(({ program }) => program === 'node')
  // Ctrl+C is for the one it runs, which cleans up and ends. Then this one ends too.
  process.on('SIGINT', () => {})
  say('Reflow Dive start over een minuut, zodat je pc eerst rustig kan opstarten.')
  await rest(60_000)
  let crashed = false
  for (let wait = 5000; ; ) {
    if (another()) return say('Reflow Dive draait al.')
    const begun = Date.now()
    const code = await new Promise((resolve) => {
      const child = spawn(process.execPath, [fileURLToPath(new URL('./listen.mjs', import.meta.url)), '--telefoon', '--bewaakt', ...(crashed ? ['--opnieuw'] : [])], { stdio: 'inherit' })
      child.on('exit', resolve)
      child.on('error', () => resolve(1))
    })
    if (code === 0) return
    crashed = true
    // Something that keeps going wrong, such as a locked computer, is tried less often.
    wait = Date.now() - begun > 5 * 60_000 ? 5000 : Math.min(wait * 2, 60_000)
    say(`Reflow Dive is gestopt (${code}). Hij start over ${wait / 1000} seconden vanzelf opnieuw.`)
    await rest(wait)
  }
}

/**
 * "Start jezelf opnieuw". The one that watches over it starts it again. Opened by hand there is no such
 * one, so then a new window opens, and that takes over from this one.
 */
export function startAgain(muted) {
  if (process.argv.includes('--bewaakt')) return process.exit(75)
  const file = fileURLToPath(new URL('./listen.mjs', import.meta.url))
  const line = `/d /s /c "start "Reflow Dive" "${process.execPath}" "${file}" --opnieuw${muted ? ' --stil' : ''}"`
  spawn(process.env.ComSpec ?? 'cmd.exe', [line], { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true }).unref()
}

/** The phone has to be on, also because it was on before. */
export let phoneWanted = false
export async function takeOver() {
  phoneWanted = (await closeOthers(phoneWasOn)) || FOR_PHONE
}
