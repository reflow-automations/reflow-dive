/**
 * Pictures of the screen, the names on it, and what Claude is told about them.
 */

import { PICTURE, pictureFor } from './aim.mjs'
import { review } from './asking.mjs'
import * as brief from './brief.mjs'
import { deskdive } from './motor.mjs'
import { startMenu } from './opening.mjs'
import { askAx } from './reader.mjs'
import * as risk from './risk.mjs'
import { settle } from './settle.mjs'
import { siteTips } from './sites.mjs'
import { canvas, checkDrawn } from './showing.mjs'
import { dive, halted, HALTED, own, pause, plain, tell } from './state.mjs'
import * as win from './windows.mjs'
import { WINDOWS } from './windows.mjs'

export function keepPicture(image) {
  dive.lastImage = image
  dive.lastImageAt = Date.now()
  tell({ picture: dive.lastImageAt })
}

export const TINY = { max_size: [64, 64] }

/** The display Claude was last shown. Its clicks by position belong to that picture. */
export let shown = null

/**
 * A picture of one display. On a Mac that is what DeskDive takes by itself. On Windows it
 * would be all displays side by side, too small to read, so one is always named. DeskDive
 * then uses the same display for the next click.
 */
/** The display that was looked at last. DeskDive takes the next position on that one. */
export let aimed = null
export async function observe(options, display) {
  aimed = display ?? null
  const size = pictureFor(options, display)
  try {
    return await deskdive('desktop_observe', display ? { ...size, monitor_id: display.id } : size)
  } catch (error) {
    // That display was switched off or unplugged, so nothing belongs to it any more.
    if (display && /Invalid input: monitor/.test(error.message) && shown?.id === display.id) shown = null
    throw error
  }
}

/** A tiny look at the last display, or at whatever there is when that one has gone. */
export const glance = () => observe(TINY, shown).catch((error) => (shown ? Promise.reject(error) : observe(TINY)))

/** A picture of the display with the front window. */
export async function observeFront(options = PICTURE) {
  if (!WINDOWS) return observe(options)
  let screen = await (shown ? observe(options, shown).catch((error) => (shown ? Promise.reject(error) : observe(TINY))) : observe(TINY))
  const display = win.displayOf(screen.info.monitors, screen.info.active_window)
  if (display.id !== shown?.id) screen = await observe(options, display)
  shown = display
  return screen
}

/** How many pixels the picture has that Claude was shown last. Its positions are pixels of that one. */
export let sight = null
const showToClaude = (screen) => {
  sight = { width: screen.info.width, height: screen.info.height }
  // A new picture: what the last close-up showed can have moved.
  dive.closeUp = null
  keepPicture(screen.image)
}

/** A small look at the front window, against the last one and against the one that was marked. */
export async function quickLook(mark = false) {
  const seen = await askAx('look', mark === true ? { mark } : {})
  return seen?.hwnd ? { ...seen, id: seen.hwnd, title: isSecret(seen) ?? seen.title } : null
}

/** No browser was in front when a link was opened, so it can still have to start. */
export const patient = (before) => !risk.BROWSER.test(before?.process ?? '')

/** Waits for what the last step does, and then takes the picture and the names together. `seen` when that was waited for already. */
export async function settledScreen(kind = 'press', before = null, seen = null) {
  if (WINDOWS) {
    const effect = seen ?? await settle(kind, before, { look: quickLook, pause, halted, patient: patient(before) })
    return { ...(await currentScreen()), ...effect }
  }
  const giveUp = Date.now() + 800
  await pause(100)
  let screen = await observeFront()
  while (Date.now() < giveUp) {
    await pause(80)
    const next = await observeFront()
    const still = next.image.data === screen.image.data
    screen = next
    if (still) break
  }
  const names = await askAx('list')
  dive.expected = names?.process ?? null
  namesNow = names?.items ?? namesNow
  await checkDrawn()
  showToClaude(screen)
  return { ...screen, names }
}

/** The picture, the names and the open windows of now, without telling anybody. */
async function look() {
  // While the display is off, a picture shows what was there before.
  if (WINDOWS) await askAx('wake')
  const [screen, list, front, windows] = await Promise.all([observeFront(), askAx('list'), WINDOWS ? askAx('focus') : null, WINDOWS ? askAx('windows') : null])
  // A busy program can be late once.
  const names = list?.items ? list : await askAx('list')
  return { ...screen, names: names?.items ? names : null, front, windows: windows?.open }
}

/** The name in his own list of a program whose titles he keeps to himself, or null. */
const isSecret = (window) => own.read().hidden.find((name) => [window?.app, window?.process].some((one) => one?.toLowerCase().includes(name.toLowerCase()))) ?? null

/** The open windows as Claude has them in its list. A number belongs to the last list it got. */
export let openWindows = []
/**
 * The words that go with a picture. A new command gets the date and all the windows, a result
 * only when a window came or went.
 */
