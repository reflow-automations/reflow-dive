/**
 * Typing and pressing keys, with the checks that go before it.
 */

import { dropDraft, showDraft, yesFirst } from './asking.mjs'
import { bypassOn, pageAddress } from './bypass.mjs'
import { stopCommand } from './commandline.mjs'
import { actsFor, holdKeyNeeds } from './hands.mjs'
import { byHands } from './handwork.mjs'
import { deskdive } from './motor.mjs'
import { act, ADMIN, NO_MONEY, toDeskDive } from './pointing.mjs'
import { askAx } from './reader.mjs'
import * as risk from './risk.mjs'
import { isInField } from './settle.mjs'
import { dive, halted, HALTED, inbox, pause } from './state.mjs'
import { restOfSpeech, TalkedOn, waitForAll } from './talking.mjs'
import { keyboardOwner, terminalShows } from './terminals.mjs'
import * as win from './windows.mjs'
import { WINDOWS } from './windows.mjs'
import { approves } from './words.mjs'

/** The field that has the keyboard, and the one the text was typed in. */
export let field = ''
export let typedIn = ''

/** Keeps track of what is in the field now, as far as it was typed here. */
export function noteTyped(step) {
  if (step.type !== undefined) {
    if (field !== typedIn) dive.typed = ''
    typedIn = field
    dive.typed += step.type
  } else if (step.keys) {
    const chord = step.keys.map((key) => key.toLowerCase()).join('+')
    if (/^shift\+(?:return|enter)$/.test(chord)) dive.typed += '\n'
    else if (chord === 'backspace') dive.typed = dive.typed.slice(0, -(step.times ?? 1))
    else if (/^(?:return|enter|ctrl\+(?:a|enter|return)|delete)$/.test(chord)) dive.typed = ''
  } else if (step.click_name && /^(?:row|item)$/.test(dive.pressed)) dive.typed = ''
}

export const OWN_PAGE = 'BLOCKED: this is the page for the phone of the user. It is not opened on this computer. Nothing was done'

/** A text longer than this is pasted. Shorter ones are for fields that show something with every letter. */
const PASTES = 24

