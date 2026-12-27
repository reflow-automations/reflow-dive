import assert from 'node:assert/strict'
import { test } from 'node:test'
import { phoneWord } from '../src/dutch.mjs'
import { helpPage, STEPS } from '../src/phonehelp.mjs'
import { qrGrid, qrSvg } from '../src/qr.mjs'
import { whatIsMissing } from '../src/tailscale.mjs'

const status = (more = {}) => ({ ok: true, out: JSON.stringify({ BackendState: 'Running', Self: { UserID: 7 }, Peer: {}, ...more }) })
const peer = (OS, Online = true, UserID = 7) => ({ OS, Online, UserID })

test('it finds out which step is missing', () => {
  assert.equal(whatIsMissing({ ok: false, missing: true, out: '' }).step, 'install')
  assert.deepEqual(whatIsMissing({ ok: false, out: 'failed to connect to local tailscaled' }), { step: 'start', off: false, link: null })
  assert.equal(whatIsMissing(status({ BackendState: 'Stopped' })).off, true)
  assert.equal(whatIsMissing(status({ BackendState: 'NeedsLogin', AuthURL: 'https://login.tailscale.com/a/12ab' })).link, 'https://login.tailscale.com/a/12ab')
  assert.equal(whatIsMissing(status({ BackendState: 'NeedsLogin', AuthURL: 'https://evil.example/login.tailscale.com/' })).link, null)
  assert.equal(whatIsMissing(status()).step, 'phone')
  // A second computer, or the phone of somebody else, is not his phone.
  assert.equal(whatIsMissing(status({ Peer: { a: peer('windows'), b: peer('iOS', true, 8) } })).step, 'phone')
  assert.deepEqual(whatIsMissing(status({ Peer: { a: peer('android') } })), { step: 'ready', away: false })
  assert.deepEqual(whatIsMissing(status({ Peer: { a: peer('iOS', false) } })), { step: 'ready', away: true })
  assert.equal(whatIsMissing(status({ Peer: null })).step, 'phone')
})

test('every step has its own page, with one button at most, and only to Tailscale', () => {
  const now = { link: 'https://login.tailscale.com/f/serve?node=x', address: 'https://pc.tail1.ts.net:8443', code: '12345678', message: '<b>stuk</b>' }
  for (const step of Object.keys(STEPS)) {
    const page = helpPage(step, now)
    assert.ok(page.includes(STEPS[step].title), step)
    assert.ok((page.match(/class="main"/g) ?? []).length <= 1, step)
    assert.ok(STEPS[step].say(now).length > 10)
    assert.doesNotMatch(page, /undefined|<b>stuk/)
  }
  assert.match(helpPage('open', now), /12345678/)
  assert.doesNotMatch(STEPS.open.say(now), /12345678/, 'the code is not for the log')
  assert.match(helpPage('open', { ...now, away: true }), /zie je telefoon nu niet/)
  for (const link of ['https://evil.example/', 'javascript:alert(1)', 'https://tailscale.com.evil.example/x']) assert.doesNotMatch(helpPage('allow', { link }), /class="main"/, link)
})

test('a QR code has its corners, its size and an empty edge', () => {
  const grid = qrGrid('https://tailscale.com/download')
  assert.equal(grid.length, 29)
  for (const [x, y] of [[0, 0], [22, 0], [0, 22]]) assert.deepEqual(grid.slice(y, y + 7).map((row) => row.slice(x, x + 7).map(Number).join('')), ['1111111', '1000001', '1011101', '1011101', '1011101', '1000001', '1111111'])
  assert.match(qrSvg('x'), /viewBox="0 0 29 29"/)
  assert.equal(qrGrid('x'.repeat(106)).length, 41)
  assert.throws(() => qrGrid('x'.repeat(107)), /too long/)
})

test('the QR code of a known text is the one that other programs read', () => {
  // Read back with OpenCV on 2026-12-27.
  const sum = qrGrid('https://pc.tail12345.ts.net:8443').flat().reduce((all, dark, i) => (all * 31 + (dark ? i + 1 : 0)) >>> 0, 7)
  assert.equal(sum, 517239311)
})

test('asking for the phone in words', () => {
  for (const [text, word] of [['Telefoon aan.', 'aan'], ['Zet de telefoon aan', 'aan'], ['Koppel mijn telefoon.', 'koppel'], ['Ik wil mijn telefoon koppelen', 'koppel'], ['Hoe werkt het op mijn telefoon?', 'koppel'], ['Help me met mijn telefoon', 'koppel'], ['telefoonhulp', 'koppel'], ['Zet de telefoon maar uit', 'uit'], ['Bel Jan met de telefoon', null], ['Zet telefoon aan in de lijst', null], ['Typ telefoon aan', null], ['De telefoon staat aan', null]]) assert.equal(phoneWord(text), word, text)
})