export function describe(screen, command = null) {
  const windows = (screen.windows ?? []).slice(0, 12).map((window) => {
    const name = isSecret(window)
    return name ? { ...window, app: name, hidden: true } : window
  })
  const ids = (list) => list.map(({ id }) => id).sort().join()
  const fresh = command !== null || (windows.length > 0 && ids(windows) !== ids(openWindows))
  if (fresh) openWindows = windows
  const { lines } = own
  const secret = Boolean(isSecret(screen.names))
  const more = command === null ? [] : siteTips(command, secret ? '' : (screen.info.active_window?.title ?? ''), { own: lines, apps: startMenu })
  return brief.describe(screen, { shown, canvas, secret, more, said: command ?? dive.working, ...(fresh ? { windows } : {}), ...(command === null ? {} : { now: new Date(), sites: lines.filter(({ url }) => url).map(({ said }) => said) }) })
}
export async function currentScreen() {
  const screen = await look()
  await checkDrawn()
  dive.expected = screen.names?.process ?? null
  namesNow = screen.names?.items ?? namesNow
  showToClaude(screen)
  return screen
}

export function lookAhead() {
  if (!WINDOWS || dive.busy || review !== null) return
  dive.ahead = { at: Date.now(), stops: dive.stops, screen: look().catch(() => null) }
}
/** That screen, when it is still the one that is there. */
export async function screenAhead() {
  const mine = dive.ahead
  dive.ahead = null
  if (!mine || mine.stops !== dive.stops || Date.now() - mine.at > 1500) return null
  const screen = await mine.screen
  const front = screen?.front && (await askAx('focus'))
  if (!front || front.hwnd !== screen.front.hwnd || front.window !== screen.front.window || Date.now() - mine.at > 2000) return null
  await checkDrawn()
  dive.expected = screen.names?.process ?? null
  showToClaude(screen)
  return screen
}

/** Names on the screen, so the speech model writes them the way they are written there. */
export let namesNow = []
let lookingUp = null
/** Called when somebody starts to talk. By the end of the sentence it has the names of now. */
export function lookUpNames() {
  if (!WINDOWS || dive.busy) return
  lookingUp ??= askAx('list').then((names) => names?.items && (namesNow = names.items)).finally(() => (lookingUp = null))
}
/** The names of the chats, tabs and files in the list, to compare what was heard with. */
export const onScreen = () => [...new Set(namesNow.filter(({ kind }) => ['row', 'item', 'tab', 'option'].includes(kind)).map(({ name }) => win.nameIn(name)).filter((name) => name.length > 2))]
export const likelyWords = () => (WINDOWS ? win.likelyNames(namesNow, startMenu.map(({ name }) => name), own.all()).join(', ') : '')

/** Finds one named control in the front window, waiting a little for it to appear. */
export async function findByName({ name, kind, nth }, looking = false) {
  const giveUp = Date.now() + 2500
  // A new screen gets a moment to load before its off-screen parts are searched.
  let reveal = Date.now() + 500
  let revealed = false
  for (;;) {
    if (halted()) throw new Error(HALTED)
    const names = await askAx('list')
    const matches = win.matchNames(names?.items ?? [], name, kind)
    // It only looks like the name, and the right one can be out of view. Then look for that first.
    const unsure = matches.length > 0 && !matches.sure && !revealed
    if (matches.guess && revealed) throw new Error(`nothing is called "${name}". The nearest is ${matches[0].kind} "${matches[0].name}". When that is the one he means, use that whole name. Nothing was clicked`)
    if (matches.length && !unsure) {
      if (nth ? nth > matches.length : matches.length > 1) {
        const listed = matches.slice(0, 8).map((item, i) => `${i + 1}. ${item.kind} "${item.name}"`)
        const same = new Set(matches.map((item) => plain(item.name))).size === 1
        throw new Error(`"${name}" matches ${matches.length} things, so nothing was clicked: ${listed.join('; ')}. ${same ? 'Add kind or nth' : 'Use the whole name of the one the user meant. When his words do not say which one, do not choose: ask him, with the names'}`)
      }
      const item = matches[(nth ?? 1) - 1]
      if (names.process) dive.expected = names.process
      // Pointing at it is fine, pressing it does nothing.
      if (item.state === 'disabled' && !looking) throw new Error(`"${item.name}" is disabled`)
      return item
    }
    if (unsure || Date.now() > reveal) {
      reveal = Infinity
      revealed = true
      if (await askAx('reveal', { name })) {
        await pause(250)
        continue
      }
      if (unsure) continue
    }
    if (Date.now() > giveUp) {
      // The taskbar, the small icons in it and notifications are never the window in front.
      const bar = WINDOWS ? win.matchNames((await askAx('list', { where: 'bar' }))?.items ?? [], name, kind) : []
      if (bar.length === 1 && bar.sure) return bar[0]
      throw new Error(`nothing in the front window is named "${name}"`)
    }
    await pause(80)
  }
}
