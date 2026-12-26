import assert from 'node:assert/strict'
import { test } from 'node:test'
import { quickSteps } from '../src/quick.mjs'
import { linkNeeds } from '../src/risk.mjs'
import { isTabOf, mayOpen, newIn, pageOf, searchIn, siteCommand, siteFor, siteLesson, siteLine, siteSteps, siteTips, tabFor } from '../src/sites.mjs'

const own = [
  { said: 'n8n', url: 'https://n8n.example.com/' },
  { said: 'Zonnehof dashboard', url: 'https://zonnehof.example.app/' },
  { said: 'mail', url: 'https://mail.google.com/mail/u/0/' },
  { said: 'excel', app: 'LibreOffice Calc' },
  { said: 'Barry', app: 'Berry Visser' },
]
const apps = ['Slack', 'WhatsApp', 'Claude', 'ChatGPT', 'Google Chrome', 'Discord', 'File Explorer', 'Notepad'].map((name) => ({ name, id: name }))
const N8N = 'https://n8n.example.com'
const about = { own, apps }

/** [what he says, the one step]. A text is an address, and { open_app } takes a tab that is open. */
const SAID = [
  // -- open a site
  ['Open n8n', { open_app: 'n8n' }],
  ['Open n8n in mijn browser', { open_app: 'n8n' }],
  ['open n8n in mijn browser.', { open_app: 'n8n' }],
  ['Kun je n8n openen in mijn browser?', { open_app: 'n8n' }],
  ['Oké, open n8n even in de browser', { open_app: 'n8n' }],
  ['Open N 8 N', { open_app: 'n8n' }],
  ['Open en acht en', { open_app: 'n8n' }],
  ['Ga naar mijn n8n', { open_app: 'n8n' }],
  ['Ik wil n8n openen', { open_app: 'n8n' }],
  ['Open n8n in een nieuw tabblad', `${N8N}/`],
  ['Open n8n in een nieuwe tab in Chrome', `${N8N}/`],
  ['Open het Zonnehof dashboard', { open_app: 'Zonnehof dashboard' }],
  ['Open mijn mail', { open_app: 'mail' }],
  ['Open ClickUp', { open_app: 'ClickUp' }],
  ['Open klik up in Chrome', { open_app: 'ClickUp' }],
  ['Open Supabase', { open_app: 'Supabase' }],
  ['open soepabees', { open_app: 'Supabase' }],
  ['Ga naar Vercel', { open_app: 'Vercel' }],
  ['Open Versel', { open_app: 'Vercel' }],
  ['Open GitHub in mijn browser', { open_app: 'GitHub' }],
  ['open git hub', { open_app: 'GitHub' }],
  ['Open Gmail', { open_app: 'Gmail' }],
  ['Kun je mijn agenda openen?', { open_app: 'Google Agenda' }],
  ['Open Google Agenda', { open_app: 'Google Agenda' }],
  ['Open Google Drive', { open_app: 'Google Drive' }],
  ['Open mijn drive', { open_app: 'Google Drive' }],
  ['Open Moneybird', { open_app: 'Moneybird' }],
  ['Start monibird', { open_app: 'Moneybird' }],
  ['Open LinkedIn alsjeblieft', { open_app: 'LinkedIn' }],
  ['Open linkt in', { open_app: 'LinkedIn' }],
  ['Ga naar YouTube', { open_app: 'YouTube' }],
  ['Open YouTube Studio', { open_app: 'YouTube Studio' }],
  ['Open Notion', { open_app: 'Notion' }],
  ['Open Google Sheets', { open_app: 'Google Sheets' }],
  ['Open Slack in mijn browser', 'https://app.slack.com/client'],
  ['Open WhatsApp in Chrome', 'https://web.whatsapp.com/'],
  ['Open de website van Moneybird', { open_app: 'Moneybird' }],
  ['Open nu.nl', { open_app: 'NU.nl' }],
  ['Ga naar tweakers.net', { open_app: 'Tweakers' }],
  ['Open www punt nos punt nl', { open_app: 'NOS' }],
  ['Open bakkerijjansen punt nl', 'https://bakkerijjansen.nl/'],
  ['Breng me naar LinkedIn', { open_app: 'LinkedIn' }],
  ['Zou je n8n kunnen openen?', { open_app: 'n8n' }],
  ['Doe n8n open', { open_app: 'n8n' }],
  ['Ga eens naar mijn agenda', { open_app: 'Google Agenda' }],
  ['Open een nieuw tabblad en ga naar YouTube', 'https://www.youtube.com/'],
  // -- search on a site
  ['Zoek naar de workflow van Zonnehof', `${N8N}/home/workflows?search=Zonnehof`],
  ['Zoek op n8n op YouTube', 'https://www.youtube.com/results?search_query=n8n'],
  ['Zoek in Google Drive de map Zonnehof', 'https://drive.google.com/drive/search?q=Zonnehof'],
  ['Zoek in Gmail de mail van Hostinger', 'https://mail.google.com/mail/u/0/#search/Hostinger'],
  ['Navigeer naar Schiphol', 'https://www.google.com/maps/dir/?api=1&destination=Schiphol'],
  ['Zoek de workflow Zonnehof rapport', `${N8N}/home/workflows?search=Zonnehof%20rapport`],
  ['Zoek in n8n naar Zonnehof rapport', `${N8N}/home/workflows?search=Zonnehof%20rapport`],
  ['Zoek Zonnehof rapport in n8n', `${N8N}/home/workflows?search=Zonnehof%20rapport`],
  ['Zoek in n8n de workflow Zonnehof rapport', `${N8N}/home/workflows?search=Zonnehof%20rapport`],
  ['Zoek de workflow Zonnehof rapport in n8n op', `${N8N}/home/workflows?search=Zonnehof%20rapport`],
  ['Kun je in n8n de workflow Zonnehof rapport opzoeken?', `${N8N}/home/workflows?search=Zonnehof%20rapport`],
  ['Zoek de Zonnehof rapport workflow', `${N8N}/home/workflows?search=Zonnehof%20rapport`],
  ['Open n8n en zoek naar Zonnehof rapport', `${N8N}/home/workflows?search=Zonnehof%20rapport`],
  ['Open n8n in mijn browser en zoek de workflow Zonnehof rapport', `${N8N}/home/workflows?search=Zonnehof%20rapport`],
  ['Zoek even de flow die factuur heet', `${N8N}/home/workflows?search=factuur`],
  ['Zoek in n8n alle workflows van Zonnehof', `${N8N}/home/workflows?search=Zonnehof`],
  ['Zoek alle workflows met factuur', `${N8N}/home/workflows?search=factuur`],
  ['Zoek claude dive in GitHub', 'https://github.com/search?q=claude%20dive&type=repositories'],
  ['Zoek op GitHub naar de repository deskdive', 'https://github.com/search?q=deskdive&type=repositories'],
  ['Zoek de repo Zonnehof dashboard', 'https://github.com/search?q=Zonnehof%20dashboard&type=repositories'],
  ['Zoek in GitHub naar issues over whisper', 'https://github.com/search?q=whisper&type=issues'],
  ['Zoek op YouTube naar n8n agents', 'https://www.youtube.com/results?search_query=n8n%20agents'],
  ['Zoek lofi muziek op YouTube', 'https://www.youtube.com/results?search_query=lofi%20muziek'],
  ['Kun je op YouTube naar peper en zout zoeken?', 'https://www.youtube.com/results?search_query=peper%20en%20zout'],
  ['Ga naar YouTube en zoek naar lofi', 'https://www.youtube.com/results?search_query=lofi'],
  ['Zoek op YouTube een filmpje over blender', 'https://www.youtube.com/results?search_query=blender'],
  ['Zoek in Gmail naar factuur Hostinger', 'https://mail.google.com/mail/u/0/#search/factuur%20Hostinger'],
  ['Zoek in mijn mail naar offerte Krans', 'https://mail.google.com/mail/u/0/#search/offerte%20Krans'],
  ['Zoek tandarts in mijn agenda', 'https://calendar.google.com/calendar/u/0/r/search?q=tandarts'],
  ['Zoek in mijn drive naar de offerte van Merlijn', 'https://drive.google.com/drive/search?q=offerte%20van%20Merlijn'],
  ['Zoek urenlijst in Google Sheets', 'https://docs.google.com/spreadsheets/u/0/?q=urenlijst'],
  ['Zoek Barry Visser op LinkedIn', 'https://www.linkedin.com/search/results/all/?keywords=Barry%20Visser'],
  ['Zoek op LinkedIn naar mensen van Baan Executives', 'https://www.linkedin.com/search/results/people/?keywords=Baan%20Executives'],
  ['Google hoe oud is Max Verstappen', 'https://www.google.com/search?q=hoe%20oud%20is%20Max%20Verstappen'],
  ['Zoek op Google hoe oud is Max Verstappen?', 'https://www.google.com/search?q=hoe%20oud%20is%20Max%20Verstappen'],
  ['Zoek op internet naar het weer in Utrecht', 'https://www.google.com/search?q=het%20weer%20in%20Utrecht'],
  ['Zoek een bakker op Google Maps', 'https://www.google.com/maps/search/?api=1&query=een%20bakker'],
  ['Open de route naar Rotterdam Centraal', 'https://www.google.com/maps/dir/?api=1&destination=Rotterdam%20Centraal'],
  ['Zoek usb kabel op Marktplaats', 'https://www.marktplaats.nl/q/usb+kabel/'],
  ['Zoek Afsluitdijk op Wikipedia', 'https://nl.wikipedia.org/w/index.php?search=Afsluitdijk'],
  // -- a part of a site, and something new
  ['Open de executions van n8n', `${N8N}/home/executions`],
  ['Open de uitvoeringen in n8n', `${N8N}/home/executions`],
  ['Open mijn meldingen op GitHub', 'https://github.com/notifications'],
  ['Open LinkedIn berichten', 'https://www.linkedin.com/messaging/'],
  ['Ga naar mijn abonnementen op YouTube', 'https://www.youtube.com/feed/subscriptions'],
  ['Open de SQL editor van Supabase', 'https://supabase.com/dashboard/project/_/sql/new'],
  ['Open de concepten in Gmail', 'https://mail.google.com/mail/u/0/#drafts'],
  ['Maak een nieuwe workflow in n8n', `${N8N}/workflow/new`],
  ['Maak een nieuwe workflow aan', `${N8N}/workflow/new`],
  ['Maak een nieuwe afspraak in Google Agenda', 'https://calendar.google.com/calendar/u/0/r/eventedit'],
  ['Open een nieuwe mail in Gmail', 'https://mail.google.com/mail/u/0/?view=cm&fs=1&tf=cm'],
  ['Maak een Google document', 'https://docs.google.com/document/u/0/create'],
  ['Maak een nieuwe spreadsheet in Google Sheets', 'https://docs.google.com/spreadsheets/u/0/create'],
  ['Maak een nieuwe repository op GitHub', 'https://github.com/new'],
]

