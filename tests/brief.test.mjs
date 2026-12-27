// Run with: node --test tests/
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as brief from '../src/brief.mjs'
import { chooseItems, describe, hintsFor, PROMPT, STEP, tipsFor, today } from '../src/brief.mjs'

const info = { width: 1440, height: 810, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, active_window: { app: 'x', title: 'Inbox' }, monitors: [] }

test('the date and the time are told as people say them', () => {
  assert.equal(today(new Date(2026, 11, 27, 9, 5)), 'zondag 27 december 2026, 09:05')
  assert.match(describe({ info, names: { app: 'Chrome', items: [] } }, { now: new Date(2026, 11, 26, 20, 10) }), /^Now: zaterdag 26 december 2026, 20:10/)
})

test('with too many names the message field, the cursor and what he named stay in', () => {
  const items = Array.from({ length: 300 }, (_, i) => ({ kind: i === 290 ? 'field' : 'button', name: i === 290 ? 'Message' : i === 295 ? 'Facturen' : `Knop ${i}`, x: i, y: i, ...(i === 280 ? { cursor: true } : {}) }))
  const chosen = chooseItems(items, 'klik op facturen')
  assert.equal(chosen.length, 160)
  for (const i of [0, 280, 290, 295]) assert.ok(chosen.includes(items[i]), String(i))
  // A word that is in every name must not push out the field.
  assert.ok(chooseItems(items, 'klik op een knop').includes(items[290]))
  assert.deepEqual(chosen, [...chosen].sort((a, b) => a.x - b.x))
})

test('the open windows, without the titles the user wants to keep to himself', () => {
  const windows = [{ app: 'Google Chrome', title: 'Inbox' }, { app: 'Claude', title: 'x'.repeat(90), minimized: true }, { app: 'Signal', title: 'geheim', hidden: true }]
  const text = describe({ info, names: { app: 'Google Chrome', items: [{ kind: 'field', name: 'Zoeken', x: 192, y: 108, cursor: true }] } }, { windows, sites: ['n8n'] })
  assert.match(text, /1\. Google Chrome "Inbox"\n2\. Claude "x{59}…" \(minimised\)\n3\. Signal\n/)
  assert.ok(!text.includes('geheim'))
  assert.ok(!describe({ info, names: null }, { secret: true }).includes('Inbox'))
  assert.match(text, /own sites, for open_app: n8n/)
  assert.match(text, /field "Zoeken" 144,81 \(cursor here\)/)
})

test('a list that did not come is not the same as an app without names', () => {
  assert.match(describe({ info, names: null }), /did not arrive/)
  assert.match(describe({ info, names: { app: 'Game', items: [] } }), /names none of its controls/)
})

test('hints about names that were heard wrong', () => {
  const items = [{ kind: 'row', name: 'Berry Visser 12:04 hoi' }, { kind: 'button', name: 'Send' }]
  assert.deepEqual(hintsFor('stuur Barry dat ik later ben', { items, apps: ['Slack'] }), ['"Barry" sounds like the row "Berry Visser".'])
  assert.deepEqual(hintsFor('open de chat met Barry', { items, own: [{ said: 'Barry', app: 'Berry Visser' }] }), ['"Barry" is Berry Visser: the user said so himself.'])
  assert.deepEqual(hintsFor('open de chat met Berry', { items }), [])
  assert.deepEqual(hintsFor('zoek mijn mail van gisteren', { items, apps: ['Gmail'] }), [])
  // A name with signs that mean something in a pattern.
  assert.deepEqual(hintsFor('open c++', { own: [{ said: 'c++', app: 'Visual Studio Code' }] }), ['"c++" is Visual Studio Code: the user said so himself.'])
})

test('a tip only for the program it is about', () => {
  assert.equal(tipsFor('klik op opslaan', 'Google Chrome Inbox').length, 0)
  assert.match(tipsFor('zet Tom morgen in mijn agenda', 'Slack')[0] ?? '', /Slack|Calendar/)
  assert.ok(tipsFor('zoek op youtube naar honden', 'Notepad').some((tip) => /youtube/.test(tip)))
})

test('the steps, and scrolling in words', () => {
  for (const step of [{ window: 2 }, { read: {} }, { read: { name: 'x' } }, { sound: { what: 'louder', times: 3 } }, { minimize: true }, { scroll: { x: 5, y: 5, direction: 'down' } }]) assert.ok(STEP.safeParse(step).success, JSON.stringify(step))
  for (const step of [{ scroll: { x: 5, y: 5, amount: -5 } }, { sound: { what: 'hard' } }, { window: 0 }, { read: { name: '' } }, { remember: 'x' }]) assert.ok(!STEP.safeParse(step).success, JSON.stringify(step))
  assert.match(PROMPT, /NOTHING\s+CHANGED/)
})

test('a drawing is asked for, and not a painter or a signature', () => {
  for (const text of ['Teken een huisje', 'Kun je een kasteel tekenen', 'Maak een tekening van een hond', 'Schets een plattegrond']) assert.ok(brief.DRAWS.test(text), text)
  for (const text of ['Maak een overzicht van alle offertes die klanten nog moeten tekenen', 'Zoek uit welke schilder de beste reviews heeft', 'Typ een tekst van honderd tekens', 'Open de tekenfilm', 'Vul het formulier in en teken het onderaan', 'Verwijder de tekening']) assert.ok(!brief.DRAWS.test(text), text)
})
