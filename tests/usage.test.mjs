// Run with: node --test tests/
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { aboutUsage, MODELS, Usage } from '../src/usage.mjs'

const folder = mkdtempSync(join(tmpdir(), 'dive-usage-'))
process.on('exit', () => rmSync(folder, { recursive: true, force: true }))
let at = new Date(2026, 11, 27, 12).getTime()
const make = (name) => new Usage({ file: join(folder, name), choice: join(folder, `${name}.model`), usual: MODELS.sonnet, now: () => at })

test('the running total is not counted twice, and starts again after a cleared memory', () => {
  const usage = make('a')
  for (const usd of [0.01, 0.03, 0, 0.02]) usage.add(usd, { model: MODELS.sonnet })
  const { usd, count } = usage.since(0)
  assert.equal(usd.toFixed(3), '0.050')
  assert.equal(count, 3)
})
test('a day, a week, each model, and talk that was no command', () => {
  const usage = make('b')
  const now = at
  at = now - 3 * 864e5
  usage.add(1, { model: MODELS.opus })
  at = now - 20 * 864e5
  usage.add(3, { model: MODELS.sonnet })
  at = now
  usage.limits({ unifiedWindows: { five_hour: { utilization: 0.07 }, seven_day: { utilization: 0.63 } } })
  usage.add(3.5, { model: MODELS.sonnet, used: false })
  const said = usage.report()
  assert.match(said, /Vandaag: \$0,50, 1 keer/)
  assert.match(said, /7 dagen: \$1,50, 2 keer/)
  assert.match(said, /30 dagen: \$3,50, 3 keer/)
  assert.match(said, /Opus 100,0 cent, Sonnet 50,0 cent|Sonnet 50,0 cent, Opus 100,0 cent/)
  assert.match(said, /\$0,50 voor 1 keer praten/)
  assert.match(said, /weeklimiet staat op 63%/)
  assert.ok(!/[a-z]{3,} [a-z]{3,}/.test(readFileSync(join(folder, 'b'), 'utf8')), 'no words in the file')
})
test('another model stays chosen, and nonsense in the file does nothing', () => {
  const usage = make('c')
  assert.equal(usage.model, MODELS.sonnet)
  assert.match(usage.answer({ model: 'opus' }), /Opus/)
  assert.equal(make('c').model, MODELS.opus)
  usage.choose('iets-anders')
  assert.equal(usage.model, MODELS.sonnet)
})
test('what is about Dive itself, and what is an ordinary command', () => {
  for (const [said, wanted] of [['Gebruik Opus', { model: 'opus' }], ['Schakel over naar Haiku.', { model: 'haiku' }], ['Zet het model op Sonnet', { model: 'sonnet' }], ['Welk model gebruik je nu?', { which: true }], ['Hoeveel usage heb je vandaag gebruikt?', { cost: true }], ['Wat heb je deze week gekost?', { cost: true }], ['Laat het verbruik zien', { cost: true }], ['Hoeveel heb je verbruikt?', { cost: true }]]) assert.deepEqual(aboutUsage(said), wanted, said)
  for (const said of ['Wat kost dit hotel?', 'Hoeveel kost de Fjord lamp?', 'Open Opus in Chrome', 'Zoek op Google naar Claude Opus', 'Ga naar het tabblad van Sonnet', 'Typ gebruik opus', 'Hoeveel kost dit?', 'Wat heeft dat gekost?', 'Hoeveel stroom verbruikt deze wasmachine volgens de pagina', 'Open mijn usage pagina van Claude']) assert.equal(aboutUsage(said), null, said)
})

test('usage, asked politely', () => {
  for (const said of ['Kan je eens controleren hoeveel usage we al gebruikt hebben?', 'Kan jij zien en mij vertellen hoeveel usage je hebt gebruikt?', 'Hoeveel tokens heb je vandaag gebruikt?']) assert.deepEqual(aboutUsage(said), { cost: true }, said)
  for (const said of ['Hoeveel verbruik hadden we vorig jaar volgens de energierekening?', 'Hoeveel verbruik heeft deze wasmachine?', 'Zoek op hoeveel usage we al gebruikt hebben op die pagina van Vercel en zet het in de sheet']) assert.equal(aboutUsage(said), null, said)
})
