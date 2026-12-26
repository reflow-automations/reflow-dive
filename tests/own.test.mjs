// Run with: node --test tests/
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { decode, HEAD, lesson, OwnNames, parseNames } from '../src/own.mjs'

test('the lines of namen.txt', () => {
  const { lines, names, hidden, bad } = parseNames('\uFEFF# uitleg\n\nn8n = https://n8n.example.com/home\r\nexcel = LibreOffice Calc\nclaude code = Claude > Code\nBarry = Berry Visser\nSanne Mulder\nnooit tonen = Signal, 1Password\nmail = javascript:alert(1)\nbank = https://jan:geheim@bank.example\nwachtwoord = hallo\n= leeg\n')
  assert.deepEqual(lines, [{ said: 'n8n', url: 'https://n8n.example.com/home' }, { said: 'excel', app: 'LibreOffice Calc' }, { said: 'claude code', app: 'Claude', option: 'Code' }, { said: 'Barry', app: 'Berry Visser' }])
  assert.deepEqual(names, ['Sanne Mulder'])
  assert.deepEqual(hidden, ['Signal', '1Password'])
  assert.deepEqual(bad.map(({ number }) => number), [9, 10, 11, 12])
})

test('the names that stay hidden, however he writes it', () => {
  for (const line of ['nooit tonen = Signal, 1Password', 'Nooit  tonen: Signal; 1Password', 'nooit tonen =Signal,1Password     de titel gaat nooit mee']) assert.deepEqual(parseNames(line).hidden, ['Signal', '1Password'], line)
  // The examples in the file itself, with the first # taken away.
  const open = parseNames(HEAD.replace(/^#(?=\S)/gm, ''))
  assert.deepEqual(open.hidden, ['Signal', '1Password'])
  assert.deepEqual([open.lines.length, open.names, open.bad], [4, ['Berry Visser'], []])
  assert.deepEqual(parseNames(HEAD), { lines: [], names: [], hidden: [], bad: [] })
})

test('an address without https, and a file in another encoding', () => {
  assert.deepEqual(parseNames('n8n = n8n.jouw-adres.nl').lines, [{ said: 'n8n', url: 'https://n8n.jouw-adres.nl/' }])
  assert.deepEqual(parseNames('calc = LibreOffice Calc').lines, [{ said: 'calc', app: 'LibreOffice Calc' }])
  const text = 'Rene = Ren\u00e9 Jansen'
  for (const bytes of [Buffer.from(text, 'utf8'), Buffer.from(`\ufeff${text}`, 'utf8'), Buffer.from(`\ufeff${text}`, 'utf16le'), Buffer.from(text, 'latin1')]) assert.deepEqual(parseNames(decode(bytes)).lines, [{ said: 'Rene', app: 'Ren\u00e9 Jansen' }])
})

test('learning a name by voice', () => {
  const known = ['Berry Visser', 'Google Chrome']
  const same = { said: 'Barry', means: 'Berry Visser' }
  for (const said of ['Onthoud dat Barry Berry Visser is.', 'Onthoud: Barry is Berry Visser', 'Oke onthoud dat Barry Berry Visser heet', 'Als ik Barry zeg, bedoel ik Berry Visser', 'Met Barry bedoel ik Berry Visser']) assert.deepEqual(lesson(said, known), same, said)
  assert.deepEqual(lesson('Onthoud dat kron tab Google Chrome is', known), { said: 'kron tab', means: 'Google Chrome' })
  assert.deepEqual(lesson('Onthoud de naam Sjoerd de Wit'), { name: 'Sjoerd de Wit' })
  assert.deepEqual(lesson('Vergeet dat'), { forget: true })
  assert.deepEqual(lesson('Vergeet Barry'), { forget: 'Barry' })
})

test('an ordinary sentence teaches nothing, and an address or a password is refused', () => {
  for (const said of ['Onthoud dat Chrome traag is', 'Onthoud dat Jan jarig is', 'Met haar bedoel ik Sanne Mulder', 'Onthoud dat Sanne ziek is', 'Onthoud dat ik morgen bel', 'Onthoud dat de afspraak morgen is', 'Open Slack', 'Typ onthoud dat Barry Berry Visser is', 'Onthoud dit', 'Wat bedoel ik']) assert.equal(lesson(said), null, said)
  for (const said of ['Onthoud dat n8n www.kwaad.nl is', 'Onthoud dat bank kwaad.com is', 'Onthoud dat mijn wachtwoord hallo is', 'Onthoud dat bank kwaad punt nl is']) assert.ok(lesson(said).refused, said)
})

test('the file is written, read again and taken back', () => {
  const folder = mkdtempSync(join(tmpdir(), 'dive-'))
  const file = join(folder, 'namen.txt')
  const told = []
  const own = new OwnNames(file, (line) => told.push(line))
  assert.deepEqual(own.all(), [])
  assert.deepEqual(own.learn({ said: 'Barry', means: 'Berry Visser' }), { line: 'Barry = Berry Visser', was: '' })
  assert.deepEqual(own.read().lines, [{ said: 'Barry', app: 'Berry Visser' }])
  assert.ok(readFileSync(file, 'utf8').startsWith('# Jouw eigen namen'))
  assert.equal(own.learn({ said: 'barry', means: 'Barry Stevens' }).was, 'Barry = Berry Visser')
  assert.deepEqual(own.read().lines, [{ said: 'barry', app: 'Barry Stevens' }])
  assert.equal(own.forget(true), 'barry = Barry Stevens')
  assert.deepEqual(own.read().lines, [{ said: 'Barry', app: 'Berry Visser' }])
  assert.equal(own.forget('Sanne'), null)
  assert.ok(own.has('barry') && !own.has('de sleutels niet'))
  assert.equal(own.forget('BARRY'), 'Barry = Berry Visser')
  assert.deepEqual(own.all(), [])
  own.forget(true)
  assert.ok(own.has('Barry'))
  own.forget('Barry')
  writeFileSync(file, 'n8n = https://n8n.example.com\nx = file:///c:/x\n')
  own.changed = -1
  assert.ok(own.allows('https://n8n.example.com/') && !own.allows('https://n8n.example.com/?q=1') && !own.allows('https://kwaad.nl/'))
  assert.equal(told.length, 1)
  rmSync(folder, { recursive: true })
})