/** Types or presses in an ordinary app, and holds what would send, delete or run something. */
async function typeSafely(step, chord, front) {
  const place = (of) => [of?.process, of?.hwnd, of?.control, of?.label].join('|')
  const still = async () => place(await askAx('focus')) === place(front)
  // The page for the phone can do what only he may do, such as the bypass.
  if (dive.ownHost && risk.isAddressBar(front) && `${front.value ?? ''} ${field === typedIn ? dive.typed : ''}${step.type ?? ''}`.toLowerCase().includes(dive.ownHost)) throw new Error(OWN_PAGE)
  if (chord) {
    // Enter can be the button of the page, so it matters which page it is.
    const presses = /(?:^|\+)(?:enter|return|space)$/.test(chord.join('+')) && risk.BROWSER.test(front?.process ?? '')
    if (presses) front.address = await pageAddress(front)
    let does = risk.chordDoes(chord, front)
    // Words in Blender are for its Python window. A number there is only a size.
    if (/^blender$/i.test(front?.process ?? '') && isEnter(chord) && /[a-z_]{2,}/i.test(field === typedIn ? dive.typed : '')) does = `Code starten in ${front.app || front.process}`
    // Enter on a file opens it, and a file can be a program.
    if (!does && isEnter(chord) && front?.process === 'explorer' && front.role !== 'AXTextArea' && (await startsSomething(front.label))) does = `Starten: ${front.label}`
    if (does && dive.source === 'phone' && (risk.costsMoney(front?.label, /button|menuitem|hyperlink/i.test(front?.role ?? '') ? 'button' : 'field') || (!presses && risk.costsMoney(front?.window)) || risk.onPayPage(front) || (presses && risk.hasLastButton((await askAx('list'))?.items ?? [], front)))) throw new Error(NO_MONEY)
    if (step.hold_ms) return byHands(actsFor(step), { ask: does ?? holdKeyNeeds(step.keys, front, risk.chordDoes), still })
    if (step.times > 1) {
      // One yes for forty times is not what he said yes to.
      if (does) throw new Error(`BLOCKED: ${step.keys.join('+')} needs a yes here, so it is not repeated. Press it once`)
      for (let i = 1; i < step.times; i++) {
        await deskdive('desktop_act', toDeskDive(step))
        // Enter and Space can bring the keyboard to another place, where they do something else.
        if (!isEnter(chord) && chord.join('+') !== 'space') continue
        await pause(150)
        const now = await askAx('focus')
        if (place(now) !== place(front) && (!risk.inSheet(front) || risk.chordDoes(chord, now))) throw new Error('BLOCKED: the keyboard is somewhere else after the first press, so it was not repeated. Look first')
      }
    }
    return act(toDeskDive(step), does, undefined, still)
  }
  // Tabs and line breaks go to the next cell of a sheet, so a whole table is one text.
  if (risk.inSheet(front)) {
    const cells = /[\t\r\n]/.test(step.type)
    // A formula can also come in pieces.
    const whole = (field === typedIn ? dive.typed : '') + step.type
    const carries = [...step.type.split(/[\t\r\n]+/), ...whole.split(/[\t\r\n]+/)].find((cell) => risk.cellCarries(cell))
    const asks = carries ? `Formule die iets van buiten haalt: ${carries.slice(0, 80)}` : null
    if (!cells) {
      if (asks) return act(toDeskDive(step), asks, undefined, still)
    } else {
      if (asks) await yesFirst(asks, undefined, still)
      // A page chooses its own title, so in a browser Enter is not pressed for a table: it is pasted.
      return risk.BROWSER.test(front.process ?? '') ? pasteText(step.type) : typeCells(step.type)
    }
  }
  // Without a text field every letter can be a shortcut of the site.
  if (risk.BROWSER.test(front?.process ?? '') && /(?:Button|Hyperlink|MenuItem|ListItem|DataItem|TreeItem|TabItem)$/.test(front.role ?? '')) {
    throw new Error('BLOCKED: no text field has the keyboard. Click the field first. Nothing was typed')
  }
  // One letter typed outside a text is a shortcut as well.
  const one = step.type.trim().toLowerCase()
  const does = one.length === 1 ? risk.chordDoes([one], front) : null
  if (does) return act(toDeskDive(step), does, undefined, still)
  if (/[\r\n]/.test(step.type) && front?.role === 'AXTextArea' && risk.BROWSER.test(front.process)) return pasteText(step.type)
  // Letter by letter a long text takes seconds. Not in a sheet, where every cell is a field.
  if (step.type.length > PASTES && front?.role === 'AXTextArea' && !/[\r\n]|https?:|www\./.test(step.type) && !risk.isChatSearch(front) && !risk.isAddressBar(front) && !/^(?:soffice|excel)/i.test(front.process)) return pasteText(step.type)
  // In a program for code Enter also adds spaces of its own, so a text with lines goes in whole.
  if (/[\r\n]/.test(step.type) && front?.role === 'AXTextArea' && win.isEditor(front)) return pasteText(step.type)
  if (!/[\r\n]/.test(step.type) || !risk.breaksSend(front)) return act(toDeskDive(step), null)
  if (risk.isChatSearch(front) || front?.class === '#32770') throw new Error('BLOCKED: this field takes one line, so type it without line breaks. For a message, click the message field first. Nothing was typed')
  if (front?.role !== 'AXTextArea') throw new Error('BLOCKED: this text has line breaks and no text field has the keyboard. Click the field first. Nothing was typed')
  // In a chat every line break would send what is there so far.
  let result
  for (const [i, line] of step.type.split(/\r?\n/).entries()) {
    if (i) result = await deskdive('desktop_act', { action: { key: { chord: ['Shift', 'Return'] } } })
    if (line) result = await deskdive('desktop_act', { action: { text: line } })
  }
  return result
}
/** Fills cells of a sheet, from the one that is chosen on: a tab is the next cell, a line the next row. */
async function typeCells(text) {
  const rows = text.replace(/(?:\r?\n)+$/, '').split(/\r?\n/).map((row) => row.split('\t'))
  if (rows.length > 200 || rows.some((row) => row.length > 30)) throw new Error('that is more than 200 rows of 30 cells. Do it in parts. Nothing was typed')
  let result
  const key = async (name) => (result = await deskdive('desktop_act', { action: { key: { chord: [name] } } }))
  for (const row of rows) {
    for (const [i, cell] of row.entries()) {
      if (i) await key('Tab')
      if (cell) result = await deskdive('desktop_act', { action: { text: cell } })
    }
    // After tabs this goes back to the first column, one row lower.
    await key('Return')
  }
  return result
}

