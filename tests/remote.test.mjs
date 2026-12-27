import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { goodPin, Phones, startRemote, UNLOCKED_FOR } from '../src/remote.mjs'

const HOST = 'pc.example.ts.net:8443'
const OWNER = 'me@example.com'
const PIN = '482913'
const opened = []
after(() => opened.forEach((remote) => remote.close()))

async function setup(more = {}) {
  let time = 1_000_000
  const file = join(mkdtempSync(join(tmpdir(), 'dive-test-')), 'phones.json')
  const phones = new Phones(file, () => time)
  const calls = []
  const note = (name) => async (...args) => void calls.push([name, ...args])
  const view = async (number) => (calls.push(['view', number]), number !== 3)
  const live = async (seen) => (seen === 'locked' ? null : { same: seen === '1-abc', tag: '1-abc', screens: 2, screen: 1, type: 'image/jpeg', data: Buffer.from('now') })
  const hooks = { live, view, talk: note('talk'), text: note('text'), answer: note('answer'), stop: note('stop'), lock: note('lock'), bypass: note('bypass'), gone: note('gone'), pressed: note('pressed'), here: () => {}, released: note('released'), wipe: note('wipe'), screen: async (fresh) => ({ type: 'image/png', data: Buffer.from(fresh ? 'new' : 'kept'), at: Date.now() - 65_000 }) }
  const remote = await startRemote({ port: 0, host: HOST, owner: OWNER, self: ['100.64.0.1', 'fd7a:115c:a1e0::1'], phones, hooks, ...more })
  opened.push(remote)
  /** A request as Tailscale passes it on. Set a header to null to leave it out. */
  const ask = (method, path, { body, cookie, ...headers } = {}) =>
    new Promise((resolve, reject) => {
      const all = { host: HOST, 'tailscale-user-login': OWNER, 'x-forwarded-for': '100.64.0.9', ...(method === 'POST' ? { origin: `https://${HOST}`, 'x-dive': '1', 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers }
      for (const name of Object.keys(all)) if (all[name] === null) delete all[name]
      const out = request({ port: remote.port, host: '127.0.0.1', method, path, headers: all, setHost: false }, (response) => {
        let text = ''
        response.on('data', (part) => {
          text += part
          if (path === '/events') { resolve({ status: response.statusCode, text, end: () => out.destroy() }) }
        })
        response.on('end', () => resolve({ status: response.statusCode, text, headers: response.headers }))
      })
      out.on('error', reject)
      out.end(body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body))
    })
  const pair = async () => (await ask('POST', '/pair', { body: { code: phones.newCode(), pin: PIN } })).headers['set-cookie'][0].split(';')[0]
  return { ask, calls, file, pair, phones, remote, later: (ms) => (time += ms) }
}

test('the parts of the page for a computer that is off are there, and nothing private is kept', async () => {
  const { ask } = await setup()
  const { text } = await ask('GET', '/sw.js')
  const files = JSON.parse(text.match(/const FILES = (\[.*\])/)[1].replaceAll("'", '"'))
  for (const path of [...files, '/icon-192.png', '/icon-512.png']) assert.equal((await ask('GET', path)).status, 200, path)
  assert.deepEqual(files.filter((path) => !/^\/(?:offline|style|icon)\./.test(path)), [])
})

test('gap 1: a browser on this computer itself gets nothing, also not a code to pair', async () => {
  const { ask, phones, calls } = await setup()
  for (const from of ['100.64.0.1', 'FD7A:115C:A1E0::1', '::ffff:100.64.0.1', '127.0.0.1', '100.64.0.9, 100.64.0.1', '', null]) {
    assert.equal((await ask('GET', '/', { 'x-forwarded-for': from })).status, 403, String(from))
    assert.equal((await ask('POST', '/pair', { 'x-forwarded-for': from, body: { code: phones.newCode(), pin: PIN } })).status, 403, String(from))
  }
  assert.deepEqual([phones.list.length, calls.length], [0, 0])
})

test('only the owner, through the right name, gets anything at all', async () => {
  const { ask } = await setup()
  assert.equal((await ask('GET', '/')).status, 200)
  assert.equal((await ask('GET', '/', { host: 'evil.example' })).status, 403)
  assert.equal((await ask('GET', '/', { host: '127.0.0.1' })).status, 403)
  assert.equal((await ask('GET', '/', { 'tailscale-user-login': 'someone@else.com' })).status, 403)
  assert.equal((await ask('GET', '/', { 'tailscale-user-login': null })).status, 403)
})

test('without a paired and unlocked phone nothing works', async () => {
  const { ask, calls, pair, later } = await setup()
  for (const [method, path] of [['GET', '/screen'], ['GET', '/live'], ['POST', '/view'], ['GET', '/events'], ['POST', '/talk'], ['POST', '/text'], ['POST', '/answer'], ['POST', '/stop'], ['POST', '/lock'], ['POST', '/bypass']])
    assert.equal((await ask(method, path, { body: method === 'POST' ? { text: 'open slack' } : undefined })).status, 401, path)
  const cookie = await pair()
  assert.equal((await ask('GET', '/screen', { cookie })).status, 200)
  later(UNLOCKED_FOR + 1)
  for (const path of ['/text', '/stop', '/lock']) assert.equal((await ask('POST', path, { cookie, body: { text: 'x' } })).status, 401)
  assert.equal((await ask('GET', '/screen', { cookie })).status, 401)
  assert.equal((await ask('POST', '/unlock', { cookie, body: { pin: PIN } })).status, 200)
  assert.equal((await ask('POST', '/text', { cookie, body: { text: 'open slack' } })).status, 202)
  assert.deepEqual(calls, [['text', 'open slack']])
})

test('a pairing code works once, for a quarter of an hour and five tries', async () => {
  const { ask, phones, later } = await setup()
  const code = phones.newCode()
  assert.equal((await ask('POST', '/pair', { body: { code, pin: '123456' } })).status, 400)
  assert.equal((await ask('POST', '/pair', { body: { code, pin: PIN } })).status, 200)
  assert.equal((await ask('POST', '/pair', { body: { code, pin: PIN } })).status, 403)
  const second = phones.newCode()
  for (let i = 0; i < 5; i++) assert.equal((await ask('POST', '/pair', { body: { code: 'nope', pin: PIN } })).status, 403)
  assert.equal((await ask('POST', '/pair', { body: { code: second, pin: PIN } })).status, 403)
  const third = phones.newCode()
  later(16 * 60_000)
  assert.equal((await ask('POST', '/pair', { body: { code: third, pin: PIN } })).status, 403)
  assert.equal((await ask('POST', '/pair', { body: { pin: PIN } })).status, 403)
})

test('guessing the PIN is slowed down and then ends the pairing', async () => {
  const { ask, pair, phones, later } = await setup()
  const cookie = await pair()
  later(UNLOCKED_FOR + 1)
  const guess = async (pin) => JSON.parse((await ask('POST', '/unlock', { cookie, body: { pin } })).text).why
  for (let i = 0; i < 5; i++) assert.equal(await guess('000001'), 'wrong')
  assert.equal(await guess(PIN), 'wait')
  later(UNLOCKED_FOR + 1)
  for (let i = 0; i < 4; i++) assert.equal(await guess('000002'), 'wrong')
  assert.equal(await guess('000003'), 'gone')
  assert.equal(phones.list.length, 0)
  assert.equal(await guess(PIN), 'pair')
})

test('another website cannot send commands with the cookie of the user', async () => {
  const { ask, calls, pair } = await setup()
  const cookie = await pair()
  for (const extra of [{ origin: 'https://evil.example' }, { origin: null }, { 'x-dive': null }, { origin: 'null' }, { origin: `http://${HOST}` }])
    for (const path of ['/text', '/stop', '/lock', '/pair', '/unlock']) assert.equal((await ask('POST', path, { cookie, body: { text: 'x' }, ...extra })).status, 403)
  assert.equal((await ask('GET', '/screen', { cookie, 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal((await ask('GET', '/text', { cookie })).status, 404)
  assert.equal(calls.length, 0)
})

test('the page is guarded, and only its own files can be read', async () => {
  const { ask } = await setup()
  const { headers } = await ask('GET', '/')
  assert.match(headers['content-security-policy'], /default-src 'none'/)
  assert.match(headers['content-security-policy'], /frame-ancestors 'none'/)
  for (const path of ['/../remote.mjs', '/..%2fremote.mjs', '/phones.json', '/constructor', '/__proto__']) assert.notEqual((await ask('GET', path)).status, 200, path)
})

test('keys and PINs are not kept in readable form', async () => {
  const { file, pair } = await setup()
  const cookie = await pair()
  const saved = readFileSync(file, 'utf8')
  assert.ok(!saved.includes(PIN) && !saved.includes(cookie.split('=')[1]))
})

test('a yes counts only for the question that is open, and only once', async () => {
  const { ask, calls, pair, remote } = await setup()
  const cookie = await pair()
  assert.equal((await ask('POST', '/answer', { cookie, body: { id: 7, yes: true } })).status, 409)
  remote.update({ review: { id: 7, what: 'Klik: Verzenden', seconds: 60 } })
  assert.equal((await ask('POST', '/answer', { cookie, body: { id: 6, yes: true } })).status, 409)
  assert.equal((await ask('POST', '/answer', { cookie, body: { id: 7, yes: 'true' } })).status, 409)
  assert.equal((await ask('POST', '/answer', { cookie, body: { id: 7, yes: true } })).status, 200)
  assert.equal((await ask('POST', '/answer', { cookie, body: { id: 7, yes: true } })).status, 409)
  assert.deepEqual(calls, [['answer', 7, true]])
})

test('sound has to be sound, and not endless', async () => {
  const { ask, calls, pair } = await setup()
  const cookie = await pair()
  assert.equal((await ask('POST', '/talk', { cookie, body: Buffer.alloc(9000), 'content-type': 'audio/webm' })).status, 202)
  assert.equal((await ask('POST', '/talk', { cookie, body: Buffer.alloc(9000), 'content-type': 'text/html' })).status, 415)
  assert.equal((await ask('POST', '/talk', { cookie, body: Buffer.alloc(10), 'content-type': 'audio/webm' })).status, 400)
  await assert.rejects(ask('POST', '/talk', { cookie, body: Buffer.alloc(4_000_000), 'content-type': 'audio/webm' }).then(({ status }) => { if (status === 413) throw new Error('refused') }))
  assert.equal(calls.length, 1)
})

test('too many commands are refused, but stop always works', async () => {
  const { ask, pair } = await setup()
  const cookie = await pair()
  let refused = 0
  for (let i = 0; i < 70; i++) if ((await ask('POST', '/text', { cookie, body: { text: 'x' } })).status === 429) refused++
  assert.equal(refused, 10)
  assert.equal((await ask('POST', '/stop', { cookie, body: {} })).status, 200)
})

test('the phone hears what happens, and losing it is noticed', async () => {
  const { ask, calls, pair, remote } = await setup({ goneAfter: 200 })
  const cookie = await pair()
  // The stream stays open here, as it does when a phone loses its connection outside.
  assert.equal((await ask('GET', '/events', { cookie })).status, 200)
  assert.ok(remote.connected())
  for (let i = 0; i < 4; i++) {
    await new Promise((resolve) => setTimeout(resolve, 100))
    assert.equal((await ask('POST', '/here', { cookie })).status, 200)
  }
  assert.deepEqual(calls, [])
  await new Promise((resolve) => setTimeout(resolve, 700))
  assert.ok(!remote.connected())
  assert.deepEqual(calls, [['gone']])
})

test('a sign of life does not keep a phone unlocked, and forgetting it closes its view', async () => {
  const { ask, pair, phones, remote, later } = await setup()
  const cookie = await pair()
  later(UNLOCKED_FOR - 1000)
  assert.equal((await ask('POST', '/here', { cookie })).status, 200)
  later(2000)
  assert.equal((await ask('POST', '/here', { cookie })).status, 401)
  await ask('POST', '/unlock', { cookie, body: { pin: PIN } })
  await ask('GET', '/events', { cookie })
  phones.forgetAll()
  remote.sweep()
  remote.update({ reply: 'secret' })
  assert.equal((await ask('GET', '/screen', { cookie })).status, 401)
})

test('a picture says how old it is', async () => {
  const { ask, pair } = await setup()
  const cookie = await pair()
  const fresh = await ask('GET', '/screen', { cookie })
  assert.equal(fresh.text, 'new')
  assert.equal(fresh.headers['x-age'], '65')
  assert.equal((await ask('GET', '/screen?last', { cookie })).text, 'kept')
})

test('easy PINs are refused', () => {
  for (const pin of ['12345', '000000', '123456', '987654', 'abcdef', '', null, 482913, '1234567890123']) assert.ok(!goodPin(pin), String(pin))
  for (const pin of ['482913', '112233', '90210455']) assert.ok(goodPin(pin), pin)
})

test('the live picture is only sent when it changed, and says which screen it is', async () => {
  const { ask, pair, later } = await setup()
  const cookie = await pair()
  const first = await ask('GET', '/live?seen=', { cookie })
  assert.deepEqual([first.status, first.text, first.headers['x-tag'], first.headers['x-screens'], first.headers['x-screen']], [200, 'now', '1-abc', '2', '1'])
  const again = await ask('GET', '/live?seen=1-abc', { cookie })
  assert.deepEqual([again.status, again.text], [204, ''])
  assert.equal((await ask('GET', '/live?seen=locked', { cookie })).status, 409)
  assert.equal((await ask('GET', '/live', { cookie, 'sec-fetch-site': 'cross-site' })).status, 403)
  // Watching is not using it: after a while the PIN is needed again.
  later(UNLOCKED_FOR + 1)
  assert.equal((await ask('GET', '/live', { cookie })).status, 401)
})

test('picking a screen takes a whole number and says when it did not work', async () => {
  const { ask, calls, pair } = await setup()
  const cookie = await pair()
  assert.equal((await ask('POST', '/view', { cookie, body: { screen: 2 } })).status, 200)
  assert.equal((await ask('POST', '/view', { cookie, body: { screen: 3 } })).status, 409)
  for (const screen of [0, -1, 1.5, '2', null, 99]) assert.equal((await ask('POST', '/view', { cookie, body: { screen } })).status, 400)
  assert.deepEqual(calls, [['view', 2], ['view', 3]])
})

test('a damaged list of phones is put aside instead of stopping everything', () => {
  for (const damaged of ['', '[{"id":', '\0\0\0', '{}']) {
    const file = join(mkdtempSync(join(tmpdir(), 'dive-test-')), 'phones.json')
    writeFileSync(file, damaged)
    const phones = new Phones(file)
    assert.deepEqual(phones.list, [])
    assert.equal(readFileSync(`${file}.kapot`, 'utf8'), damaged)
    assert.ok(phones.pair(phones.newCode(), PIN))
    assert.equal(new Phones(file).list.length, 1)
  }
})

test('a piece of speech says when it was said and whether the user talks on', async () => {
  const { ask, calls, pair } = await setup()
  const cookie = await pair()
  const talk = (more) => ask('POST', '/talk', { cookie, body: Buffer.alloc(900), 'content-type': 'audio/webm', ...more })
  const now = Date.now()
  await talk({ 'x-ago': '3000', 'x-pressed': '9000', 'x-press': '17-1', 'x-more': '1' })
  await talk({ 'x-ago': '999999', 'x-pressed': 'x' })
  const [[, , , first], [, , , second]] = calls
  assert.ok(Math.abs(now - first.said - 3000) < 500 && Math.abs(now - first.pressed - 9000) < 500)
  assert.deepEqual([first.press, first.more, second.press, second.more], ['17-1', true, '', false])
  // Very old is still old, and not just now.
  assert.ok(now - second.said > 100_000)
  assert.equal((await ask('POST', '/released', { cookie, body: { press: '17-1' } })).status, 200)
  assert.equal((await ask('POST', '/wipe', { cookie, body: {} })).status, 200)
  assert.deepEqual(calls.slice(2), [['released', '17-1'], ['wipe']])
})

test('the bypass goes on and off by the button, and only to what it says', async () => {
  const { ask, calls, pair } = await setup()
  const cookie = await pair()
  assert.equal((await ask('POST', '/bypass', { cookie, body: { on: true } })).status, 200)
  assert.equal((await ask('POST', '/bypass', { cookie, body: { on: false } })).status, 200)
  assert.equal((await ask('POST', '/bypass', { cookie, body: { on: 'true' } })).status, 400)
  assert.equal((await ask('POST', '/bypass', { cookie, body: { on: true }, origin: 'https://evil.example' })).status, 403)
  assert.equal((await ask('GET', '/bypass', { cookie })).status, 404)
  assert.deepEqual(calls, [['bypass', true], ['bypass', false]])
})
