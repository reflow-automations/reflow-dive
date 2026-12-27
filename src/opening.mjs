/**
 * Opening programs and sites.
 */

import { basename, dirname } from 'node:path'
import * as apps from './apps.mjs'
import { yesFirst } from './asking.mjs'
import * as brief from './brief.mjs'
import { Files, isClear, lineOf, startsSomething } from './files.mjs'
import { deskdive } from './motor.mjs'
import { toDeskDive } from './pointing.mjs'
import { askAx } from './reader.mjs'
import * as risk from './risk.mjs'
import { siteFor, tabFor } from './sites.mjs'
import { likeness } from './sound.mjs'
import { dive, halted, HALTED, own, pause, plain, story } from './state.mjs'
import { runStep } from './steps.mjs'
import { OWN_PAGE } from './typing.mjs'
import * as win from './windows.mjs'
import { WINDOWS } from './windows.mjs'

/** Waits for an app to be in front, so keys and text can never land in another one. */
export async function waitForApp(name) {
  const wanted = typeof name === 'string' ? name.toLowerCase() : ''
  const began = Date.now()
  let looked = 0
  while (WINDOWS && Date.now() < began + 8000) {
    if (halted()) throw new Error(HALTED)
    const { app, before, was, hwnd } = opening ?? {}
    // Apps can start slowly here. A window that was not there before the start is the one, and
    // after a while so is another window than the one that was in front.
    const front = await askAx('focus')
    const other = front && before && !apps.isDesktop(front) && (!apps.inConsole(front) || app.terminal) && Date.now() > began + 1500 && (!before.has(front.hwnd) || front.hwnd !== was)
    const right = front && app && ((hwnd && front.hwnd === hwnd) || apps.isApp(front, app))
    if (right || other) {
      // Another name than was asked for: then Claude looks whether it is the right one.
      opening.sure = Boolean(right)
      dive.expected = front.process
      return true
    }
    // Windows can keep a program that has just started behind the others. Then its new window is there,
    // and only has to be brought to the front.
    if (before && Date.now() > began + 1200 && Date.now() > looked + 700) {
      looked = Date.now()
      const fresh = ((await askAx('windows'))?.open ?? []).filter((one) => !before.has(one.id)).map((one) => ({ ...one, window: one.title, hwnd: one.id }))
      const mine = fresh.find((one) => apps.isApp(one, app)) ?? (fresh.length === 1 ? fresh[0] : null)
      if (mine && mine.hwnd !== front?.hwnd) await askAx('front', { hwnd: mine.hwnd })
    }
    await pause(80)
  }
  while (!WINDOWS && Date.now() < began + 4000) {
    const { info } = await deskdive('desktop_observe', { max_size: [64, 64] })
    const front = info.active_window?.app?.toLowerCase()
    if (front && (front.includes(wanted) || wanted.includes(front))) return true
    await pause(60)
  }
  return false
}

/** The program that open_app brings to the front, and which windows there were before that. */
export let opening = null

/** The program that is meant. A new one can have come into the Start menu since the start. */
async function theApp(said) {
  const { lines } = own.read()
  const found = apps.resolveApp(said, startMenu, lines)
  if (found) return found
  // Only a name: an address in here could come from Claude, and that goes through linkNeeds.
  const site = siteFor(said, lines, { spoken: false })
  if (site?.url) return site
  if (site) throw new Error(`nothing was opened. Say this to the user: ${site.ask}`)
  if (!startMenu.length) return null
  await readStartMenu()
  return apps.resolveApp(said, startMenu, lines) ?? apps.soundsLikeApp(said, startMenu, lines)
}

/** A site: its tab when that is in the list, or else the address. */
async function openOwnSite({ name, url }) {
  const front = await askAx('focus')
  if (front && risk.BROWSER.test(front.process ?? '')) {
    const site = siteFor(name, own.read().lines, { spoken: false }) ?? { name }
    const tab = tabFor(site, ((await askAx('list'))?.items ?? []).filter((item) => item.kind === 'tab'))
    if (tab) return tab.state === 'selected' ? { info: { status: 'executed' } } : runStep({ click_name: { name: tab.name, kind: 'tab' } })
  }
  return openPage(url)
}

/** Opens an address. With `ask` the user is asked first. */
export async function openPage(address, ask = null) {
  let url
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(address.trim()) ? address.trim() : `https://${address.trim()}`)
  } catch {
    throw new Error(`"${address.slice(0, 80)}" is no address`)
  }
  if (!/^https?:$/.test(url.protocol)) throw new Error('BLOCKED: only addresses that begin with http or https are opened')
  if (dive.ownHost && url.hostname.replace(/\.$/, '') === dive.ownHost) throw new Error(OWN_PAGE)
  // DeskDive refuses this when the user has the mouse.
  if (ask) await yesFirst(ask)
  else await deskdive('desktop_act', { action: { wait: { secs: 0, nanos: 1_000_000 } } })
  if (halted()) throw new Error(HALTED)
  await win.openPage(url)
  return { info: { status: 'executed' } }
}