/** Pastes, so line breaks stay in the text: typed ones can send a chat or a form. */
async function pasteText(text) {
  if (!(await askAx('copy', { text }))?.ok) throw new Error('the clipboard could not be used')
  try {
    const result = await deskdive('desktop_act', { action: { key: { chord: ['Ctrl', 'v'] } } })
    // The old clipboard goes back as soon as the text is there, or after this long.
    for (const until = Date.now() + 400; Date.now() < until; ) {
      await pause(60)
      if (isInField(text, (await askAx('content'))?.text)) break
    }
    return result
  } finally {
    await askAx('restore')
  }
}
const isEnter = (chord) => chord.length === 1 && ['enter', 'return'].includes(chord[0])

/** Whether opening this file in the folder in front starts a program or a script. */
export const startsSomething = async (name) => Boolean(name) && (await askAx('starts', { name }))?.starts !== false

/** Runs a typing or key step, or throws with the reason it is blocked. */
/** What had the keyboard at the last key or text. */
export let lastFront = null
export async function typeStep(step) {
  if (WINDOWS && step.keys) step = { ...step, keys: win.windowsKeys(step.keys) }
  let front = WINDOWS ? await askAx('focus') : null
  field = front ? [front.hwnd, front.control, front.label].join('|') : ''
  lastFront = front
  // A slow program gets a second chance before the user is asked for nothing.
  if (front && !front.role) front = (await askAx('focus')) ?? front
  if (WINDOWS && dive.expected && front && front.process !== dive.expected) {
    throw new Error(`BLOCKED: ${front.app || front.process} jumped to the front, so nothing was typed. Go back to the right window first`)
  }
  if (front?.admin && !(step.keys && win.switchesWindow(step.keys))) throw new Error(ADMIN)
  if (front?.password && step.type !== undefined) throw new Error('BLOCKED: this is a password field. The user has to type that. Nothing was typed')
  const chord = step.keys?.map((key) => key.toLowerCase())
  // Loose letters and Ctrl+V fill it just as well.
  if (front?.password && chord && !['tab', 'shift+tab', 'escape', 'esc'].includes(chord.join('+')) && (!win.switchesWindow(step.keys) || chord.includes('v'))) throw new Error('BLOCKED: this is a password field. The user has to fill that in. Only Tab, Shift+Tab and Escape work there. Nothing was pressed')
  // Escape closes the window with notifications, and types nothing.
  if (WINDOWS && chord && win.closesPanel(chord, front)) return deskdive('desktop_act', toDeskDive(step))
  const owner = await keyboardOwner()
  const isReturn = chord?.some((key) => key === 'return' || key === 'enter')
  const isCommand = chord?.some((key) => ['cmd', 'command', 'meta', 'super', 'win'].includes(key))
  const isPaste = isCommand && chord.includes('v')
  if (WINDOWS && chord && win.forbiddenChord(chord)) throw new Error(`BLOCKED: ${step.keys.join('+')} is not allowed. Use open_app to start something`)
  if (!owner.shell && !owner.session) return WINDOWS ? typeSafely(step, chord, front) : deskdive('desktop_act', toDeskDive(step))

  if (step.hold_ms || step.times > 1) throw new Error('BLOCKED: keys are not held down or repeated in a terminal. Nothing was pressed')
  const harmless = WINDOWS
    ? Boolean(chord) && win.harmlessInTerminal(chord)
    : (isCommand && !isPaste && !isReturn) || chord?.join('+') === 'ctrl+`'
  if (owner.shell) {
    if (harmless) return deskdive('desktop_act', toDeskDive(step))
    if (WINDOWS && chord?.join('+') === 'ctrl+c') return stopCommand()
    throw new Error(`BLOCKED: the keyboard is in a terminal that is not a running Claude Code session (${owner.shell}). For a command there is run_command. Nothing was typed`)
  }
  if (owner.waiting) throw new Error(`BLOCKED: "${owner.session}" is waiting on a question of its own. The user has to answer that. Nothing was typed`)

  if (isReturn) {
    if (chord.length > 1 || dive.draft?.number !== owner.number || dive.draft.session !== owner.session) throw new Error('BLOCKED: there is no text here that the user has been shown. Return was not pressed')
    if (bypassOn()) dive.sendApproved = true
    if (!dive.sendApproved && !dive.draft.asked) {
      // Not asked yet, so that happens now.
      await waitForAll()
      showDraft()
      throw new Error('BLOCKED: the user is being asked now. Stop here')
    }
    if (!dive.sendApproved) throw new Error('BLOCKED: the user has not said yes yet. Ask "Send it?" and stop. Return was not pressed')
    if (!(await terminalShows(dive.draft.text, true))) throw new Error('BLOCKED: the text the user said yes to is no longer in the box. Return was not pressed')
    const result = await deskdive('desktop_act', toDeskDive(step))
    dropDraft()
    dive.sendApproved = false
    return result
  }
  if (chord) {
    const clears = chord.join('+') === 'ctrl+u'
    if (!harmless && !clears && !['backspace', 'delete', 'left', 'right'].includes(chord.join('+'))) {
      throw new Error(`BLOCKED: ${step.keys.join('+')} is not allowed in a Claude Code session`)
    }
    // He said yes to the text as it was shown, or is about to.
    if (!harmless && !clears && dive.draft?.number === owner.number && dive.draft.session === owner.session) throw new Error('BLOCKED: the user has been shown the text that is there, so it is not changed bit by bit. Clear it with ctrl+u and type all of it again. Nothing was pressed')
    const result = await deskdive('desktop_act', toDeskDive(step))
    if (clears) dropDraft()
    return result
  }

  // One key can answer a menu, and "!" turns the session into a shell.
  if (step.type.trim().length < 2) throw new Error('BLOCKED: single characters are not typed into Claude Code sessions')
  if (/^\s*!/.test(step.type)) throw new Error('BLOCKED: "!" at the start would run a shell command')
  // Pasted, so line breaks stay in the message instead of sending it.
  if (!(await askAx('copy', { text: step.type }))?.ok) throw new Error('the clipboard could not be used')
  let result
  let landed = false
  // From here the box holds something the user has not seen, so an earlier yes is void.
  const before = dive.draft?.number === owner.number && dive.draft.session === owner.session ? dive.draft.text : ''
  dropDraft()
  dive.sendApproved = false
  try {
    result = await deskdive('desktop_act', { action: { key: { chord: [WINDOWS ? 'Ctrl' : 'Cmd', 'v'] } } })
    for (let tries = 0; tries < 15 && !landed; tries++) {
      await pause(100)
      landed = await terminalShows(step.type)
    }
  } finally {
    await askAx('restore')
  }
  if (!landed) throw new Error(`the text did not show up in "${owner.session}". Nothing was sent. Look before trying again`)
  dive.draft = { number: owner.number, session: owner.session, text: before + step.type, made: Date.now() }
  // Kept without a question after a stop: "stuur maar" shows it again first.
  if (halted()) throw new Error(HALTED)
  const words = await restOfSpeech()
  // "en stuur het" is about this text, and that is what the question is for.
  if (words && approves(words)) inbox.splice(0, inbox.length, ...inbox.filter(({ press }) => press !== dive.workingPress))
  else if (words) throw new TalkedOn(words, true)
  // With the bypass on it goes at once, unless he said that it has to wait.
  if (bypassOn() && !/\bniet (?:meteen |direct |gelijk )?(?:versturen|verzenden|sturen)\b|\bstuur (?:het |hem |dat )?(?:nog )?niet\b|\balleen (?:maar )?typen\b/i.test(dive.working)) {
    const { info } = await typeStep({ keys: ['Return'] })
    return { info: { ...info, sent: true } }
  }
  showDraft()
  return result
}
