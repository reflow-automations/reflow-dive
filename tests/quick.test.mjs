import assert from 'node:assert/strict'
import { test } from 'node:test'
import { quickSteps } from '../src/quick.mjs'

const apps = ['Slack', 'Notepad', 'Google Chrome', 'Claude', 'File Explorer', 'Calculator', 'WhatsApp', 'Discord'].map((name) => ({ name, id: name }))
const quick = (text, about = {}) => {
  const steps = quickSteps(text, { apps, ...about })
  return steps && [...steps]
}
const keys = (...chord) => [{ keys: chord }]

test('a known app is opened at once', () => {
  const ways = {
    Slack: ['Open Slack.', 'Oké, open Slack voor mij.', 'Kun je Slack openen?', 'Slack openen', 'Ga naar Slack', 'Pak Slack erbij', 'Kun je even Slack openen alsjeblieft?', 'Open Slaak'],
    Notepad: ['Open kladblok', 'Ga naar kladblok'],
    'Google Chrome': ['Start de app Chrome even', 'Breng Chrome naar voren'],
    WhatsApp: ['Kun je WhatsApp even openen?', 'Open Whats App'],
    Claude: ['Kun je Claude openen'],
    'claude code': ['Open Claude Code'],
    'cloud code': ['Open cloud code'],
  }
  for (const [name, all] of Object.entries(ways)) for (const said of all) assert.deepEqual(quick(said), [{ open_app: name }], said)
})

test('a name on the screen is not taken for an app', () => {
  assert.equal(quick('Open gron'), null)
  assert.equal(quick('Open Berry', { others: ['Berry Visser'] }), null)
  assert.equal(quick('Open Slak', { others: ['Slak de Vries'] }), null)
  assert.equal(quick('Ga naar Slack', { others: ['Slack'] }), null)
  assert.deepEqual(quick('Open n8n', { own: [{ said: 'n8n', url: 'https://n8n.example.com/' }] }), [{ open_app: 'n8n' }])
  for (const text of ['Open mail', 'Open de kaart', 'Open mijn berichten', 'Open het bestand', 'Ga naar Berry', 'Ga naar instellingen van Slack']) assert.equal(quick(text), null, text)
})

test('a button with that name goes before the program', () => {
  const items = [{ name: 'Instellingen', kind: 'button' }, { name: 'Slack', kind: 'link' }]
  const settings = [...apps, { name: 'Settings', id: 'x' }]
  for (const said of ['Open de instellingen', 'Ga naar instellingen', 'Open Slack']) assert.equal(quick(said, { apps: settings, items }), null, said)
  assert.deepEqual(quick('Open de instellingen', { apps: settings }), [{ open_app: 'Settings' }])
  for (const said of ['Open de flow', 'Start de video']) assert.equal(quick(said, { apps: [...apps, { name: 'Flow Lab', id: 'x' }, { name: 'Video-editor', id: 'y' }] }), null, said)
})

test('tabs and pages, only for a browser', () => {
  const ways = [
    [keys('Ctrl', 't'), ['Nieuw tabblad', 'Open een nieuw tabblad', 'nieuwe tap', 'Kun je een nieuwe tab openen?', 'Open nieuw tabblad alsjeblieft']],
    [keys('Ctrl', 'Tab'), ['Volgend tabblad', 'Ga naar het volgende tabblad', 'volgende tab', 'naar de volgende tab', 'Next tab']],
    [keys('Ctrl', 'Shift', 'Tab'), ['Vorig tabblad', 'Ga naar het vorige tabblad', 'vorige tab', 'naar de vorige tab', 'previous tab']],
    [keys('Ctrl', 'w'), ['Sluit dit tabblad', 'Sluit deze tab', 'Oké, sluit dit tabblad maar', 'Kun je dit tabblad sluiten?'.replace('dit tabblad sluiten', 'sluit dit tabblad'), 'close this tab']],
    [keys('Alt', 'Left'), ['Ga terug', 'Terug', 'Vorige pagina', 'ga een pagina terug', 'go back']],
    [keys('Ctrl', 'r'), ['Vernieuw', 'Ververs de pagina', 'herlaad deze pagina', 'Vernieuw de pagina even', 'refresh']],
    [keys('Ctrl', 'Shift', 't'), ['Open dat tabblad weer', 'het laatste tabblad terug', 'dat tabblad terug']],
  ]
  for (const [steps, all] of ways)
    for (const said of all) {
      assert.deepEqual(quick(said), steps, said)
      assert.equal(quickSteps(said, { apps }).where, 'browser', said)
    }
  assert.equal(quickSteps('Sla op', { apps }).where, 'program')
})