/**
 * Brings an app that is already open to the front and starts it otherwise, by the id Windows
 * has for it. DeskDive cannot do the first, and looks by name for the second.
 */
export async function openApp(name) {
  if (win.REFUSED_APPS.test(name.trim()) || apps.NOT_AN_APP.test(name)) throw new Error(`BLOCKED: ${name} is not started by voice`)
  const { info } = await deskdive('session_status')
  if (info.state === 'paused' || info.state === 'terminated') throw new Error('Paused: the user has control')
  const app = await theApp(name)
  opening = { app: app ?? { name, also: [] } }
  if (app?.url) return openOwnSite(app)
  const found = await askAx('activate', { name: opening.app.name, also: opening.app.also, terminal: Boolean(opening.app.terminal) })
  if (found?.ok) {
    opening.hwnd = found.hwnd
    return { info: { status: 'executed' } }
  }
  // Starting it a second time helps nobody when it is open and only does not answer.
  if (found?.problem !== 'not open' && found?.problem !== undefined) throw new Error(`${opening.app.name} is open, but Windows did not bring it to the front. Nothing was opened`)
  if (!found) throw new Error('the screen reader did not answer in time, so nothing was opened. Try it once more')
  if (!app && startMenu.length && (await outsideTheMenu(name))) return { info: { status: 'executed' } }
  if (!app && startMenu.length) {
    const near = apps.nearestApps(name, startMenu, likeness)
    throw new Error(`there is no app called "${name}" on this PC, so nothing was opened${near.length ? `. Nearest: ${near.join(', ')}` : ''}`)
  }
  await rememberWindows()
  if (halted()) throw new Error(HALTED)
  if (!app) return deskdive('desktop_act', toDeskDive({ open_app: name }))
  if (app.path) await win.openPath(app.path)
  else await win.startApp(app.id)
  return { info: { status: 'executed' } }
}

/** Which windows there are before something is started. A new one is what was started. */
async function rememberWindows() {
  const seen = await askAx('windows')
  opening.before = seen ? new Set(seen.windows) : null
  opening.was = (await askAx('focus'))?.hwnd
}

/**
 * A program that is not in the Start menu, such as one out of a zip. The first time the user is asked,
 * with the place it is in. After his yes it is one of his own names.
 */
async function outsideTheMenu(name) {
  const [found] = (await files.program(name)) ?? []
  if (!found) return false
  await yesFirst(`Starten: ${basename(found.path)} (uit ${dirname(found.path)})`)
  own.learn({ said: name, means: found.path })
  opening = { app: { name, also: [basename(found.path).replace(/\.exe$/i, '')] } }
  await rememberWindows()
  await win.openPath(found.path)
  return true
}

const files = new Files()
/** Searches by name, and gives lines with numbers. What he never wants to show stays out. */
export async function findFile(said) {
  if (!(await files.find(said))) throw new Error('the list of files could not be made in time. Try once more')
  const { hidden } = own.read()
  files.last = files.last.filter(({ path }) => !hidden.some((one) => path.toLowerCase().includes(one.toLowerCase())))
  if (!files.last.length) throw new Error(`no file or folder fits "${said}". Try fewer or other words, or look in the program where it would be`)
  return files.last.map(lineOf).join('\n')
}

/** Opens a file from the last list by its number, or by its words when there is no doubt. */
export async function openFile(which) {
  const { info } = await deskdive('session_status')
  if (info.state === 'paused' || info.state === 'terminated') throw new Error('Paused: the user has control')
  let one = files.last[which - 1]
  if (typeof which === 'string') {
    const lines = await findFile(which)
    if (!isClear(files.last, which)) throw new Error(`more than one fits, so nothing was opened yet. Take open_file with the number of the one he means, or ask him:\n${lines}`)
    ;[one] = files.last
  }
  if (!one) throw new Error(`there is no number ${which} in the last list. Use find_file first`)
  const name = basename(one.path)
  // What only shows something opens at once. Anything else can do something.
  if (!one.folder && startsSomething(one.path)) await yesFirst(`Starten: ${name} (uit ${dirname(one.path)})`)
  opening = { app: { name, also: [] }, sure: false }
  await rememberWindows()
  if (halted()) throw new Error(HALTED)
  await win.openPath(one.path)
  story.mark('opened')
  // The program can be starting, or be there already with one more tab.
  const bare = plain(one.folder ? name : name.replace(/\.[^.]+$/, ''))
  for (const until = Date.now() + 9000; Date.now() < until && !opening.sure; await pause(100)) {
    if (halted()) throw new Error(HALTED)
    const front = await askAx('focus')
    opening.sure = plain(front?.window ?? '').includes(bare)
    if (front && front.hwnd !== opening.was && !apps.isDesktop(front) && Date.now() > until - 6000) break
  }
  dive.expected = null
  return { info: { status: 'executed' } }
}

/** Names in the Start menu, read once in the background. */
export let startMenu = []
export const readStartMenu = () =>
  win.startMenu().then((list) => {
    startMenu = list
    // The first time takes longer, so not during the first command.
    brief.hintsFor('begin', { apps: list.map(({ name }) => name) })
  }, () => {})