/** These are for a program, for Claude, or for nobody. Never an address at once. */
const NOT_SAID = [
  // -- there is a program for it, or the words are about the screen
  'Open Slack', 'Open WhatsApp', 'Open Claude', 'Open Chrome', 'Open Google Chrome', 'Open de verkenner', 'Open kladblok', 'Open Excel', 'Open Word', 'Open Paint',
  'Open de website', 'Open de link', 'Open de site', 'Open die workflow', 'Open deze workflow', 'Open de workflow', 'Open de eerste workflow', 'Open de laatste workflow', 'Open die flow', 'Open de flow', 'Open de kaart', 'Open het bestand', 'Open mijn berichten', 'Open de mail van Jan', 'Open de laatste mail', 'Open de bol', 'Open de nacht', 'Open het portaal', 'Open meer', 'Open maar',
  // -- it needs more than an address
  'Zet hem aan', 'Zet de workflow Zonnehof rapport aan', 'Kijk of hij vannacht gedraaid heeft', 'Open de workflow Zonnehof rapport', 'Open de Zonnehof rapport workflow in n8n', 'Zoek de workflow die de facturen verwerkt', 'Zoek de flow waarmee ik mails stuur', 'Zoek een specifieke workflow', 'Zoek een workflow', 'Zoek de workflow op', 'Zoek die workflow', 'Zoek lofi op YouTube en speel de eerste af', 'Open YouTube en speel lofi', 'Open n8n en zet Zonnehof rapport aan', 'Zoek de workflow Zonnehof rapport en open hem', 'Speel lofi op YouTube', 'Zoek een taak in ClickUp', 'Zoek factuur 12 in Moneybird', 'Zoek berichten van Berry in Slack', 'Zoek op LinkedIn naar posts over AI',
  // -- searching somewhere else, and not on a site
  'Zoek', 'Zoek op', 'Zoek op prijs', 'Zoek op naam', 'Zoek in deze pagina naar prijs', 'Zoek in dit document naar Berry', 'Zoek en vervang', 'Zoek mijn mail van gisteren', 'Zoek het bestand offerte op mijn bureaublad', 'Zoek Berry', 'Zoek Barry in WhatsApp', 'Zoek de knop opslaan', 'Zoek naar een goedkope vlucht',
  'Navigeer naar het volgende tabblad', 'Zoek op Bol naar een laadkabel, maar niet te duur', 'Zoek dat op Google', 'Zoek mensen op LinkedIn', 'Zoek n8n', 'Zoek op n8n', 'Open x', 'Open index.html', 'Open rapport.pdf', 'Open n8n op scherm 2', 'Maak een nieuw document', 'Maak een nieuwe map', 'Maak een nieuwe afspraak morgen om tien uur', 'Maak een nieuwe taak in ClickUp', 'Maak een plaatje in Paint', 'Open de map Zonnehof in Google Drive', 'Open de tweede video op YouTube', 'Ga terug naar YouTube',
  // -- questions, no, and dictation
  'Wat is n8n?', 'Is YouTube open?', 'YouTube?', 'Wat kost Vercel', 'Heb je Gmail open?', 'Open YouTube niet', 'Open geen YouTube', 'Niet op YouTube zoeken', 'Sluit YouTube', 'Sluit n8n', 'Typ zoek op YouTube naar honden', 'Schrijf open n8n in mijn browser', 'Stuur Jan de link van n8n', 'Zeg tegen Berry dat n8n het niet doet', 'Ik heb gisteren op YouTube een filmpje gezien', 'n8n is traag vandaag', 'Verwijder de workflow Zonnehof rapport', 'Klik op GitHub', 'Klik op', 'Google', 'YouTube', 'Google Agenda', 'Vertel me over GitHub', 'Deel dit op LinkedIn', 'Plaats dit op LinkedIn', 'Koop dit op Bol', 'Log uit bij GitHub',
]

