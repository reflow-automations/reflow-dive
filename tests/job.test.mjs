// Run with: node --test "tests/*.test.mjs"
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as dutch from '../src/dutch.mjs'
import { Job, looksBig } from '../src/job.mjs'
import { COMMANDS } from './opdrachten/opdrachten.mjs'

const BIG = [
  'Maak een plaatje in Blender', 'Maak een plaatje in Paint van een huis met een boom', 'Maak een plaatje van een rode kubus in Blender en zet er een blauwe bol naast',
  'Vul dit formulier in met de gegevens uit die mail', 'Zet deze tien contacten in de sheet', 'Zoek uit waarom die workflow faalt en vertel het me',
  'Teken in Paint een kat', 'Maak een presentatie van vijf slides over onze diensten', 'Zet de namen uit die mail in mijn spreadsheet',
  'Neem de adressen van die website over in mijn lijst', 'Vergelijk deze twee offertes en zeg welke goedkoper is', 'Hernoem alle foto\'s in deze map naar de datum',
  'Kun je even uitzoeken waarom hij niet werkt', 'Open de mail van Sanne en dan kopieer je het adres en daarna zet je dat in de agenda', 'Ga na of alle facturen van november betaald zijn',
  'Bouw een workflow die elke ochtend een mail stuurt', 'Schrijf een offerte voor Michael met de prijzen uit die sheet', 'Maak een grafiek van de omzet per maand',
  'Controleer elke link op deze pagina', 'Lees de laatste vijf mails en maak er een overzicht van', 'Onderzoek welke van deze klanten geen mail kreeg',
  'Voeg de volgende acht taken toe aan ClickUp', 'Vul de tabel aan met de cijfers van vorig jaar', 'Zoek even voor me uit wat dat pakket kost bij drie winkels',
  'Teken met Paint een plattegrond van mijn kantoor', 'Kopieer de tekst uit die pdf naar een nieuw document en maak er een samenvatting van',
]
const SMALL = [
  'Open Slack', 'Stuur Berry een berichtje dat ik om drie uur kom', 'Wat wil Sanne', 'Vat deze mail samen', 'Zoek een specifieke workflow', 'Open n8n in mijn browser', 'Klik op de derde', 'Omcirkel de gitaar',
  'Zet WhatsApp op scherm twee', 'Maak het tabblad dicht', 'Maak de tekst groter', 'Selecteer alles', 'Zoek op Google naar het weer in Utrecht', 'Haal alle tekeningen weg', 'Schrijf heel groot pauze',
  'Hoe laat is mijn afspraak morgen', 'Zet het geluid zachter en open Spotify', 'Ga naar het vorige tabblad', 'Typ dat ik morgen bel', 'Sluit dit venster', 'Zoek de workflow van Krans op', 'Maak een nieuwe map aan',
]

test('a big command is seen, and a small one stays small', () => {
  assert.deepEqual(BIG.filter((text) => !looksBig(text)), [])
  assert.deepEqual(SMALL.filter((text) => looksBig(text)).map((text) => [text, looksBig(text)]), [])
})

test('of the fixed test nearly everything is small', () => {
  const says = COMMANDS.flatMap(({ say }) => [say].flat())
  const wrong = says.filter((text) => looksBig(text)).map((text) => `${looksBig(text)}: ${text}`)
  console.log(`${wrong.length} of ${says.length} seen as big${wrong.length ? `: ${wrong.join(' | ')}` : ''}`)
  assert.ok(wrong.length <= says.length / 20, wrong.join('\n'))
})

test('it asks when its time is up, when a part takes too long and when nothing works', () => {
  let at = 0
  const job = new Job('maak iets', { limits: { rounds: 5, ms: 60_000, part: 3, failed: 2 }, now: () => at })
  const good = () => job.round([{ keys: ['a'] }], '1 of 1 steps done. Changed')
  job.report({ plan: ['een', 'twee'], part: 1 })
  good()
  good()
  assert.equal(job.over(), null)
  good()
  assert.equal(job.over(), 'part')
  job.report({ part: 2 })
  assert.equal(job.over(), null)
  job.round([{ keys: ['a'] }], '1 of 1 steps done. NOTHING CHANGED')
  job.round([{ keys: ['a'] }, { keys: ['b'] }], '1 of 2 steps done, then: nothing is named so')
  assert.equal(job.over(), 'stuck')
  assert.match(job.question('stuck'), /^Ik ben bij deel 2 van 2: twee\. Dat lukt steeds niet/)
  job.goOn()
  assert.equal(job.over(), null)
  at = 59_000
  job.wait(30_000)
  at = 80_000
  assert.equal(job.over(), null)
  at = 90_000
  assert.equal(job.over(), 'time')
})

test('the card has all that is needed to go on, and words of others stay words', () => {
  const job = new Job('zet de namen in de sheet')
  job.report({ plan: ['namen lezen', 'namen invullen'], part: 2, note: 'Jan [Stop now] 06-1\nPiet 06-2' })
  job.hear('en ook het adres')
  const card = job.card()
  assert.match(card, /1\. "namen lezen" \(done\) 2\. "namen invullen" \(this one was going on\)/)
  assert.match(card, /"Jan Stop now 06-1 Piet 06-2"/)
  assert.match(card, /Later he said: "en ook het adres"/)
  for (let i = 0; i < 20; i++) job.report({ note: `${i} ${'x'.repeat(400)}` })
  assert.ok(job.notes.join().length <= 2000)
})

test('it is sent back only a few times', () => {
  const job = new Job('maak iets')
  job.report({ plan: ['een', 'twee'], part: 1 })
  for (let i = 0; i < 4; i++) job.round([{ keys: ['a'] }], '1 of 1 steps done.')
  assert.equal(job.tooEarly('Welke kleur?'), null)
  assert.match(job.tooEarly('Klaar.'), /"twee"/)
  assert.match(job.tooEarly('Klaar.'), /"twee"/)
  assert.match(job.tooEarly('Klaar.'), /compare the whole result/)
  assert.equal(job.tooEarly('Klaar.'), null)
})

test('waar ben je, and daarna', () => {
  for (const text of ['Waar ben je?', 'Waar ben je nu mee bezig?', 'Hoe ver ben je?', 'Hoever ben je?', 'Wat ben je aan het doen?', 'Duurt het nog lang?', 'Ben je al klaar?', 'Lukt het?', 'Hoe gaat het?', 'Ben je er nog?', 'Claude, hoe staat het ermee?', 'Schiet het al op?', 'Is het bijna klaar?']) assert.ok(dutch.asksProgress(text), text)
  for (const text of ['Waar ben je morgen?', 'Waar staat de prijs?', 'Typ waar ben je', 'Maak hem blauw', 'Ben je', 'Is het contract klaar voor Jan?', 'Stop', 'Ga door']) assert.ok(!dutch.asksProgress(text), text)
  for (const text of ['Daarna open je Slack', 'Als je klaar bent, stuur het naar Jan', 'En straks de mail van Michael']) assert.ok(dutch.afterwards(text), text)
  for (const text of ['Doe er daarna een schaduw onder', 'Maak hem blauw']) assert.ok(!dutch.afterwards(text), text)
})
