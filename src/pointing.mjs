/**
 * Clicking, with the checks that go before it.
 */

import { PICTURE } from './aim.mjs'
import { actsFor, heldClickNeeds, isForHands } from './hands.mjs'
import { byHands } from './handwork.mjs'
import { deskdive } from './motor.mjs'
import { askAx } from './reader.mjs'
import * as risk from './risk.mjs'
import { aimed, keepPicture, observe, shown, TINY } from './screen.mjs'
import { dive } from './state.mjs'
import { waited, waitForAll } from './talking.mjs'
import { keyboardOwner } from './terminals.mjs'
import { startsSomething } from './typing.mjs'
import * as win from './windows.mjs'
import { WINDOWS } from './windows.mjs'

const open = (intent, target) => ({
  update: { semantic_action: { intent, target, expected_effect: `${target} is open` } },
})

export function toDeskDive(step) {
  if (step.open_app) return open('launch_app', step.open_app)
  if (step.open_url) return open('open_url', step.open_url)
  if (step.type !== undefined) return { action: { text: step.type } }
  if (step.keys) return { action: { key: { chord: step.keys } } }
  if (step.wait_ms) return { action: { wait: { secs: Math.floor(step.wait_ms / 1000), nanos: (step.wait_ms % 1000) * 1e6 } } }
  if (step.drag) return { action: { drag: { from: { point: step.drag.from }, to: { point: step.drag.to } } } }
  const { x, y, amount, button = 'left', count = 1 } = step.click ?? step.scroll
  const target = { point: { x, y } }
  return { action: step.click ? { click: { target, button, count } } : { scroll: { target, delta: amount } } }
}

export const ADMIN = 'BLOCKED: this program runs as administrator, and Windows lets no other program click or type in it. Tell him that he has to do this himself. Nothing was done'
export const NO_MONEY = 'BLOCKED: buying and paying is not done from a phone. The user has to do that at the computer. Nothing was clicked'

/**
 * Does one action. With `ask`, DeskDive holds it first: it shows the question in the bar and
 * only goes on after a yes from the user. Claude cannot answer it. `where` is the spot in the
 * picture, for the phone.
 */
export async function act(action, ask, where, still) {
  if (!ask) return deskdive('desktop_act', action)
  // He said "je hebt toestemming" about this very question. Money always gets a question of its own.
  if (dive.granted?.what === ask && Date.now() < dive.granted.until && !risk.costsMoney(ask)) {
    dive.granted = null
    dive.askedYes = true
    const done = await deskdive('desktop_act', action)
    return { ...done, info: { ...done.info, granted: true } }
  }
  await waitForAll()
  // While the user talked on, another window can have come to the front.
  if (waited && still && !(await still())) throw new Error('BLOCKED: the screen changed while the user was talking, so nothing was done. Look, and do it again')
  // A sharp picture: after the yes DeskDive compares the spot with it, and the phone shows it.
  // Of the display the action is for, which is not always the one with the front window.
  let display = aimed ?? shown
  if (WINDOWS && !where) {
    // A key goes to the window in front, which can have moved to another display.
    const { info } = await observe(TINY, display)
    display = win.displayOf(info.monitors, info.active_window)
  }
  keepPicture((await observe(PICTURE, display)).image)
  const result = await deskdive('desktop_act', { ...action, ask: ask.slice(0, 160) })
  return { ...result, info: { ...result.info, ask, where } }
}

/** Shows Claude the spot from nearby, once, before a click on something that has no name. */
export async function lookCloser(details, at, why = '') {
  const { info } = await observe(TINY, shown)
  const { bounds } = info
  const [width, height] = [Math.round(bounds.width * 0.3), Math.round(bounds.height * 0.3)]
  const corner = { x: Math.round(at.x - width / 2), y: Math.round(at.y - height / 2) }
  const near = await askAx('closeup', { ...corner, width, height })
  if (!near?.image) return
  dive.closeUp = { ...corner, width, height, picture: { width: near.width, height: near.height }, display: shown?.id, x0: details.x, y0: details.y, until: Date.now() + 60_000 }
  const error = new Error(why ? `${why}, which is ${near.width} by ${near.height}` : `nothing was clicked yet, because that spot has no name. This picture is a close-up of it, and the red cross is where you would click. Look what is under the cross. If that is right, send the same click again. If not, send click with zoomed true and x and y in pixels of THIS close-up, which is ${near.width} by ${near.height}. Then send the steps after it again too`)
  error.image = { type: 'image', data: near.image, mimeType: 'image/png' }
  throw error
}

/** Whether the file whose menu was opened last is a program. Null when that is not known. */
let menuStarts = null

/** The click itself. With a key held, or with the middle button, it is for the hands. */
async function press(details, ask, still, over) {
  const step = { click: details }
  const where = { x: details.x, y: details.y }
  if (!isForHands(step)) return act(toDeskDive(step), ask, where, still)
  const { info } = await observe(TINY, aimed ?? shown)
  return byHands(actsFor(step, info.bounds), { ask, where, still, over })
}

