/**
 * Which program somebody means, and whether a window is that program. Plain logic without side
 * effects, so it can be tested. A program is always started by the id Windows itself has for it.
 * Looking for a program by its name is what once opened a command window called claude.exe.
 */

import { bestName } from './sound.mjs'

const bare = (text) => (text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\.exe$/, '').replace(/[^\p{L}\p{N}+&' ]/gu, ' ').replace(/\s+/g, ' ').trim()
const squash = (text) => bare(text).replace(/[^\p{L}\p{N}+]/gu, '')

/**
 * One line for each program: the name in the Start menu, the other names people say, and the
 * names its windows go by. The first name of a line can be any of them, so it also works on a
 * Windows in Dutch.
 */
const KNOWN = [
  { names: ['notepad', 'kladblok'] },
  { names: ['file explorer', 'verkenner', 'bestandenverkenner', 'windows verkenner', 'explorer', 'bestanden', 'mijn bestanden'] },
  { names: ['calculator', 'rekenmachine'], windows: ['calculatorapp'] },
  { names: ['settings', 'instellingen', 'windows instellingen'], windows: ['systemsettings'] },
  { names: ['google chrome', 'chrome', 'google', 'krom'] },
  { names: ['microsoft edge', 'edge'], windows: ['msedge'] },
  { names: ['visual studio code', 'vs code', 'vscode', 'visual studio', 'v s code'], windows: ['code'] },
  { names: ['claude', 'cloud', 'claude desktop', 'de claude app', 'claude app', 'claude ai'] },
  { names: ['chatgpt', 'chat gpt', 'chat gbt', 'codex', 'openai'], windows: ['codex'] },
  { names: ['slack', 'slek', 'slaak'] },
  { names: ['whatsapp', 'whats app', 'wat sep', 'whatsapp desktop', 'whatsapp app'], windows: ['whatsapp root'] },
  { names: ['microsoft teams', 'teams'], windows: ['ms teams', 'msteams'] },
  { names: ['outlook', 'microsoft outlook'], windows: ['olk'] },
  { names: ['obs studio', 'obs'], windows: ['obs64', 'obs32'] },
  { names: ['zoom workplace', 'zoom'], windows: ['zoom meetings'] },
  { names: ['libreoffice calc', 'libre office calc', 'calc'] },
  { names: ['libreoffice writer', 'libre office writer', 'writer'] },
  { names: ['libreoffice impress', 'libre office impress', 'impress'] },
  { names: ['snipping tool', 'knipprogramma'], windows: ['screenclippinghost'] },
  { names: ['paint', 'microsoft paint'], windows: ['mspaint'] },
  { names: ['clock', 'klok', 'wekker'], windows: ['time'] },
  { names: ['camera'], windows: ['windowscamera'] },
  { names: ['photos', "foto's", 'fotos', 'microsoft photos'] },
  { names: ['epic games launcher', 'epic games', 'epic'] },
  { names: ['terminal', 'windows terminal'], windows: ['windowsterminal'], terminal: true },
  { names: ['windows powershell', 'powershell'], terminal: true },
  { names: ['command prompt', 'opdrachtprompt', 'cmd'], terminal: true },
  { names: ['git bash'], windows: ['mintty'], terminal: true },
  { names: ['task manager', 'taakbeheer'], windows: ['taskmgr'] },
  { names: ['control panel', 'configuratiescherm'] },
]

/** A part of a program that people call by a name of its own. It is an option in its window. */
const INSIDE = { 'claude code': ['claude', 'Code'], 'cloud code': ['claude', 'Code'], 'klaut code': ['claude', 'Code'], 'clout code': ['claude', 'Code'], 'claude cowork': ['claude', 'Cowork'] }

/** What does the same job when the program that was asked for is not there. */
const INSTEAD = { excel: 'libreoffice calc', spreadsheet: 'libreoffice calc', word: 'libreoffice writer', powerpoint: 'libreoffice impress' }

/** Things in the Start menu that are no program to open: they remove one, or only hold a text. */
export const NOT_AN_APP = /\b(?:uninstall|deinstall\w*|verwijder\w*)\b/i
const ONLY_TEXT = /\b(?:readme|release notes|faqs?|documentation|manual|handleiding|website|help)\b/i

const known = (name) => KNOWN.find(({ names }) => names.includes(name))

/**
 * The program that is meant, or null when that is not certain. `apps` is the Start menu as
 * { name, id }, `own` the user's own names, as { said, app }, { said, url } or { said, path }.
 * A url in the answer is one the user wrote down himself.
 */
export function resolveApp(said, apps, own = []) {
  if (NOT_AN_APP.test(said)) return null
  const whole = bare(said)
  const short = whole.replace(/^(?:de|het|mijn|the|my) (?=\S)/, '')
  // "WhatsApp" is sometimes heard as "Whats App", so "app" only goes when the rest is a name.
  for (const wanted of new Set([whole, short, short.replace(/ (?:app|programma)$/, '')])) {
    const found = wanted && lookUp(wanted, apps, own)
    if (found) return found
  }
  return null
}

/**
 * The program or own name that what was heard sounds like, when one is the clear winner.
 * `others` are names on the screen: "open Berry" is about the chat, and not about an app. Only a
 * whole name counts: "open de video" must not start Video-editor.
 */
export function soundsLikeApp(said, apps, own = [], others = []) {
  const names = [...apps.map(({ name }) => name).filter((name) => !NOT_AN_APP.test(name) && !ONLY_TEXT.test(name)), ...own.map((line) => line.said)]
  const wanted = bare(said).replace(/^(?:de|het|mijn|the|my) (?=\S)/, '')
  if (others.some((name) => ` ${bare(name)} `.includes(` ${wanted} `))) return null
  const best = bestName(wanted, [...new Set([...names, ...others])])
  return best?.whole && names.includes(best.name) ? resolveApp(best.name, apps, own) : null
}

function lookUp(wanted, apps, own) {
  const mine = own.find((line) => bare(line.said) === wanted)
  if (mine?.url) return { name: mine.said, url: mine.url }
  if (mine?.path) return { name: mine.said, path: mine.path, also: [mine.path.split('\\').at(-1).replace(/\.\w+$/, '')] }
  if (mine?.app) {
    const app = lookUp(bare(mine.app), apps, [])
    // A line that leads nowhere must not hide a program that is there.
    if (app) return { ...app, ...(mine.option ? { option: mine.option, said: mine.said } : {}) }
  }
  const inside = INSIDE[wanted]
  if (inside) {
    const app = lookUp(inside[0], apps, [])
    return app && { ...app, option: inside[1], said: wanted }
  }
  const real = apps.filter(({ name }) => !NOT_AN_APP.test(name))
  const line = known(wanted)
  const exact = (name) => real.find((app) => bare(app.name) === name) ?? real.find((app) => squash(app.name) === squash(name))
  // The name as it was said goes first: it can be a program of its own.
  const app = exact(wanted) ?? line?.names.map(exact).find(Boolean)
  if (!app) return null
  const more = line ?? known(bare(app.name))
  return { name: app.name, id: app.id, also: [...new Set([...(more?.names ?? []), ...(more?.windows ?? [])])].filter((name) => name !== bare(app.name)), ...(more?.terminal ? { terminal: true } : {}) }
}

/** The names to put in "there is no X, nearest: ...". `likeness` says how alike two names sound. */
export function nearestApps(said, apps, likeness = () => 0, most = 5) {
  const wanted = bare(said)
  const instead = Object.entries(INSTEAD).find(([name]) => wanted.split(' ').includes(name))?.[1]
  const names = apps.map(({ name }) => name).filter((name) => !NOT_AN_APP.test(name) && !ONLY_TEXT.test(name))
  const score = (name) => {
    if (instead && bare(name) === instead) return 2
    const shared = wanted.length > 2 && (bare(name).includes(wanted) || (bare(name).length > 3 && wanted.includes(bare(name))))
    return Math.max(shared ? 0.8 : 0, likeness(said, name))
  }
  return names.map((name) => ({ name, score: score(name) })).filter((one) => one.score >= 0.5).sort((a, b) => b.score - a.score).slice(0, most).map(({ name }) => name)
}

/** Windows of a command line. The program in it can have any name, also that of an app. */
export const inConsole = (front) => /^(?:ConsoleWindowClass|PseudoConsoleWindow|CASCADIA_HOSTING_WINDOW_CLASS)$/i.test(front?.class ?? '')

/** The desktop, the taskbar and the Start menu: in front between two windows, and never an app. */
const SHELL_WINDOW = /^(?:Progman|WorkerW|Shell_TrayWnd|Shell_SecondaryTrayWnd|XamlExplorerHostIslandWindow|MultitaskingViewFrame|ForegroundStaging|Windows\.UI\.Core\.CoreWindow)$/i
const SHELL_PROGRAM = /^(?:searchhost|searchapp|startmenuexperiencehost|shellexperiencehost|shellhost|lockapp|textinputhost)$/i
export const isDesktop = (front) => SHELL_WINDOW.test(front?.class ?? '') || SHELL_PROGRAM.test(front?.process ?? '')

/** Whether the window in front belongs to this app: the answer of resolveApp, or only a name. */
export function isApp(front, app) {
  const { name, also = [], terminal = false } = typeof app === 'string' ? { name: app, also: known(bare(app)) ? [...known(bare(app)).names, ...(known(bare(app)).windows ?? [])] : [] } : app
  if (!front || !bare(name) || (inConsole(front) && !terminal)) return false
  const names = [bare(name), ...also.map(bare)]
  if (names.includes('file explorer')) return front.class === 'CabinetWClass'
  if (isDesktop(front) && !/^applicationframehost$/i.test(front.process)) return false
  const own = [front.app, front.process].filter(Boolean)
  if (own.some((one) => names.includes(bare(one)) || names.some((other) => squash(other) === squash(one)))) return true
  // "Budget.ods - LibreOffice Calc", and an app from the Store that Windows holds in a frame.
  const title = (front.window ?? '').split(/\s[-–—|]\s/).at(-1)
  return names.includes(bare(title))
}
