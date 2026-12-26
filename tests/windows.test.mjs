// Run with: node --test tests/windows.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as win from '../src/windows.mjs'

const front = (process, extra = {}) => ({ process, class: '', app: process, window: '', label: '', control: 'Edit/', inside: '', ...extra })

test('shells, launchers and boxes that run commands are blocked', () => {
  for (const name of ['WindowsTerminal', 'cmd', 'powershell', 'pwsh', 'conhost', 'mintty', 'alacritty', 'wezterm-gui', 'SearchHost', 'StartMenuExperienceHost', 'PowerToys.PowerLauncher']) {
    assert.ok(win.shellReason(front(name)), name)
  }
  // Any program in a console window, whatever it is called.
  assert.ok(win.shellReason(front('node', { class: 'ConsoleWindowClass' })))
  assert.ok(win.shellReason(front('')))
  assert.ok(win.shellReason(front('explorer', { class: '#32770' })))
  assert.ok(win.shellReason(front('explorer', { class: 'CabinetWClass', label: 'Address Bar' })))
  assert.ok(win.shellReason(front('explorer', { class: 'CabinetWClass', control: undefined })))
})

test('in a folder the search box is allowed and the address bar is not', () => {
  const folder = { class: 'CabinetWClass', label: 'Search Downloads' }
  assert.equal(win.shellReason(front('explorer', { ...folder, control: 'TextBox/TextBox', inside: 'AutoSuggestBox/FileExplorerSearchBox/Search < CommandBar//' })), null)
  for (const inside of ['PART_AutoSuggestBox', 'AutoSuggestBox', 'Breadcrumb Bar']) assert.ok(win.shellReason(front('explorer', { ...folder, control: 'Edit/TextBox', inside })), inside)
  // A name alone, which a folder can have, is no proof.
  assert.ok(win.shellReason(front('explorer', { ...folder, control: 'TextBox/TextBox', inside: 'AutoSuggestBox/PART_AutoSuggestBox/Address < CabinetWClass//FileExplorerSearchBox' })))
  assert.ok(win.shellReason(front('explorer', { ...folder, control: 'TextBox/TextBox', inside: 'AutoSuggestBox/PART_AutoSuggestBox/x < Pane/FileExplorerSearchBox/' })))
})

test('ordinary apps are not blocked', () => {
  for (const name of ['notepad', 'chrome', 'WINWORD', 'Slack', 'claude', 'Code']) assert.equal(win.shellReason(front(name)), null, name)
  assert.equal(win.shellReason(front('explorer', { class: 'CabinetWClass', label: 'photo.png', inside: 'UIItemsView' })), null)
})

test('editors and terminals inside other apps are recognised', () => {
  for (const name of ['Code', 'Cursor', 'Antigravity', 'Antigravity IDE', 'idea64']) assert.ok(win.isEditor(front(name)), name)
  assert.ok(win.saysTerminal(front('claude', { label: 'Terminal input' })))
  assert.ok(!win.saysTerminal(front('claude', { label: 'Prompt' })))
  assert.ok(win.isVsCode(front('Code')) && !win.isVsCode(front('Cursor')))
})

test('Mac keys become Windows keys', () => {
  assert.deepEqual(win.windowsKeys(['Cmd', 'n']), ['Ctrl', 'n'])
  assert.deepEqual(win.windowsKeys(['Cmd', 'Ctrl', 'f']), ['Ctrl', 'f'])
  assert.deepEqual(win.windowsKeys(['Option', 'Tab']), ['Alt', 'Tab'])
})

test('Ctrl chords do not reach a shell, and Win+R is never pressed', () => {
  for (const chord of [['ctrl', 'c'], ['ctrl', 'd'], ['ctrl', 'v'], ['ctrl', 'r'], ['return'], ['ctrl', 'shift', 'v']]) assert.ok(!win.harmlessInTerminal(chord))
  assert.ok(win.harmlessInTerminal(['ctrl', '`']))
  for (const key of ['win', 'windows', 'super', 'meta']) assert.ok(win.forbiddenChord([key, 'r']))
  // The microphone hotkey is for the user, not for Claude.
  assert.ok(win.forbiddenChord(['ctrl', 'alt', 'm']) && win.forbiddenChord(['ctrl', 'alt', 'k']))
  assert.ok(!win.forbiddenChord(['ctrl', 'r']) && !win.forbiddenChord(['win', 'd']))
})

test('the display with the window is picked, also left of the main one', () => {
  const at = (id, x, primary) => ({ id, primary, bounds: { x, y: 0, width: 1920, height: 1080 } })
  const displays = [at('left', -1920), at('main', 0, true), at('right', 1920)]
  const pick = (x) => win.displayOf(displays, { bounds: { x, y: 10, width: 800, height: 600 } }).id
  assert.deepEqual([pick(-1900), pick(100), pick(2000)], ['left', 'main', 'right'])
  assert.equal(win.displayOf(displays, null).id, 'main')
})

test('another Reflow Dive is found by its command line', () => {
  assert.ok(win.isListener('"C:\\Program Files\\nodejs\\node.exe" "C:\\Users\\me\\.claude-dive\\app\\src\\listen.mjs"'))
  assert.ok(win.isListener('node "D:\\code\\Reflow Dive Windows\\src\\listen.mjs" --input a.wav'))
  assert.ok(win.isListener('node D:\\code\\reflow-dive\\src\\listen.mjs'))
  assert.ok(!win.isListener('node C:\\code\\other\\src\\listen.mjs'))
})

