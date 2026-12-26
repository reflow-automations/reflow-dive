// Run with: node --test tests/
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isApp, isDesktop, nearestApps, resolveApp, soundsLikeApp } from '../src/apps.mjs'
import { startApps } from '../src/windows.mjs'

const names = ['Calculator', 'ChatGPT', 'Claude', 'Clock', 'Discord', 'File Explorer', 'Google Chrome', 'LibreOffice Calc', 'LibreOffice Writer', 'Microsoft Teams', 'Notepad', 'OBS Studio', 'Outlook', 'Settings', 'Slack', 'Spotify', 'Terminal', 'Uninstall Zoom Workplace', 'Visual Studio Code', 'WhatsApp', 'Windows PowerShell', 'Zoom Workplace', 'Git FAQs (Frequently Asked Questions)']
const menu = names.map((name) => ({ name, id: `id of ${name}` }))
const front = (process, extra = {}) => ({ process, class: '', app: process, window: '', ...extra })
const is = (said) => resolveApp(said, menu)

test('the program that is meant, by its other names too', () => {
  const cases = { Slack: 'Slack', slek: 'Slack', kladblok: 'Notepad', Chrome: 'Google Chrome', krom: 'Google Chrome', 'de rekenmachine': 'Calculator', instellingen: 'Settings', verkenner: 'File Explorer', cloud: 'Claude', 'de Claude app': 'Claude', 'VS Code': 'Visual Studio Code', teams: 'Microsoft Teams', 'chat gpt': 'ChatGPT', 'Whats App': 'WhatsApp', obs: 'OBS Studio', zoom: 'Zoom Workplace', powershell: 'Windows PowerShell' }
  for (const [said, name] of Object.entries(cases)) {
    assert.equal(is(said)?.name, name, said)
    assert.equal(is(said).id, `id of ${name}`)
  }
})

test('Claude Code is a part of the Claude app, and never a command window', () => {
  for (const said of ['Claude Code', 'cloud code']) assert.deepEqual([is(said).name, is(said).option], ['Claude', 'Code'])
  assert.equal(is('Claude').option, undefined)
  assert.equal(is('Claude').terminal, undefined)
  assert.equal(is('terminal').terminal, true)
  assert.equal(resolveApp('Claude Code', [{ name: 'Slack', id: 'x' }]), null)
})

test('what is not there is not guessed, and nothing is uninstalled', () => {
  for (const said of ['Excel', 'n8n', 'ClickUp', 'Slackbot', 'uninstall zoom workplace', 'verwijder zoom', '', 'de']) assert.equal(is(said), null, said)
  assert.equal(nearestApps('Excel', menu)[0], 'LibreOffice Calc')
  assert.ok(!nearestApps('zoom', menu).some((name) => /uninstall/i.test(name)))
})

test('own names go first, for an app and for a site', () => {
  const own = [{ said: 'n8n', url: 'https://n8n.example.com/' }, { said: 'excel', app: 'LibreOffice Calc' }, { said: 'claude', app: 'Claude', option: 'Code' }, { said: 'weg', app: 'Bestaat niet' }]
  assert.deepEqual(resolveApp('N8N', menu, own), { name: 'n8n', url: 'https://n8n.example.com/' })
  assert.equal(resolveApp('excel', menu, own).name, 'LibreOffice Calc')
  assert.equal(resolveApp('Claude', menu, own).option, 'Code')
  assert.equal(resolveApp('weg', menu, own), null)
  assert.equal(resolveApp('Slack', menu, [{ said: 'Slack', app: 'Slick' }]).name, 'Slack')
})

test('a window is matched to the app that was asked for', () => {
  assert.ok(isApp(front('Notepad', { app: 'Notepad.exe' }), 'Notepad'))
  assert.ok(isApp(front('chrome', { app: 'Google Chrome' }), 'Chrome'))
  assert.ok(isApp(front('Code', { app: 'Visual Studio Code' }), is('vs code')))
  assert.ok(isApp(front('ApplicationFrameHost', { app: 'Calculator', window: 'Calculator' }), 'Calculator'))
  assert.ok(isApp(front('explorer', { class: 'CabinetWClass' }), 'File Explorer'))
  assert.ok(isApp(front('soffice.bin', { app: 'LibreOffice', window: 'Budget.ods - LibreOffice Calc' }), is('calc')))
  assert.ok(isApp(front('ms-teams', { app: 'Microsoft Teams' }), is('teams')))
  // The desktop and the taskbar belong to Explorer as well.
  assert.ok(!isApp(front('explorer', { class: 'Progman' }), 'File Explorer'))
  assert.ok(isDesktop(front('explorer', { class: 'Shell_TrayWnd' })) && isDesktop(front('SearchHost', { class: 'Windows.UI.Core.CoreWindow' })) && !isDesktop(front('Slack')))
  assert.ok(!isApp(front('Slack'), 'Notepad'))
})

test('a program with nearly the same name is another program', () => {
  // The program claude.exe in a command window is not the Claude app.
  assert.ok(!isApp(front('claude', { class: 'ConsoleWindowClass', app: 'Claude' }), is('Claude')))
  assert.ok(!isApp(front('WindowsTerminal', { class: 'CASCADIA_HOSTING_WINDOW_CLASS', window: 'Claude' }), is('Claude')))
  assert.ok(!isApp(front('Code', { app: 'Visual Studio Code' }), is('Claude Code')))
  assert.ok(!isApp(front('soffice.bin', { app: 'LibreOffice', window: 'Brief.odt - LibreOffice Writer' }), is('calc')))
  assert.ok(!isApp(front('chrome', { app: 'Google Chrome', window: 'Slack prijzen - Google Chrome' }), is('Slack')))
})

test('the answer of Windows is read, with ids that hold a path', () => {
  assert.deepEqual(startApps('Slack\tcom.slack!Slack\r\nOBS Studio\t{6D80}\\obs\\obs64.exe\r\nSlack\tolder\r\n\r\nNo id\t\r\n'), [{ name: 'Slack', id: 'com.slack!Slack' }, { name: 'OBS Studio', id: '{6D80}\\obs\\obs64.exe' }])
})

test('a part of a name starts nothing, and neither does a word that only resembles one', () => {
  const real = ['Flow Lab', 'Node.js', 'Video-editor', 'Telegram', 'Portal Knights', 'Dev Home', 'Weather', 'LibreOffice Base', 'Event Viewer', 'Game Bar', 'Computer Management', 'Slack', 'WhatsApp', 'Google Chrome', 'Visual Studio Code'].map((name) => ({ name, id: name }))
  for (const said of ['de flow', 'flow', 'de node', 'de video', 'het portaal', 'Tom', 'het event', 'de game', 'computer', 'de portal']) assert.equal(soundsLikeApp(said, real), null, said)
  assert.equal(soundsLikeApp('Slaak', real)?.name, 'Slack')
  assert.equal(soundsLikeApp('Watsap', real)?.name, 'WhatsApp')
})
