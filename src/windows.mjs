/**
 * What is different on Windows: finding programs, and which windows count as a shell.
 * Everything here is plain logic without side effects on the screen, so it can be tested.
 */

import { execFile, execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const WINDOWS = process.platform === 'win32'

/** The C# compiler that is part of every Windows 10 and 11. */
const FRAMEWORK = join(process.env.WINDIR ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319')

export function buildNameReader(source, built) {
  const libraries = ['UIAutomationClient', 'UIAutomationTypes', 'WindowsBase', 'System.Windows.Forms', 'System.Drawing', 'System.Web.Extensions', 'Microsoft.CSharp', 'System.Core']
  execFileSync(
    join(FRAMEWORK, 'csc.exe'),
    ['/nologo', '/optimize+', '/platform:x64', `/lib:${join(FRAMEWORK, 'WPF')}`, ...libraries.map((name) => `/r:${name}.dll`), `/out:${built}`, source],
    { stdio: 'ignore', windowsHide: true },
  )
}

/** Running programs as { pid, program, argument }, like `ps` on a Mac. */
export function runningPrograms() {
  const script =
    "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); Get-CimInstance Win32_Process -Filter \"Name='deskdive.exe' OR Name='node.exe'\" | " +
    'ForEach-Object { "$($_.ProcessId)`t$($_.Name)`t$($_.CommandLine)" }'
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true })
    .split(/\r?\n/)
    .map((line) => line.split('\t'))
    .filter((parts) => parts.length === 3)
    .map(([pid, name, command]) => ({ pid: Number(pid), program: name.replace(/\.exe$/i, '').toLowerCase(), argument: command }))
}

/** Everything in the Start menu, as { name, id }. The id is what Windows starts it by. */
export const startMenu = () =>
  new Promise((resolve, reject) => {
    const script = '[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); Get-StartApps | ForEach-Object { "$($_.Name)`t$($_.AppID)" }'
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true, timeout: 20_000 }, (error, out) =>
      error ? reject(error) : resolve(startApps(out)),
    )
  })

/** The answer of Get-StartApps. The first of two with the same name is the one people use. */
export function startApps(out) {
  const apps = out.split(/\r?\n/).map((line) => line.split('\t').map((part) => part.trim())).filter(([name, id]) => name && id)
  return apps.map(([name, id]) => ({ name, id })).filter(({ name }, i, all) => all.findIndex((other) => other.name === name) === i)
}

/**
 * Starts a program from the Start menu. The id comes from Windows' own list and never from
 * Claude. Explorer always says that it failed, so whether it worked shows on the screen.
 */
export const startApp = (id) => new Promise((resolve) => execFile('explorer.exe', [`shell:AppsFolder\\${id}`], { windowsHide: true }, () => resolve()))

/** Opens a file, a folder or a program, as a double click does. A path never holds a quote. */
export const openPath = (path, file = true) => new Promise((resolve) => execFile('explorer.exe', [`"${(file ? path.replaceAll('/', '\\') : path).replaceAll('"', '')}"`], { windowsHide: true, windowsVerbatimArguments: true }, () => resolve()))

/**
 * Opens a page in the browser of the user. In quotes: without them Explorer reads an address with
 * a question mark and a space in it as a folder, and opens Documents.
 */
export const openPage = (url) => openPath(url.href.replaceAll('\\', '%5C'), false)

/** The same as Win+L. */
export const lockComputer = () => new Promise((resolve) => execFile('rundll32.exe', ['user32.dll,LockWorkStation'], { windowsHide: true }, () => resolve()))

/** Whether a node command line is a running Reflow Dive. */
export const isListener = (command) => /[\\/]\.?(?:(?:claude|reflow)[- ])?dive\b[^"]*[\\/]src[\\/]listen\.mjs(?:"|\s|$)/i.test(command)