test('the screen motor is started without keys', () => {
  const given = win.plainEnvironment({ Path: 'C:\\Windows', SystemRoot: 'C:\\Windows', SOME_API_KEY: 'test', GH_TOKEN: 'test' })
  assert.deepEqual(Object.keys(given), ['Path', 'SystemRoot'])
})

test('only some keys bring another window to the front', () => {
  assert.ok(win.switchesWindow(['Alt', 'Tab']) && win.switchesWindow(['Win', 'd']))
  assert.ok(!win.switchesWindow(['Ctrl', 'Tab']) && !win.switchesWindow(['Return']))
})

test('keys always come in one order, however they are written', () => {
  assert.deepEqual(win.windowsKeys(['Shift', 'Control', 's']), ['Ctrl', 'Shift', 's'])
  assert.deepEqual(win.windowsKeys(['Control', 'd']), ['Ctrl', 'd'])
  assert.deepEqual(win.windowsKeys(['Return']), ['Return'])
})

const names = (...args) => [...win.matchNames(...args)]

test('a chat in a page is one thing, though it is a row, a row in it and a photo', () => {
  const row = { kind: 'row', name: 'Berry Visser 17:52 See you tomorrow', x: 212, y: 364, width: 203, height: 61, page: true }
  const chat = [
    row,
    { ...row, y: 363, height: 58 },
    { kind: 'button', name: 'Berry Visser', x: 140, y: 364, width: 40, height: 40, page: true },
    { kind: 'row', name: 'Berry Visser 17:52', x: 237, y: 354, width: 114, height: 20, page: true },
  ]
  const other = { ...row, name: 'Berry and the others 18:13 kevin: fine', y: 303 }
  assert.deepEqual(names([other, ...chat], 'Berry Visser'), [row])
  // Two different chats stay two, so nothing is picked by chance.
  assert.equal(win.matchNames([other, ...chat], 'berry').length, 2)
  assert.deepEqual(names([other, ...chat], 'Berry Visser', 'button'), [chat[2]])
  assert.deepEqual(names(chat, 'Barry'), [])
})

test('outside such a page a name still means exactly what it says', () => {
  const row = { kind: 'row', name: 'Commit changes', x: 100, y: 100, width: 200, height: 40 }
  const button = { kind: 'button', name: 'Commit', x: 100, y: 100, width: 80, height: 20 }
  assert.deepEqual(names([row, button], 'commit'), [button])
  assert.equal(win.matchNames([button, { ...button, y: 105 }], 'Commit').length, 2)
})

test('a name in the last message of somebody else is not that chat', () => {
  const row = (name, y) => ({ kind: 'row', name, x: 212, y, width: 203, height: 61, page: true })
  const [piet, unknown, long] = [row('Piet Bakker 17:52 Jan komt ook morgen', 100), row('+31 6 12345678 18:00 groetjes van Berry Visser', 200), row('Jansen Bouw 12:00 ok', 300)]
  assert.deepEqual(names([piet, unknown], 'Jan'), [])
  assert.deepEqual(names([piet, unknown], 'Berry Visser'), [])
  // Half a word can be somebody else, so first there is a look for the right one.
  assert.equal(win.matchNames([piet, long], 'Jan').sure, false)
  assert.equal(win.matchNames([piet, row('Jan 17:00 hoi', 400)], 'Jan').sure, true)
})

test('a button in a row is itself, not the middle of the row', () => {
  const row = { kind: 'row', name: 'Archiveren Bewerken Verwijderen', x: 300, y: 50, width: 400, height: 40, page: true }
  const button = (name, x) => ({ kind: 'button', name, x, y: 50, width: 80, height: 30, page: true })
  const all = [row, button('Archiveren', 200), button('Bewerken', 300), button('Verwijderen', 400)]
  assert.deepEqual(names(all, 'Archiveren'), [all[1]])
  assert.deepEqual(names(all, 'Verwijderen'), [all[3]])
})

test('the speech model gets names from the screen, short and without the rest', () => {
  const items = [
    { kind: 'button', name: 'Opslaan' },
    { kind: 'row', name: 'Berry Visser 17:52 See you tomorrow' },
    { kind: 'row', name: 'Berry Visser 17:52' },
    { kind: 'field', name: 'Type a message' },
    { kind: 'row', name: 'a lower case line' },
    { kind: 'tab', name: 'Supabase | Dashboard' },
    { kind: 'button', name: 'A very long name of a button that nobody says' },
  ]
  assert.deepEqual(win.likelyNames(items, ['Moneybird', 'Uninstall Thing']), ['Berry Visser', 'Supabase', 'Opslaan', 'A very long', 'Moneybird'])
  const many = Array.from({ length: 300 }, (_, i) => ({ kind: 'row', name: `Naam${i}` }))
  assert.ok(win.likelyNames(many, many.map(({ name }) => `App${name}`)).join(', ').length <= 345)
})

test('an API key is only used when the user chose that', () => {
  assert.deepEqual(win.chosenKey({ ANTHROPIC_API_KEY: 'pretend' }), {})
  assert.deepEqual(win.chosenKey({ CLAUDE_DIVE_USE_API_KEY: '1' }), {})
  assert.deepEqual(win.chosenKey({ CLAUDE_DIVE_USE_API_KEY: '1', ANTHROPIC_API_KEY: 'pretend' }), { ANTHROPIC_API_KEY: 'pretend' })
})
