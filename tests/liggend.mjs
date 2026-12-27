/**
 * Tries the page of the phone held sideways, in a real Chrome with a made-up computer:
 *   node tests/liggend.mjs <folder of playwright-core> <chrome.exe> <folder for the pictures>
 * Nothing real is touched. Not part of `node --test`, because it needs a browser.
 */
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Phones, startRemote } from '../src/remote.mjs'

const [, , library, executablePath, pictures] = process.argv
const { chromium } = createRequire(import.meta.url)(library)
const HOST = 'pc.example.ts.net:8443'
const OWNER = 'me@example.com'
const calls = []
const note = (name) => async (...args) => void calls.push([name, ...args])

const browser = await chromium.launch({ executablePath, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
const desk = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage()
await desk.setContent('<body style="margin:0;height:1080px;background:linear-gradient(135deg,#0b2a6f,#071026);font:26px Segoe UI"><div style="position:absolute;left:60px;top:50px;width:1200px;height:860px;background:#fff;padding:40px;box-sizing:border-box"><h1>Usage Guard</h1><p>Claude usage: 64% gebruikt, 36% over</p><p style="font-size:18px">Kleine tekst: reset op maandag 28 december om 06:00</p></div><div style="position:absolute;right:0;top:0;width:60px;height:60px;background:lime"></div><div style="position:absolute;bottom:0;width:100%;height:48px;background:#111;color:#fff;text-align:right">09:16</div>')
const data = await desk.screenshot({ type: 'jpeg', quality: 80 })
let live = true
const hooks = { live: async (seen) => (live ? { same: seen === 'a', tag: 'a', screens: 3, screen: 1, type: 'image/jpeg', data } : null), view: async (n) => (calls.push(['view', n]), true), screen: async () => ({ type: 'image/jpeg', data, at: Date.now() }), here: () => {} }
for (const name of ['talk', 'text', 'answer', 'stop', 'lock', 'bypass', 'gone', 'pressed', 'released', 'wipe', 'wrong']) hooks[name] = note(name)
const phones = new Phones(join(mkdtempSync(join(tmpdir(), 'dive-liggend-')), 'phones.json'))
const remote = await startRemote({ port: 0, host: HOST, owner: OWNER, phones, hooks })
// Stands in for Tailscale: the name, the login, the address of the phone and HTTPS.
let newer = false
const between = createServer((from, to) => {
  const headers = { ...from.headers, host: HOST, 'tailscale-user-login': OWNER, 'x-forwarded-for': '100.64.0.2', ...(from.headers.origin ? { origin: `https://${HOST}` } : {}) }
  const out = request({ port: remote.port, host: '127.0.0.1', method: from.method, path: from.url, headers }, (reply) => {
    const added = newer && from.url === '/app.js' ? '\n// newer' : ''
    if (added) delete reply.headers['content-length']
    to.writeHead(reply.statusCode, reply.headers)
    reply.on('end', () => to.end(added))
    reply.pipe(to, { end: false })
  })
  out.on('error', () => to.destroy())
  from.pipe(out)
})
await new Promise((resolve) => between.listen(0, '127.0.0.1', resolve))

const upright = { width: 360, height: 780 }
const flat = { width: 780, height: 360 }
const context = await browser.newContext({ viewport: upright, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
const page = await context.newPage()
const wrong = []
page.on('pageerror', (error) => wrong.push(error.message))
page.on('console', (line) => line.type() === 'error' && !/401|409|favicon/.test(line.text()) && wrong.push(line.text()))
const shoot = (name) => page.screenshot({ path: join(pictures, `${name}.png`) })
const wait = (ms) => page.waitForTimeout(ms)
const seen = (id) => page.evaluate((id) => { const box = document.getElementById(id); return box.checkVisibility({ visibilityProperty: true, opacityProperty: true }) }, id)
const box = (id) => page.locator(`#${id}`).boundingBox()
const until = async (what, ms, check) => { for (const end = Date.now() + ms; Date.now() < end; await wait(100)) if (await check()) return; assert.fail(what) }

await page.goto(`http://localhost:${between.address().port}/`)
await page.fill('#code', phones.newCode())
await page.fill('#newPin', '482913')
await page.click('#pairForm button')
await page.waitForFunction(() => document.getElementById('screen').naturalWidth > 0)
remote.update({ heard: 'Open Usage Guard.', reply: 'Usage Guard staat open. Je hebt nog 36% over tot maandag.' })
await wait(400)
await shoot('1-rechtop')
for (const id of ['talk', 'stop', 'text', 'bypass', 'lock', 'live', 'aloud', 'wrong', 'reply']) assert.ok(await seen(id), `upright: ${id}`)
assert.ok(!(await seen('menu')))
const order = await Promise.all(['stop', 'enlarge', 'screens', 'caption', 'words', 'after', 'textForm', 'talk', 'below'].map(async (id) => (await box(id)).y))
assert.deepEqual(order, [...order].sort((a, b) => a - b), 'upright: the same order as before')
// On the home screen: the browser's own question when there is one, and else how to do it by hand
assert.ok(await seen('install'))
await page.evaluate(() => { const offer = new Event('beforeinstallprompt', { cancelable: true }); offer.prompt = async () => void (window.offers = (window.offers ?? 0) + 1); window.dispatchEvent(offer); window.kept = offer.defaultPrevented })
await page.click('#install')
assert.deepEqual(await page.evaluate(() => [window.kept, window.offers, document.getElementById('how').open]), [true, 1, false])
await page.click('#install')
await wait(200)
await shoot('1b-beginscherm')
assert.ok((await seen('howAndroid')) && !(await seen('howApple')))
await page.click('#howClose')
assert.ok(await page.evaluate(() => document.documentElement.scrollHeight >= innerHeight + 80), 'the page can be swiped, so the bar comes back')
await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')))
assert.equal(await page.textContent('#install'), 'Waar is de app?')
await page.click('#install')
assert.ok((await seen('howFound')) && !(await seen('howAndroid')))
await shoot('1c-waar-is-de-app')
await page.click('#howClose')
await page.evaluate(() => { document.documentElement.classList.remove('swipe'); localStorage.removeItem('installed') })
// Upright with a keyboard that takes half the page is still upright.
await page.setViewportSize({ width: 412, height: 380 })
assert.ok(!(await page.evaluate(() => document.documentElement.classList.contains('game'))))

await page.setViewportSize(flat)
await wait(700)
await shoot('2-liggend-bericht')
assert.ok(await seen('words'))
const picture = await page.evaluate(() => { const img = document.getElementById('screen'); const { width, height } = img.getBoundingClientRect(); const scale = Math.min(width / img.naturalWidth, height / img.naturalHeight); return { right: img.naturalWidth * scale, height: img.naturalHeight * scale } })
assert.equal(picture.height, flat.height, 'the picture has the full height')
for (const id of ['stop', 'menu', 'talk']) { const at = await box(id); assert.ok(at.x >= picture.right && at.x + at.width <= flat.width && at.y >= 0 && at.y + at.height <= flat.height, `${id} is beside the picture: ${JSON.stringify(at)}`) }
await until('the message goes away', 12_000, async () => !(await seen('words')) && !(await seen('status')))
await wait(600)
await shoot('3-liggend-leeg')
await page.touchscreen.tap(300, 150)
await wait(300)
assert.ok(await seen('words'), 'a touch brings it back')
assert.ok(await page.evaluate(() => Boolean(document.fullscreenElement)), 'full screen after a touch')
await page.touchscreen.tap(300, 100)
await wait(800)
assert.ok(!(await seen('words')), 'and another takes it away')

// Talking
const at = await box('talk')
await page.mouse.move(at.x + 48, at.y + 48)
await page.mouse.down()
await wait(1500)
assert.ok(await page.evaluate(() => document.getElementById('talk').classList.contains('live')))
await shoot('4-praten')
await page.mouse.up()
await until('the sound arrives', 5000, () => calls.some(([name]) => name === 'talk'))
remote.update({ busy: true, status: 'Ik open Paint' })
await wait(5500)
assert.ok(await seen('status'), 'while he works it stays')
await page.click('#stop')
await until('stop arrives', 3000, () => calls.some(([name]) => name === 'stop'))
remote.update({ busy: false, status: '', reply: `${'Dit is een lang antwoord, om te zien of het past. '.repeat(14)}Einde.` })
await wait(500)
await shoot('5-lang-antwoord')
assert.ok((await box('words')).height <= flat.height * 0.47)
const [heard, said] = [await box('heard'), await box('reply')]
assert.ok(heard.y + heard.height <= said.y, 'a long answer does not run through what he heard')

// The rest of the buttons
await page.click('#menu')
await wait(200)
await shoot('6-knoppen')
for (const id of ['text', 'screens', 'live', 'aloud', 'bypass', 'lock', 'stop', 'talk']) assert.ok(await seen(id), `sideways: ${id}`)
await page.fill('#text', 'open slack')
await page.click('#textForm button')
await until('typed words arrive', 3000, () => calls.some(([name, text]) => name === 'text' && text === 'open slack'))
await until('the buttons go away', 2000, async () => !(await seen('more')))
await page.click('#menu')
await page.click('#screens button:nth-child(2)')
await until('another screen', 3000, () => calls.some(([name, n]) => name === 'view' && n === 2))

// A question
remote.update({ review: { id: 5, title: 'Zal ik dit bericht versturen?', asked: 'Stuur Berry dat ik later ben', typed: 'Hoi Berry, ik ben tien minuten later.', why: 'Nee: het bericht blijft staan en er gaat niets weg.', where: { x: 0.5, y: 0.5 }, seconds: 60 } })
await wait(1200)
await shoot('7-vraag')
for (const id of ['yes', 'no', 'what']) { const spot = await box(id); assert.ok(spot.y >= 0 && spot.y + spot.height <= flat.height, `${id} fits`) }
await page.click('#yes')
await until('yes arrives', 3000, () => calls.some(([name, id, yes]) => name === 'answer' && id === 5 && yes))

// An old picture says so
live = false
await until('says there is no picture', 6000, () => page.evaluate(() => document.querySelector('figure').dataset.note === 'Geen beeld op dit moment'))
await shoot('8-geen-beeld')
live = true
await until('and is live again', 6000, () => page.evaluate(() => !document.querySelector('figure').dataset.note))
// A phone that is less wide, as in a browser with its bars
await page.evaluate(() => document.exitFullscreen().catch(() => {}))
await page.setViewportSize({ width: 740, height: 270 })
await wait(400)
await shoot('9-laag')
const [stop, menu, talk] = [await box('stop'), await box('menu'), await box('talk')]
assert.ok(stop.y + stop.height <= menu.y && menu.y + menu.height <= talk.y, `buttons apart: ${JSON.stringify([stop, menu, talk])}`)
await page.setViewportSize(upright)
await wait(300)
assert.ok(!(await page.evaluate(() => document.documentElement.classList.contains('game'))) && (await seen('reply')) && (await seen('text')))
await shoot('10-weer-rechtop')
// A page that was open all the time gets what is new, but not while he types
remote.update({ review: null, busy: false })
await wait(300)
const back = () => page.evaluate(() => { window.old = true; document.dispatchEvent(new Event('visibilitychange')) })
await back()
await wait(800)
assert.ok(await page.evaluate(() => window.old), 'nothing new: it stays as it is')
newer = true
await page.fill('#text', 'half een zin')
await back()
await wait(800)
assert.ok(await page.evaluate(() => window.old), 'he is typing')
await page.fill('#text', '')
await back()
await until('the page renews itself', 5000, () => page.evaluate(() => !window.old && !document.getElementById('remote').hidden).catch(() => false))
assert.deepEqual(wrong, [])
console.log('ok', calls.map(([name]) => name).join(' '))
await browser.close()
between.closeAllConnections()
between.close()
remote.close()
