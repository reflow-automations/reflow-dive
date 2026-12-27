/**
 * Which terminal has the keyboard, and whether it is a session of Claude Code. Checked in code
 * before every keystroke, whatever Claude was told:
 *
 *   plain shells and terminal apps   no text, no paste, no Return
 *   Claude Code sessions in VS Code  text is pasted and shown to the user, and
 *                                    Return works only after they say yes
 *
 * A terminal counts as a Claude Code session only if its title belongs to a session that is
 * running now. Anything that cannot be confirmed is treated as a shell.
 */

import { execFileSync } from 'node:child_process'
import { globSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { deskdive } from './motor.mjs'
import { askAx } from './reader.mjs'
import { pause, plain } from './state.mjs'
import * as win from './windows.mjs'
import { WINDOWS } from './windows.mjs'

const TERMINAL_APPS = /^(com\.apple\.Terminal|com\.googlecode\.iterm2|dev\.warp\.|com\.mitchellh\.ghostty|net\.kovidgoyal\.kitty|org\.alacritty|io\.alacritty|com\.github\.wez|co\.zeit\.hyper|org\.tabby)/i
const CODE_EDITORS = /^(com\.microsoft\.VSCode|com\.todesktop\.|com\.vscodium|com\.exafunction\.windsurf|dev\.zed\.|com\.jetbrains\.)/i

const bareTitle = (title) => plain(title.replace(/^[^\p{L}\p{N}]+/u, ''))

/** Titles of the Claude Code sessions that are running in terminals right now. */
function liveSessions() {
  const home = join(homedir(), '.claude')
  return readdirSync(join(home, 'sessions'))
    .filter((file) => file.endsWith('.json'))
    .flatMap((file) => {
      try {
        const { pid, sessionId, name, entrypoint, status } = JSON.parse(readFileSync(join(home, 'sessions', file), 'utf8'))
        if (entrypoint !== 'cli') return []
        const program = WINDOWS ? win.programOf(pid) : execFileSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' })
        if (!(WINDOWS ? /^(?:claude|node)\b/i : /claude/).test(program)) return []
        return [{ sessionId, status, titles: [name ?? ''] }]
      } catch {
        return []
      }
    })
    .map((session) => {
      // The terminal shows the topic, which is in the transcript when the name is automatic.
      for (const file of globSync(join(home, 'projects/*', `${session.sessionId}.jsonl`))) {
        try {
          const found = WINDOWS
            ? readFileSync(file, 'utf8').split('\n').filter((line) => /"type":"(ai|custom)-title"/.test(line)).join('\n')
            : execFileSync('grep', ['-hE', '"type":"(ai|custom)-title"', file], { encoding: 'utf8', maxBuffer: 1e8 })
          const last = JSON.parse(found.trim().split('\n').pop())
          session.titles.push(last.customTitle ?? last.aiTitle ?? '')
        } catch {
          /* no title yet */
        }
      }
      return { ...session, titles: session.titles.filter(Boolean).map(bareTitle) }
    })
}

/** What has the keyboard: an ordinary app, a shell, or a Claude Code session. */
export async function keyboardOwner() {
  const front = await askAx('focus')
  if (!front && WINDOWS) return { shell: 'an app that did not say what has the keyboard' }
  if (!front) {
    const { info } = await deskdive('desktop_observe', { max_size: [64, 64] })
    const app = info.active_window?.app ?? ''
    const risky = !app || /terminal|iterm|warp|ghostty|kitty|alacritty|wezterm|hyper|tabby|code|cursor|windsurf|zed/i.test(app)
    return risky ? { shell: app || 'an unknown app' } : {}
  }
  if (WINDOWS) {
    const reason = win.shellReason(front)
    if (reason) return { shell: reason }
    if (!win.isEditor(front) && !win.saysTerminal(front)) return {}
  } else {
    if (TERMINAL_APPS.test(front.bundle)) return { shell: front.app }
    if (!CODE_EDITORS.test(front.bundle)) return {}
  }
  // Read twice: focus can still be moving after a click.
  await pause(150)
  const again = await askAx('focus')
  if (!front.label || again?.label !== front.label) return { shell: `${front.app}, which has not said what has the keyboard` }
  const terminal = front.label.match(/^Terminal (\d+),?\s+(.*?)(?:\s+(?:Use|Run) .*accessib.*)?$/s)
  if (!terminal) return /^terminal/i.test(front.label) ? { shell: front.label } : {}
  // The entry in the terminal list has the same label as the terminal itself.
  if (!['AXTextField', 'AXTextArea'].includes(again.role)) return { shell: `the terminal list, not inside "${terminal[2]}"` }
  const [, number, title] = terminal
  if (!(WINDOWS ? win.isVsCode(front) : /^com\.microsoft\.VSCode/.test(front.bundle))) return { shell: `"${title}"` }
  const sessions = liveSessions().filter((session) => session.titles.includes(bareTitle(title)))
  const tabs = (await askAx('list'))?.items.filter((item) => {
    const tab = item.name.match(/^Terminal \d+ (.*)$/)
    return tab && bareTitle(tab[1]) === bareTitle(title)
  })
  if (!sessions.length || (tabs?.length ?? 0) > sessions.length) return { shell: `"${title}"` }
  return { session: title.replace(/^[^\p{L}\p{N}]+/u, ''), number, waiting: !['idle', 'busy', 'shell'].includes(sessions[0].status) }
}

/**
 * Whether the terminal with the keyboard is showing this text, however it is wrapped. `whole`: all of
 * it, letter for letter, and not only its end.
 */
export async function terminalShows(text, whole = false) {
  const squash = (value) => value.replace(/[\s│|]+/g, '')
  const all = (await askAx('terminal'))?.text ?? ''
  const shown = squash(all)
  // Claude Code folds a long paste into a marker.
  const folds = text.length > 500 || text.split('\n').length > 2
  // Lines and signs around it can be drawn by the terminal, letters and digits not.
  const letters = (value) => value.replace(/[^\p{L}\p{N}]+/gu, '')
  const there = whole && letters(text) ? letters(all).includes(letters(text)) : shown.includes(squash(text).slice(-40))
  return there || (folds && /\[Pastedtext#\d+/.test(shown))
}