/** The program name of a process id, or '' when it is gone. */
export function programOf(pid) {
  const row = execFileSync('tasklist', ['/FI', `PID eq ${Number(pid)}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true })
  return row.match(/^"([^"]+)"/)?.[1] ?? ''
}

/** Claude Code as the user installed it. A .cmd from npm cannot be started directly. */
export function findClaude() {
  const usual = join(homedir(), '.local', 'bin', 'claude.exe')
  let found = []
  try {
    found = execFileSync('where.exe', ['claude'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).split(/\r?\n/).filter(Boolean)
  } catch {
    /* not on PATH */
  }
  const exe = [...found, usual].find((path) => /\.exe$/i.test(path) && existsSync(path))
  if (exe) return exe
  for (const path of found) {
    const installed = join(dirname(path), 'node_modules', '@anthropic-ai', 'claude-code')
    for (const file of ['bin/claude.exe', 'cli.js']) if (existsSync(join(installed, file))) return join(installed, file)
  }
  return null
}

/** Only what Windows programs need to start. Tokens and API keys are not on this list. */
const PLAIN = new Set(
  ('path pathext systemroot systemdrive windir comspec os temp tmp userprofile username homedrive homepath public appdata localappdata ' +
    'programdata allusersprofile programfiles programfiles(x86) programw6432 commonprogramfiles commonprogramfiles(x86) commonprogramw6432 ' +
    'psmodulepath computername number_of_processors processor_architecture').split(' '),
)
export const plainEnvironment = (all) => Object.fromEntries(Object.entries(all).filter(([name]) => PLAIN.has(name.toLowerCase())))

/** The user's own API key, only with CLAUDE_DIVE_USE_API_KEY=1. It goes to Claude Code and nowhere else. */
export const chosenKey = ({ CLAUDE_DIVE_USE_API_KEY: chosen, ANTHROPIC_API_KEY: key }) => (chosen === '1' && key ? { ANTHROPIC_API_KEY: key } : {})

/** What Claude Code is started with: the plan it is signed in with, no API key, no connectors. */
export const claudeEnvironment = () => ({ ...plainEnvironment(process.env), ENABLE_CLAUDEAI_MCP_SERVERS: 'false' })

// -- keys ----------------------------------------------------------------------

/** Mac names for keys that Claude may still use. */
export function windowsKeys(keys) {
  const names = { cmd: 'Ctrl', command: 'Ctrl', control: 'Ctrl', option: 'Alt', opt: 'Alt' }
  const mapped = keys.map((key) => names[key.trim().toLowerCase()] ?? key.trim())
  const unique = mapped.filter((key, i) => mapped.findIndex((other) => other.toLowerCase() === key.toLowerCase()) === i)
  // Always in one order, so a rule about Ctrl+Shift+S also sees Shift+Ctrl+S.
  const rank = (key) => {
    const place = ['ctrl', 'alt', 'shift'].indexOf(key.toLowerCase())
    return place < 0 ? 3 : place
  }
  return unique.sort((a, b) => rank(a) - rank(b))
}

const isWinKey = (key) => ['win', 'windows', 'super', 'meta'].includes(key)

/**
 * Chords that open a place where any command can be run, lock the screen, or are the
 * hotkey for the microphone: that one is for the user only.
 */
export function forbiddenChord(chord) {
  if (chord.includes('ctrl') && chord.includes('alt') && chord.some((key) => ['m', 'k', 'j', 'u'].includes(key))) return true
  return chord.some(isWinKey) && chord.some((key) => ['r', 'x', 'l'].includes(key))
}

/** Alt+Tab and the Windows key change which window is in front. */
export function switchesWindow(keys) {
  const chord = keys.map((key) => key.toLowerCase())
  return chord.some(isWinKey) || (chord.includes('alt') && chord.some((key) => ['tab', 'escape', 'esc', 'f4'].includes(key)))
}

/**
 * Chords a terminal never passes on to the shell in it. On a Mac that is anything with Cmd.
 * On Windows, Ctrl goes straight to the shell, so only these few are let through.
 */
export const closesPanel = (chord, front) => chord.join('+') === 'escape' && /^(?:shellexperiencehost|startmenuexperiencehost|searchhost)$/i.test(front?.process ?? '')
export function harmlessInTerminal(chord) {
  return ['ctrl+`', 'ctrl+1', 'alt+tab', 'win+tab', 'win+d', 'win+e'].includes(chord.join('+'))
}

// -- apps ----------------------------------------------------------------------

/** Programs that end the session when they are started. */
export const REFUSED_APPS = /^(?:logoff|shutdown|tsdiscon|rundll32|wininit|mshta|wscript|cscript)(?:\.exe)?$/i

const SHELL_PROGRAMS =
  /^(?:windowsterminal|openconsole|conhost|cmd|powershell|powershell_ise|pwsh|wsl|wslhost|ubuntu.*|debian|bash|mintty|git-bash|alacritty|wezterm-gui|kitty|hyper|tabby|warp|ghostty|rio|putty|kitty_portable|mobaxterm|securecrt|termius|windterm|cmder|conemu(?:64)?|fluentterminal.*|regedit|mmc|taskmgr)$/i
/** The ones of those with a line for commands. */
const COMMAND_LINES = /^(?:windowsterminal|openconsole|conhost|cmd|powershell|pwsh|wsl|wslhost|ubuntu.*|debian|bash|mintty|git-bash|alacritty|wezterm-gui)$/i
export const isTerminal = (front) => COMMAND_LINES.test(front?.process ?? '') || /^(?:ConsoleWindowClass|PseudoConsoleWindow|CASCADIA_HOSTING_WINDOW_CLASS|mintty)$/i.test(front?.class ?? '')
const SHELL_CLASSES = /^(?:ConsoleWindowClass|PseudoConsoleWindow|CASCADIA_HOSTING_WINDOW_CLASS|mintty|VirtualConsoleClass|PuTTY)$/i
/** Search and launcher boxes start whatever is typed into them. open_app does that job. */
const LAUNCHERS = /^(?:searchhost|searchapp|searchui|startmenuexperiencehost|shellexperiencehost|powertoys\.(?:powerlauncher|run|cmdpal).*|microsoft\.cmdpal.*|flow\.launcher|wox|listary|everything)$/i
const EDITORS =
  /^(?:code|code - insiders|vscodium|cursor|windsurf|antigravity(?: ide)?|kiro|trae|void|positron|zed|devenv|sublime_text|idea64|pycharm64|webstorm64|phpstorm64|goland64|clion64|rider64|rubymine64|datagrip64|rustrover64|studio64|fleet)$/i

export const isVsCode = (front) => /^code(?: - insiders)?$/i.test(front.process)
export const isEditor = (front) => EDITORS.test(front.process)

/** Why nothing may be typed in this window, or null when it is an ordinary one. */
export function shellReason(front) {
  if (!front.process) return 'a program that does not say what it is'
  if (SHELL_PROGRAMS.test(front.process) || SHELL_CLASSES.test(front.class)) return front.app || front.process
  if (LAUNCHERS.test(front.process)) return 'the search box, which runs what is typed. Use open_app'
  if (/^explorer$/i.test(front.process)) {
    if (front.class === '#32770') return 'the Run box'
    // The address bar of a folder runs commands too. Unknown focus is treated as that bar.
    const where = `${front.control} ${front.inside} ${/^(?:address|adres)(?:balk| bar|:|$)/i.test(front.label ?? '') ? 'address' : ''}`
    // The search box next to it only searches. It is built from the same parts, but has its own name.
    // Only its own id counts, and not a name: a folder can have any name.
    const ids = [front.control?.split('/')[1], ...(front.inside ?? '').split(' < ').map((part) => part.split('/')[1])]
    if (ids.includes('FileExplorerSearchBox') && !ids.some((id) => /address|^PART_/i.test(id ?? ''))) return null
    if (!front.control || /address|AutoSuggestBox|Breadcrumb/i.test(where)) return 'the address bar of a folder, which runs what is typed'
  }
  return null
}

/** A terminal inside any other app announces itself like this. */
export const saysTerminal = (front) => /^terminal\b/i.test(front.label ?? '')

// -- windows and screens ---------------------------------------------------------

/**
 * The things in the list that a name can mean. In a page inside a program, such as WhatsApp, one
 * chat is a row, a row in that row, and a photo you can press, all with the same name. Those
 * are one thing to the user, and the row around them is what opens the chat.
 */
export function matchNames(items, name, kind) {
  const plain = (text) => text.toLowerCase().replace(/\s+/g, ' ').trim()
  const wanted = plain(name)
  const able = items.filter((item) => !kind || item.kind === kind)
  // The row of a chat ends with its last message, which somebody else wrote. A name in there
  // says nothing about whose chat it is, so only the start of such a row counts.
  const chat = (item) => item.page && ['row', 'item'].includes(item.kind)
  const tests = [(n) => n === wanted, (n) => n.startsWith(`${wanted} `), (n) => n.startsWith(wanted), (n, item) => !chat(item) && n.includes(wanted)]
  const step = tests.findIndex((test) => able.some((item) => test(plain(item.name), item)))
  const found = step < 0 ? [] : able.filter((item) => tests[step](plain(item.name), item))
  const within = (a, b) => a !== b && a.page && b.page && Math.abs(a.x - b.x) <= b.width / 2 && Math.abs(a.y - b.y) <= b.height / 2 && a.width * a.height <= b.width * b.height
  const rows = able.filter((item) => chat(item) && plain(item.name).startsWith(`${wanted} `))
  const presses = items.filter((item) => item.page && ['button', 'link', 'menu item'].includes(item.kind))
  // Not when the middle of the row is another button, and not for a button further on in it.
  const free = (row) => !presses.some((other) => plain(other.name) !== wanted && Math.abs(other.x - row.x) <= other.width / 2 && Math.abs(other.y - row.y) <= other.height / 2)
  const front = (item, row) => chat(item) || item.x < row.x - row.width / 6
  const whole = found.map((item) => rows.filter((row) => within(item, row) && free(row) && front(item, row)).sort((a, b) => b.width * b.height - a.width * a.height)[0] ?? item)
  const matches = [...new Set(whole)].filter((item, i, all) => !all.some((other, j) => within(item, other) && (!within(other, item) || j < i)))
  // "Jan" is not Janneke. In a list of people only a whole word counts.
  matches.guess = step >= 2 && matches.some(chat)
  // The whole name, or the first words of it. Anything less can be somebody else.
  matches.sure = step >= 0 && (step < 2 || !matches.some((item) => item.page))
  return matches
}

/** The name at the start of a row: without a time, a number of messages, and what comes after it. */
export const nameIn = (text) => text.replace(/\s+\d{1,2}:\d{2}.*$/s, '').replace(/[^\p{L}\p{N}&'. -]+.*$/su, '').trim().split(/\s+/).slice(0, 3).join(' ')

/**
 * Names that the user is likely to say now: his own first, then what is on the screen, then
 * apps. Only what looks like a name, and short, because the speech model takes few words and
 * cuts off the end.
 */
export function likelyNames(items, apps, own = []) {
  const names = []
  const add = (text) => {
    const name = nameIn(text)
    if (/^\p{Lu}/u.test(name) && name.length > 2 && name.length <= 26 && ![...own, ...names].some((other) => other.toLowerCase() === name.toLowerCase())) names.push(name)
  }
  const first = ['row', 'item', 'tab']
  for (const { name, kind } of items) if (first.includes(kind)) add(name)
  for (const { name, kind } of items) if (!first.includes(kind) && kind !== 'field') add(name)
  const screen = names.splice(0)
  for (const app of apps) if (!/uninstall|help|website|readme|documentation|\d{4}/i.test(app)) add(app)
  const short = (list, most) => {
    let length = 0
    return list.filter((name) => (length += name.length + 2) <= most)
  }
  return [...short(own, 120), ...short(screen, own.length ? 190 : 230), ...short(names, own.length ? 80 : 110)]
}

/** The display that holds the middle of the window, or the main one. */
export function displayOf(monitors, window) {
  const bounds = window?.bounds
  const x = bounds && bounds.x + bounds.width / 2
  const y = bounds && bounds.y + bounds.height / 2
  const holds = ({ bounds: b }) => x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height
  return (bounds && monitors.find(holds)) ?? monitors.find((monitor) => monitor.primary) ?? monitors[0]
}