/** A click, held when the thing under it sends, deletes, pays or agrees to something. */
export async function click(details, at, item) {
  if (!WINDOWS) return deskdive('desktop_act', toDeskDive({ click: details }))
  const strict = dive.source === 'phone'
  // What is really there now, and what the list said. Either one can make it risky.
  const found = await askAx('at', at)
  if (found?.admin) throw new Error(ADMIN)
  const still = async () => {
    const now = await askAx('at', at)
    return now?.name === found?.name && now?.kind === found?.kind && now?.process === found?.process
  }
  // A bin without a label in a row: by name you mean the row, but a spot can be the bin.
  const there = found?.unnamed && !item ? { ...found, name: '', kind: 'button' } : (found ?? { name: '', kind: '' })
  const real = { name: there.name || item?.name, kind: there.kind || item?.kind }
  const under = there.under ?? []
  if (strict && (risk.costsMoney(there.inner, 'button') || under.some((name) => risk.costsMoney(name, 'button')) || risk.costsMoney(there.name, there.kind) || risk.costsMoney(item?.name, item?.kind))) throw new Error(NO_MONEY)
  // A right click pastes in a terminal, and so does Paste in a menu. That runs what is copied.
  if ((details.button === 'right' && (there.terminal || (found && there.process !== 'explorer' && win.shellReason({ process: there.process ?? '?', class: '' })))) || (risk.pastes(real.name) && (await keyboardOwner()).shell)) {
    throw new Error('BLOCKED: this would paste into a terminal, which runs it. Nothing was clicked')
  }
  // A right click elsewhere only opens a menu. The terminal in an editor does not always say
  // that it is one, so there an unnamed spot asks.
  // Nobody could say what is there. A terminal in VS Code is one that sendNow has checked.
  const blind = !found && (!item || details.button === 'right' || (details.count >= 2 && !/^Terminal \d+ /.test(item.name)))
  if (details.button === 'right') {
    menuStarts = there.process === 'explorer' && real.name ? await startsSomething(real.name) : null
    const asks = blind ? 'Rechtsklik op een plek die ik niet kon controleren' : win.isEditor({ process: there.process }) && !real.name ? `Rechtsklik in ${there.process}` : null
    return press(details, asks, undefined, there.hwnd)
  }
  // From nearby first: a click just beside it does nothing, or the wrong thing. Not in a program to
  // make things in: there nearly every spot is without a name, and Ctrl+Z takes a mistake back.
  if (found && !item && !there.name && !details.sure && !risk.MAKES.test(there.process ?? '')) await lookCloser(details, at)
  // An icon inside a row, such as a bin, does something else than the row.
  const inner = there.inner && risk.clickNeeds({ name: there.inner, kind: 'button' })
  let needs = (item && risk.clickNeeds({ name: item.name, kind: item.kind })) ?? risk.clickNeeds(real, strict) ?? (inner || null)
  // Reflow Dive itself runs in such a window. Closed by mistake, the phone cannot reach the PC.
  if (!needs && /^(?:close|sluiten|exit|afsluiten|close (?:tab|window|pane|all tabs)|(?:tabblad|venster|deelvenster) sluiten)\b/i.test(real.name ?? '') && (there.terminal || there.process === 'node' || (there.process && win.shellReason({ process: there.process, class: there.class ?? '' }) && !/^explorer$/i.test(there.process)))) needs = `${real.name} (sluit een opdrachtvenster)`
  // Other buttons at the same spot of a web page. Which one is on top is not certain.
  needs ??= under.map((name) => risk.clickNeeds({ name, kind: 'button' })).find(Boolean) ?? null
  if (blind) needs ??= 'een plek die ik niet kon controleren'
  // "Openen" in the file window of a browser gives that file to the page.
  if (!needs && there.class === '#32770' && risk.BROWSER.test(there.process ?? '') && /^(?:open|openen)$/i.test(real.name ?? '')) needs = 'Openen (het bestand gaat naar de webpagina)'
  // "Openen" in the menu of a file in a folder starts it, just like a double click.
  if (!needs && there.process === 'explorer' && real.kind === 'menu item' && /^(?:open|openen)(?: (?:met|with)\b.*)?$/i.test(real.name)) {
    const starts = menuStarts
    menuStarts = null
    if (starts !== false) needs = `${real.name} (kan een programma starten)`
  }
  if (!needs && details.count >= 2 && there.process === 'explorer' && (await startsSomething(real.name))) return press(details, `Starten: ${real.name}`, undefined, there.hwnd)
  // Something can lie on top of what the list says, such as a cookie notice. Then the user has
  // to know what is really going to be pressed.
  const same = (a, b) => a.toLowerCase().includes(b.toLowerCase()) || b.toLowerCase().includes(a.toLowerCase())
  // In a web page it is not certain what is on top, so there the risky name always comes first.
  if (item?.name && there.name && !same(item.name, there.name)) dive.otherThing = `"${there.name.slice(0, 60)}" lay on that spot and not only "${item.name.slice(0, 60)}", so look whether the right one was pressed.`
  // "OK" says yes to whatever its window asks. When all of its words can be read and are harmless,
  // there is nothing to ask.
  if (needs && needs === real.name && risk.saysYes(needs) && there.class === '#32770' && !under.length && !inner && risk.plainQuestion((await askAx('dialog', { hwnd: there.hwnd }))?.text)) needs = null
  if (needs && item?.name && there.name && !same(item.name, there.name)) {
    const onTop = needs === there.name || (needs === item.name && !there.under)
    needs = onTop ? `${there.name} (dat ligt over ${item.name})` : `${needs} (daar staat ook ${there.name})`
  }
  // A held Alt downloads what is behind a link.
  const held = needs ? null : heldClickNeeds(details.hold, there)
  return press(details, needs ? `Klik: ${needs}` : held, still, there.hwnd)
}

/** A step in words, for a question that DeskDive came up with itself. */
export const describeStep = (step) => (step.keys ? `Toets: ${step.keys.join('+')}` : step.type ? `Typen: ${step.type.slice(0, 120)}` : JSON.stringify(step).slice(0, 120))
