/**
 * Where things are, and how it was started.
 */

import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { WINDOWS } from './windows.mjs'

/**
 * Chosen with tests/opdrachten.mjs: Sonnet at low effort made the fewest mistakes, and was as
 * fast as Haiku, because it needs fewer rounds.
 */
export const MODEL = process.env.CLAUDE_DIVE_MODEL ?? (WINDOWS ? 'claude-sonnet-5-6' : 'claude-opus-5-5')
export const EFFORT = process.env.CLAUDE_DIVE_EFFORT ?? 'low'
/** For a big job. Another effort keeps the warm memory of Claude. Another model starts cold. */
export const BIG_EFFORT = process.env.CLAUDE_DIVE_BIG_EFFORT ?? 'medium'
export const BIG_MODEL = process.env.CLAUDE_DIVE_BIG_MODEL ?? null
export const INSTALLER = WINDOWS ? 'install.ps1' : 'install.sh'
/** Everything the installer adds lives here, apart from the `claude-dive` command. */
export const BIN = join(homedir(), '.claude-dive/bin')
/** There while the phone page may be on the network, so a crash can be cleaned up later. */
export const PHONE_MARK = join(homedir(), '.claude-dive/phone-on')

/** There when the user switched the phone off himself. Then it stays off, also after a restart. */
export const PHONE_OFF_MARK = join(homedir(), '.claude-dive/telefoon-uit')

/** Started for the phone: then the computer may do without a microphone. */
export const FOR_PHONE = WINDOWS && process.argv.includes('--telefoon')
/** Started again after he had switched the microphone off. */
export const MUTED_AT_START = process.argv.includes('--stil')

/** The phone was on, or was about to be, in the one that this one replaces. */
export const phoneWasOn = WINDOWS && existsSync(PHONE_MARK)

// Small by default: typing in the bar is rarely needed when you can talk.
export const BAR_FILE = join(homedir(), '.claude-dive/bar.txt')

export const REVIEW_SECONDS = WINDOWS ? 60 : 10