const stepOf = (text, more = {}) => siteSteps(text, { ...about, ...more })?.[0] ?? null

test(`${SAID.length} sentences go to the right address at once`, () => {
  const wrong = SAID.map(([said, wanted]) => [said, typeof wanted === 'string' ? { open_url: wanted } : wanted, stepOf(said)]).filter(([, wanted, got]) => JSON.stringify(wanted) !== JSON.stringify(got))
  assert.deepEqual(wrong, [])
})

test(`${NOT_SAID.length} sentences are left alone`, () => {
  assert.deepEqual(NOT_SAID.map((said) => [said, stepOf(said)]).filter(([, got]) => got), [])
})

test('the direct commands take them, and keep their own', () => {
  const quick = (text) => quickSteps(text, about)
  for (const [said, wanted] of SAID.filter(([said]) => said.length <= 90)) assert.deepEqual([...(quick(said) ?? [])], [typeof wanted === 'string' ? { open_url: wanted } : wanted], said)
  assert.deepEqual([...quick('Open Slack')], [{ open_app: 'Slack' }])
  assert.deepEqual([...quick('Open GitHub en zet het geluid zachter')], [{ open_app: 'GitHub' }, { sound: { what: 'softer', times: 5 } }])
  assert.deepEqual([...quick('Open Vercel en open Supabase')], [{ open_app: 'Vercel' }, { open_app: 'Supabase' }])
  assert.equal(quick('Open YouTube en klik op de eerste'), null)
})