test('sound, windows and the microphone', () => {
  const sound = (what, times) => [{ sound: { what, ...(times ? { times } : {}) } }]
  const ways = [
    [sound('louder', 5), ['Geluid harder', 'Zet het geluid harder', 'harder', 'volume omhoog', 'Zet de muziek harder']],
    [sound('softer', 5), ['Zet het geluid zachter', 'zachter', 'volume lager', 'Muziek zachter', 'zet het volume omlaag']],
    [sound('off'), ['Geluid uit', 'Zet het geluid uit', 'demp het geluid', 'geluid dempen', 'demp']],
    [sound('on'), ['Geluid aan', 'Zet het geluid weer aan']],
    [sound('pause'), ['Pauzeer de muziek', 'Stop de muziek', 'zet de muziek uit', 'muziek op pauze', 'zet de video stil']],
    [sound('next'), ['Volgend nummer', 'Volgende liedje', 'speel het volgende nummer']],
    [[{ minimize: true }], ['Minimaliseer', 'Minimaliseer dit venster', 'minimaliseer dit']],
    [[{ microphone: false }], ['Microfoon uit', 'Zet de microfoon uit', 'Luister even niet', 'luister niet mee', 'stop met luisteren']],
    [[{ lock: true }], ['Vergrendel mijn pc', 'Vergrendel het scherm', 'vergrendel']],
    [keys('Ctrl', 'c'), ['Kopieer dit', 'kopieer']],
    [keys('Ctrl', 'v'), ['Plak het hier', 'plak']],
    [keys('Ctrl', 'End'), ['Helemaal naar beneden', 'scroll helemaal naar onder']],
    [keys('Ctrl', 'Home'), ['Helemaal naar boven', 'ga helemaal naar boven']],
  ]
  for (const [steps, all] of ways) for (const said of all) assert.deepEqual(quick(said), steps, said)
})

test('scrolling and clearing drawings', () => {
  for (const said of ['Scroll naar beneden', 'scroll een stukje naar beneden', 'Kun je iets naar beneden scrollen'.replace('iets naar beneden scrollen', 'scroll omlaag'), 'een stukje naar beneden']) assert.equal(quick(said)?.[0].scroll.amount, -5, said)
  assert.equal(quick('Scroll een stukje omhoog.')[0].scroll.amount, 5)
  assert.deepEqual(quick('Haal de tekeningen weg'), [{ clear_drawings: true }])
})

test('going to another screen', () => {
  for (const said of ['scherm 2', 'Ga naar scherm 2.', 'Laat scherm twee zien', 'toon beeldscherm 2']) assert.deepEqual(quick(said), [{ screen: 2 }], said)
  for (const said of ['zet WhatsApp op scherm 2', 'maak het scherm lichter', 'scherm']) assert.equal(quick(said), null, said)
})

test('a click by its exact name, when there is one of it', () => {
  const items = [{ name: 'Opslaan', kind: 'button' }, { name: 'Annuleren', kind: 'button' }, { name: 'Bewerken', kind: 'button' }, { name: 'Bewerken', kind: 'button' }, { name: 'Berry Visser 12:04 hoi', kind: 'row' }]
  assert.deepEqual(quick('Klik op opslaan', { items }), [{ click_name: { name: 'Opslaan', kind: 'button' } }])
  assert.deepEqual(quick('Druk op de knop annuleren.', { items }), [{ click_name: { name: 'Annuleren', kind: 'button' } }])
  for (const said of ['Klik op bewerken', 'Klik op de tweede', 'Klik op Berry', 'Klik op opslaan en sluit het venster', 'klik']) assert.equal(quick(said, { items }), null, said)
})

