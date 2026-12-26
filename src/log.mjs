/**
 * What the window shows and what goes in log.txt.
 */

import { appendFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'

/** Everything shown, every step and every failure, so a problem can be looked at afterwards. */
const LOG = join(homedir(), '.claude-dive/log.txt')
try {
  if (statSync(LOG).size > 2_000_000) writeFileSync(LOG, '')
} catch {
  /* no log yet */
}
export const log = (line) => {
  try {
    appendFileSync(LOG, `${new Date().toISOString()} ${line}\n`)
  } catch {
    /* logging never stops the app */
  }
}
export const say = (line) => {
  process.stdout.write(`${line}\n`)
  log(line.trim())
}
export const fail = (line) => {
  console.error(`\n${line}\n`)
  log(`Gestopt: ${line}`)
  process.exit(1)
}
// Whatever goes wrong is in the log too: often nobody sees the window.
console.warn = (line) => say(`  ${line}`)
process.on('uncaughtException', (error) => fail(`Fout: ${error?.stack ?? error}`))