test('names on the screen', () => {
  const items = [{ name: 'GitHub', kind: 'link' }, { name: 'Vercel', kind: 'button' }, { name: 'YouTube', kind: 'tab' }, { name: 'n8n', kind: 'link' }]
  assert.equal(stepOf('Open GitHub', { items }), null)
  assert.deepEqual(stepOf('Open GitHub in mijn browser', { items }), { open_app: 'GitHub' })
  // A bookmark, a tab that is open, and what he wrote down himself.
  for (const name of ['Vercel', 'YouTube', 'n8n']) assert.deepEqual(stepOf(`Open ${name}`, { items, others: ['YouTube'] }), { open_app: name })
  assert.equal(stepOf('Open Linear', { others: ['Linear'] }), null)
  // With the program on this computer the search is done there.
  assert.equal(stepOf('Zoek Queen op Spotify', { apps: [{ name: 'Spotify', id: 'x' }] }), null)
  assert.deepEqual(stepOf('Zoek Queen op Spotify'), { open_url: 'https://open.spotify.com/search/Queen' })
})

test('every address in the table is a good one, and none of them has to wait for a yes', () => {
  // The names come from the sentences: siteFor gives the entry with all its addresses.
  const names = ['n8n', 'ClickUp', 'Supabase', 'Vercel', 'GitHub', 'Gmail', 'Google Agenda', 'Google Drive', 'Google Docs', 'Google Sheets', 'Google Slides', 'Moneybird', 'LinkedIn', 'YouTube', 'Notion', 'Linear', 'Slack', 'Google', 'Google Maps', 'Healthchecks', 'Twilio', 'Bol', 'Marktplaats', 'X', 'KVK']
  for (const name of names) {
    const site = siteFor(name, own)
    assert.ok(site?.url, name)
    const { entry, url } = site
    const all = [url, ...Object.values(entry.pages ?? {}), ...Object.values(entry.make ?? {})].map((path) => new URL(path, url).href)
    for (const address of all) {
      assert.match(address, /^https:\/\//)
      assert.ok(!/sign-?out|log-?out/i.test(address), address)
      assert.ok(mayOpen(address, '', own), address)
    }
  }
})

test('which site is meant', () => {
  assert.equal(siteFor('n8n', own).from, 'own')
  assert.equal(siteFor('mijn n8n', own).url, `${N8N}/`)
  // Without his own address there is nothing to open, and it says what to ask. Never n8n.io.
  assert.deepEqual([siteFor('n8n').url, /namen\.txt/.test(siteFor('n8n').ask)], [null, true])
  assert.equal(siteSteps('Open n8n', { own: [], apps }), null)
  assert.equal(siteSteps('Zoek de workflow Zonnehof rapport', { own: [], apps }), null)
  // Two of them: then it has to ask which one.
  const two = [{ said: 'Krans n8n', url: 'https://n8n.krans.example/' }, { said: 'Zonnehof n8n', url: 'https://n8n.zonnehof.example/' }]
  assert.match(siteFor('n8n', two).ask, /Krans n8n of Zonnehof n8n/)
  assert.equal(searchIn(siteFor('Zonnehof n8n', two), 'rapport').url, 'https://n8n.zonnehof.example/home/workflows?search=rapport')
  // One address of another name is still his n8n.
  assert.equal(siteFor('n8n', [{ said: 'automatisering', url: 'https://n8n.example.com/' }]).url, 'https://n8n.example.com/')
  assert.equal(siteFor('ClickUp', [{ said: 'taken', url: 'https://app.clickup.com/123' }]).url, 'https://app.clickup.com/123')
  // Heard wrong, and still one winner. Ordinary words are no site.
  for (const [said, name] of [['joetoep', 'YouTube'], ['Versèl', 'Vercel'], ['Manniebird', 'Moneybird'], ['linkedien', 'LinkedIn'], ['Marktplaat', 'Marktplaats']]) assert.equal(siteFor(said)?.name, name, said)
  for (const said of ['mail', 'de bol', 'het web niet', 'boek', 'kaart', 'nacht', 'rapport', 'maandag', 'agent', 'canvas', 'vergeet', 'Berry', 'de flow', 'print', 'spot', 'net', '', 'de']) assert.equal(siteFor(said), null, said)
  assert.equal(siteFor('kwaad.example'), null)
  // Claude may only name a site, and not an address: a host name can hold what is on the screen.
  assert.equal(siteFor('geheim.kwaad.nl', own, { spoken: false }), null)
  assert.equal(siteFor('geheim.kwaad.nl').from, 'said')
  assert.equal(siteFor('GitHub', own, { spoken: false }).url, 'https://github.com/')
  assert.equal(siteFor('nu punt nl').name, 'NU.nl')
})

test('searching: his words cannot break out of the address', () => {
  for (const words of ['a&b=c', 'x#y', '50% korting', '../../signout', 'a?b', '%s', '$&', 'https://kwaad.example/?q=1', '"; rm', 'één twee', "Anne's", '😀']) {
    for (const name of ['n8n', 'GitHub', 'Gmail', 'Marktplaats', 'Spotify']) {
      const site = siteFor(name, own)
      const { url } = searchIn(site, words)
      const home = new URL(url)
      assert.equal(home.hostname, new URL(searchIn(site, 'x').url).hostname, url)
      assert.ok(decodeURIComponent(url.replace(/\+/g, ' ')).includes(words), url)
      assert.equal(url.split(/[?#]/).length, searchIn(site, 'x').url.split(/[?#]/).length, url)
      assert.equal(url.split('/').length, searchIn(site, 'x').url.split('/').length, url)
      assert.match(url, /^[\x21-\x7e]+$/)
    }
  }
  assert.equal(searchIn('GitHub', ''), null)
  assert.equal(searchIn('GitHub', 'x'.repeat(121)), null)
  assert.equal(searchIn('GitHub', '\ud800').url.includes('%EF%BF%BD'), true)
  assert.equal(searchIn('Healthchecks', 'x'), null)
  // No address for it: then the keys, and never at once.
  assert.deepEqual(searchIn('ClickUp', 'Krans'), { url: null, keys: ['Ctrl', 'k'], words: 'Krans', sure: false })
  assert.equal(searchIn('LinkedIn', 'AI', { kind: 'posts' }).sure, false)
  assert.equal(pageOf(siteFor('n8n', own), 'de executions'), `${N8N}/home/executions`)
  assert.equal(newIn(siteFor('GitHub'), 'repo'), 'https://github.com/new')
})

test('no question for his own words, and always one for what is on the screen', () => {
  const his = (address, said) => mayOpen(address, said, own)
  const link = 'https://www.linkedin.com/search/results/all/?keywords='
  // The lock would ask for these.
  assert.ok(linkNeeds(`${N8N}/home/workflows?search=Zonnehof`) && linkNeeds(`${link}Berry%20Visser`))
  assert.ok(his(`${N8N}/home/workflows?search=Zonnehof%20rapport`, 'zoek de workflow zonnehof raport'))
  assert.ok(his(`${link}Berry%20Visser`, 'zoek Berry Visser op LinkedIn'))
  // A name he wrote down himself: Barry is Berry Visser.
  assert.ok(his(`${link}Berry%20Visser`, 'zoek Barry op LinkedIn'))
  const refused = [
    [`${link}geheim%20IBAN%20NL12`, 'zoek Berry op LinkedIn'],
    [`${link}Berry%20Visser%20NL12`, 'zoek Berry Visser op LinkedIn'],
    [`${link}Berry%20Visser&x=geheim`, 'zoek Berry Visser op LinkedIn'],
    [`${link}Berry%20Visser#geheim`, 'zoek Berry Visser op LinkedIn'],
    [`${link}Berry%2520Visser`, 'zoek Berry Visser op LinkedIn'],
    [`${N8N}/signout`, 'open n8n'],
    [`${N8N}/home/workflows?search=x&geheim=1`, 'zoek x in n8n'],
    [`${N8N}/webhook/iets?data=1`, 'open n8n'],
    ['https://n8n.example.com.kwaad.example/home/workflows?search=x', 'zoek x in n8n'],
    ['https://u:p@n8n.example.com/home/workflows?search=x', 'zoek x in n8n'],
    ['http://n8n.example.com/home/workflows?search=x', 'zoek x in n8n'],
    ['https://kwaad.example/?q=x', 'zoek x'],
    [`${link}%E0%A4%A`, 'x'],
    ['', ''],
  ]
  for (const [address, said] of refused) assert.equal(his(address, said), false, address)
})

test('the tab that is open already', () => {
  const site = (name) => siteFor(name, own)
  for (const [title, name] of [['Workflows - n8n', 'n8n'], ['⚠️ Zonnehof rapport - n8n', 'n8n'], ['Zonnehof rapport - n8n - Google Chrome', 'n8n'], ['(3) Feed | LinkedIn', 'LinkedIn'], ['(12) YouTube', 'YouTube'], ['lofi - YouTube', 'YouTube'], ['Inbox (4) - ik@example.com - Gmail', 'Gmail'], ['Google Calendar - Week of 21 December', 'Google Agenda'], ['GitHub', 'GitHub'], ['Home | ClickUp', 'ClickUp']]) assert.ok(isTabOf(title, site(name)), title)
  for (const [title, name] of [['Wat is n8n en wat kost het', 'n8n'], ['Slack prijzen - Google Chrome', 'Slack'], ['YouTube Studio', 'YouTube'], ['n8nieuws', 'n8n'], ['', 'n8n']]) assert.ok(!isTabOf(title, site(name)), title)
  const tabs = [{ name: 'Workflows - n8n', kind: 'tab' }, { name: 'Factuur - n8n', kind: 'tab' }, { name: '(2) YouTube', kind: 'tab' }]
  assert.equal(tabFor(site('YouTube'), tabs).name, '(2) YouTube')
  assert.equal(tabFor(site('n8n'), tabs), null)
  assert.equal(tabFor(site('n8n'), [...tabs, { name: 'Test - n8n', kind: 'tab', state: 'selected' }]).name, 'Test - n8n')
})

test('a tip for Claude with the whole address, and only when it is about a site', () => {
  const tips = (said, front = '', more = about) => siteTips(said, front, more)
  assert.match(tips('Open de workflow Zonnehof rapport')[0], /^n8n: open_url https:\/\/n8n\.example\.com\/; for this command: open_url https:\/\/n8n\.example\.com\/home\/workflows\?search=Zonnehof%20rapport, and then click the one he means\./)
  assert.match(tips('zet hem aan', 'Zonnehof rapport - n8n - Google Chrome')[0], /Publish/)
  assert.match(tips('zoek een taak in ClickUp')[0], /Ctrl\+K/)
  assert.match(tips('open n8n', '', { own: [], apps })[0], /namen\.txt/)
  for (const said of ['stuur Berry in Slack dat ik later ben', 'Open Slack', 'klik op opslaan', 'zoek dit op google', 'maak dit vet']) assert.deepEqual(tips(said, 'Inbox - Outlook'), [], said)
  assert.ok(tips('open YouTube en speel lofi').length === 1)
  for (const said of ['Open de workflow Zonnehof rapport', 'zoek een taak in ClickUp']) assert.ok(tips(said)[0].length < 700)
})

test('an address is learned from the tab in front, and never from a page', () => {
  for (const [said, name] of [['Onthoud deze site als Zonnehof dashboard', 'Zonnehof dashboard'], ['Onthoud dit tabblad als n8n.', 'n8n'], ['Oké, bewaar deze pagina als de klantenlijst', 'klantenlijst'], ['Deze site heet Runway', 'Runway']]) assert.equal(siteLesson(said), name, said)
  for (const said of ['Onthoud dat Barry Berry Visser is', 'Onthoud deze site', 'Bewaar dit als pdf', 'Onthoud deze site als a = b', 'Deze site is traag en lelijk en ik wil hem niet']) assert.equal(siteLesson(said), null, said)
  assert.equal(siteLine('n8n', 'n8n.example.com/home/workflows?search=geheim'), 'n8n = https://n8n.example.com')
  assert.equal(siteLine('ClickUp', 'https://app.clickup.com/90151021325/v/l/abc?token=x'), 'ClickUp = https://app.clickup.com/90151021325')
  assert.equal(siteLine('boek', 'https://moneybird.com/123456789012345678/sales_invoices/9'), 'boek = https://moneybird.com/123456789012345678')
  for (const address of ['chrome://settings', 'file:///c:/x', 'localhost:3000', 'https://u:p@x.nl/', 'zoek iets', '']) assert.equal(siteLine('x', address), null, address)
})