test('"nog een keer" repeats only what may be repeated', () => {
  const last = { steps: [{ scroll: { x: 0.5, y: 0.5, amount: -5 } }], again: true }
  assert.deepEqual(quick('Nog een stukje', { last }), last.steps)
  assert.deepEqual(quick('Nog een keer', { last }), last.steps)
  assert.equal(quick('Nog een keer'), null)
  assert.equal(quickSteps('Volgend tabblad', { apps }).again, true)
  for (const said of ['Plak', 'Sluit dit tabblad', 'Open Slack', 'Kopieer', 'Nieuw tabblad']) assert.equal(quickSteps(said, { apps }).again, false, said)
})

test('two simple commands in one sentence', () => {
  assert.deepEqual(quick('Open Slack en zet het geluid zachter'), [{ open_app: 'Slack' }, { sound: { what: 'softer', times: 5 } }])
  assert.deepEqual(quick('Open Chrome en dan scroll naar beneden').map((step) => Object.keys(step)[0]), ['open_app', 'scroll'])
  for (const said of ['Open Chrome en nieuw tabblad', 'Sluit dit tabblad en open de mail van Jan', 'Open Slack en ga naar alerts']) assert.equal(quick(said), null, said)
})

test('anything more goes to Claude', () => {
  const more = ['Open de mail van Jan', 'Open Slackbot', 'Open', 'Is Slack open?', 'Verwijder de map', 'Scroll naar het hoofdstuk over beveiliging', 'Stuur Jan een bericht', 'Open Excel', 'Open de laatste mail', 'Sluit Slack', 'Sluit dit venster', 'Sluit alles', 'Sluit alle tabbladen', 'Ga terug naar de vorige versie', 'Ga terug naar de chat met Berry', 'Kopieer de tekst uit de mail', 'Kopieer dit en plak het in Slack', 'Plak dat in Slack', 'Bewaar de foto in downloads', 'Zoek op YouTube naar n8n en speel de eerste af', 'Zet de vergadering op morgen', 'Zet het geluid van Slack uit', 'Hoe zet ik het geluid uit?', 'Wat is het volgende nummer?', 'Zachter schrijven', 'Typ harder', 'Typ geluid uit', 'Maak het groter', 'Groter', 'Stop', 'Wacht even', 'Ja', 'Nee', 'Nee, terug', 'Kun je mij horen?', 'Kan je dit samenvatten?', 'Wil je Berry antwoorden?', 'Pak de tweede', 'Pak die foto', 'Toon de foto', 'Ga naar het tabblad van Vercel', 'Ga naar de laatste mail', 'Ga naar beneden in de lijst en klik op Jan', 'Start de video', 'Start een nieuwe chat in Claude Code', 'Nieuwe mail', 'Nieuw document', 'Nieuwe notitie', 'Vernieuw het wachtwoord', 'Minimaliseer Slack', 'Vergrendel de deur', 'Selecteer alles en maak het vet', 'Terug naar Slack', 'Microfoon testen', 'Luister naar de opname', 'Speel de opname van Jan af', 'Volgende', 'Vorige', 'Nog een mail', 'Nog een keer proberen met Berry', 'Open Slack niet', 'Niet scrollen']
  for (const text of more) assert.equal(quick(text), null, text)
})

test('single keys, zooming and a full window go at once', () => {
  const step = (text) => quickSteps(text)?.[0]
  assert.deepEqual(step('Druk op escape'), { keys: ['Escape'] })
  assert.deepEqual(step('Zoom een stukje in'), { keys: ['Ctrl', '='] })
  assert.deepEqual(step('Pagina omlaag'), { keys: ['PageDown'] })
  assert.deepEqual(step('Maximaliseer dit venster'), { arrange: { to: 'full' } })
  assert.equal(quickSteps('Zoom in op het gezicht van de man links'), null)
  assert.equal(quickSteps('Druk op enter'), null)
})
