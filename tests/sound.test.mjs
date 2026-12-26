import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bestName, bySound, likeness, misheard } from '../src/sound.mjs'

// A made-up Start menu. Many names are close to each other on purpose.
const APPS = `Google Chrome, Chrome browser, Google Drive, Google Docs, Google Sheets, Google Slides, Google Agenda, Gmail, Slack, Spotify, Visual Studio Code,
  Visual Studio Installer, LibreOffice, LibreOffice Calc, LibreOffice Writer, LibreOffice Impress, LibreOffice Draw, LibreOffice Base, LibreOffice Math,
  Notepad, Notepad++, Notion, Notion Calendar, Claude, Claude Code, ChatGPT, Codex, Copilot, Cursor, Discord, WhatsApp, Telegram Desktop, Signal, Skype,
  Zoom Workplace, Microsoft Teams, Microsoft Edge, Microsoft Store, Microsoft To Do, OneDrive, OneNote, Outlook, Word, Excel, PowerPoint, Publisher, Access,
  Calculator, Calendar, Camera, Clock, File Explorer, Settings, Control Panel, Task Manager, Task Scheduler, Snipping Tool, Sticky Notes, Paint, Photos, Maps,
  Weather, News, Media Player, Movies & TV, Sound Recorder, Phone Link, Quick Assist, Remote Desktop Connection, Resource Monitor, Registry Editor,
  Event Viewer, Disk Cleanup, Character Map, Magnifier, Narrator, Voice Access, On-Screen Keyboard, Windows PowerShell, Windows Security, Windows Backup,
  Windows Terminal, Command Prompt, Git Bash, Git CMD, Git GUI, GitHub Desktop, Docker Desktop, Postman, Insomnia, DBeaver, TablePlus, HeidiSQL, FileZilla,
  WinSCP, PuTTY, Node.js, Node.js command prompt, Python 3.12, IDLE (Python 3.12), Adobe Photoshop, Adobe Illustrator, Adobe Acrobat, Adobe Creative Cloud,
  Figma, Canva, Miro, Loom, Trello, Asana, Jira, Linear, Airtable, ClickUp, Supabase, Vercel, Netlify, n8n, Moneybird, Stripe Dashboard, HubSpot, Pipedrive,
  Mozilla Firefox, Brave, Opera, Vivaldi, Tor Browser, Thunderbird, Dropbox, 7-Zip File Manager, WinRAR, VLC media player, OBS Studio, Audacity, HandBrake,
  DaVinci Resolve, CapCut, Blender, GIMP, Inkscape, Krita, Paint 3D, IrfanView, ShareX, Greenshot, Steam, Epic Games Launcher, Battle.net, GOG Galaxy,
  Minecraft Launcher, Prism Launcher, Roblox Player, Ubisoft Connect, EA, Xbox, Xbox Game Bar, Solitaire Collection, NVIDIA App, GeForce Experience,
  Logitech G HUB, Realtek Audio Console, Intel Graphics Command Center, Dell SupportAssist, HP Smart, Epson Scan 2, Canon Utilities, Elgato Stream Deck,
  Tailscale, NordVPN, WireGuard, Proton Mail, Bitwarden, 1Password, KeePassXC, Malwarebytes, CCleaner, CPU-Z, HWiNFO, Rufus, Everything, PowerToys, AutoHotkey,
  Obsidian, Evernote, Todoist, Anki, Calibre, Kindle, Zotero, Audible, Netflix, YouTube Music, Plex, TeamViewer, AnyDesk`.split(/,\s+/)
const PEOPLE = `Berry Visser, Sanne de Wit, Joost van Dalen, Marloes Visser, Sjoerd Hoekstra, Stefan Kuipers, Jeroen Bosman, Femke Postma, Thijs Verhagen, Eline Vos,
  Ruben Smeets, Karin Wolters, Pieter Blom, Anouk Janssen, Willem Schouten, Noor Hendriks, Koen Peeters, Fleur Dijkstra, Bram Evers, Ilse Mulder,
  Yvonne Kok, Gerrit Boonstra, Maarten Groen, Daphne Huisman, Rutger Scholten, Tessa Veenstra, Hidde Zijlstra, Lieke Brouwer, Casper Timmer, Mirjam Kramer,
  Wouter Post, Annemiek Dekker, Floris Hartman, Naomi Pinas, Youssef Amrani, Esra Yildiz, Chantal Willems, Dennis Molenaar, Quinten Faber, Xander Lammers`.split(/,\s+/)
const NAMES = [...APPS, ...PEOPLE]

const MISHEARD = [
  ['Open Gronbrouser', 'Chrome browser'],
  ['Stuur Barry dat ik iets later ben', 'Berry Visser'],
  ['Open slaak en ga naar het eerste bericht', 'Slack'],
  ['Laat de tabellen in Superbase zien', 'Supabase'],
  ['Maak een nieuwe taak aan in Clickhub', 'ClickUp'],
  ['Kijk of de site op Verzel goed staat', 'Vercel'],
  ['Typ in Cloud Code dat hij door mag gaan', 'Claude Code'],
  ['Stuur via wat sep een bericht naar mijn moeder', 'WhatsApp'],
  ['Zet Spottievaai aan en maak het wat zachter', 'Spotify'],
  ['Open diskort op het tweede scherm', 'Discord'],
  ['Maak een nieuwe pagina in Noosjun', 'Notion'],
  ['Open eksel met de cijfers van maandag', 'Excel'],
  ['Ga naar autloek en open de bovenste mail', 'Outlook'],
  ['Start vizual studio koot', 'Visual Studio Code'],
  ['Open de foto van het strand in foto sjop', 'Adobe Photoshop'],
  ['Zoek de laatste factuur in Monniebert', 'Moneybird'],
  ['Deel mijn scherm in tiems', 'Microsoft Teams'],
  ['Open het ontwerp voor de website in Vikma', 'Figma'],
  ['Vraag aan Sjoert of hij morgen kan', 'Sjoerd Hoekstra'],
  ['Bel Marloos Fisser even terug', 'Marloes Visser'],
  ['Stuur Stephan een kort berichtje', 'Stefan Kuipers'],
  ['Zet het bestand in Goegel Drijf', 'Google Drive'],
  ['Open libre offis kalk en maak een lijstje', 'LibreOffice Calc'],
  ['Kijk in tellegrem of er nog iets is', 'Telegram Desktop'],
]

const ORDINARY = [
  'Open de mail van gisteren', 'Zoek de kaart van Amsterdam op', 'Ga naar mijn berichten en open de eerste', 'Born Hub', 'Open Born Hub', 'Nieuwe Tap',
  'Open een nieuwe tap en ga naar het nieuws', 'Scroll een stukje naar beneden', 'Klik op de blauwe knop rechts boven', 'Maak het venster kleiner en zet het links',
  'Typ dat ik er om half negen ben', 'Wat staat er in de agenda voor vrijdag', 'Sluit dit tabblad en open de vorige pagina', 'Lees het laatste bericht voor',
  'Schrijf een korte samenvatting van deze tekst', 'Verwijder de laatste zin en begin opnieuw', 'Zet het geluid wat harder', 'Omcirkel de prijs van de gitaar',
  'Stuur haar dat het eten klaar staat', 'Zoek een goedkoop hotel in Parijs met ontbijt', 'Welke vergaderingen heb ik morgen', 'Kopieer deze regel en plak hem onderaan',
  'Kun je de map met facturen openen', 'Hoe laat vertrekt de trein naar Utrecht', 'Wacht even, ik bedoel die andere', 'Bestel nog een doos printerpapier',
  'Vul mijn naam in bij het tweede veld', 'Ga terug naar het begin van het document', 'Please open the second link on this page', 'Type that I will call back later today',
  'Open Slack en ga naar het kanaal met meldingen', 'Stuur Berry dat het gelukt is', 'Zoek in Notion naar het verslag van de vergadering', 'Open Google Chrome op scherm twee',
  'Laat in Visual Studio Code de fouten zien', 'Speel iets rustigs op Spotify', 'Vergelijk de prijzen van deze twee telefoons', 'Zet een streep onder de titel',
  'Maak van deze lijst een tabel met drie kolommen', 'Antwoord vriendelijk dat we volgende week tijd hebben',
]

test('a word is written by its sound', () => {
  const alike = [
    ['kroom', 'Chrome'], ['klout', 'Claude'], ['cloud', 'Claude'], ['Klikup', 'ClickUp'], ['klikhup', 'ClickUp'], ['eksel', 'Excel'], ['foto', 'photo'], ['bericht', 'berigt'],
    ['mijn', 'mein'], ['Lody', 'Lodei'], ['kou', 'kauw'], ['Sjoert', 'Sjoerd'], ['balen', 'ballen'], ['tee', 'thee'], ['kwiz', 'quiz'], ['CAFÉ', 'cafe'],
  ]
  for (const [heard, name] of alike) assert.equal(bySound(heard), bySound(name), `${heard} = ${name}`)
  for (const [one, other] of [['Slack', 'Skype'], ['mail', 'Gmail'], ['Word', 'Excel'], ['Barry', 'Berry']]) assert.notEqual(bySound(one), bySound(other))
  assert.match(bySound('Google Chrome: 2 tabs!'), /^[a-z]+(?: [a-z]+)+$/)
  assert.equal(bySound(' ... '), '')
})

test('likeness goes from 0 to 1', () => {
  for (const [heard, name] of [['gronbrouser', 'Chrome browser'], ['wat sep', 'WhatsApp'], ['Barry', 'Berry Visser'], ['slaak', 'Slack'], ['Superbase', 'Supabase'], ['Clickhub', 'ClickUp'], ['Verzel', 'Vercel'], ['Cloud Code', 'Claude Code']])
    assert.ok(likeness(heard, name) >= 0.8, `${heard}, ${name}: ${likeness(heard, name)}`)
  for (const [heard, name] of [['mail', 'Gmail'], ['berichten', 'Berry Visser'], ['kaart', 'Karin Wolters'], ['Born Hub', 'GitHub Desktop'], ['Nieuwe Tap', 'Notepad'], ['Slack', 'Skype']])
    assert.ok(likeness(heard, name) < 0.78, `${heard}, ${name}: ${likeness(heard, name)}`)
  assert.equal(likeness('slack', 'Slack'), 1)
  for (const empty of ['', '...', null, undefined]) assert.equal(likeness(empty, 'Slack') + likeness('Slack', empty), 0)
  for (const heard of ['x', 'Slack', 'heel lange zin zonder een naam erin']) for (const name of NAMES) assert.ok(likeness(heard, name) >= 0 && likeness(heard, name) <= 1)
})

test('the clear winner', () => {
  const best = (heard, names = NAMES) => bestName(heard, names)?.name ?? null
  for (const [heard, name] of [['Gronbrouser', 'Chrome browser'], ['wat sep', 'WhatsApp'], ['Barry', 'Berry Visser'], ['cloud', 'Claude'], ['Cloud Code', 'Claude Code'], ['klik up', 'ClickUp'], ['zoem', 'Zoom Workplace'], ['one note', 'OneNote']])
    assert.equal(best(heard), name, heard)
  for (const heard of ['Born Hub', 'Nieuwe Tap', 'mail', 'kaart', 'berichten', 'zoek', 'klik op', 'x', '', null]) assert.equal(best(heard), null, String(heard))
  const { score, ahead } = bestName('Gronbrouser', NAMES)
  assert.ok(score >= 0.78 && ahead >= 0.12)
  assert.equal(best('slaak', []), null)
})

test('a name that is spelled right always wins', () => {
  for (const [heard, name] of [['EXCEL', 'Excel'], ['notepad++', 'Notepad++'], ['Notepad.', 'Notepad'], ['node js', 'Node.js'], ['word', 'Word'], ['maps', 'Maps']]) {
    const found = bestName(heard, NAMES)
    assert.deepEqual([found?.name, found?.score], [name, 1], heard)
  }
  assert.equal(bestName('claude', ['Cloud', 'Claude']).name, 'Claude')
  assert.equal(bestName('José', ['Joost', 'Jose']).score, 1)
  assert.equal(bestName('Berry', ['Barry Jansen', 'Berry Visser']).name, 'Berry Visser')
})

test('nothing is chosen when several names fit', () => {
  assert.equal(bestName('Berry', ['Berry Visser', 'Berry Smit']), null)
  assert.equal(bestName('krom', ['Google Chrome', 'Chrome browser']), null)
  assert.equal(bestName('krom', ['Google Chrome', 'Slack']).name, 'Google Chrome')
  assert.deepEqual(misheard('Stuur Barry een bericht', ['Berry Visser', 'Berry Smit']), [])
  // The same person twice on the screen is one person.
  assert.equal(bestName('Barry', ['Berry Visser, vandaag gezien', 'Berry Visser', 'Berry Visser']).name, 'Berry Visser')
})

/** How many of the misheard names come out right, and every hint that should not be there. */
function count(sentences, names) {
  const needless = []
  let right = 0
  for (const [said, name] of sentences)
    for (const hint of misheard(said, names)) {
      if (hint.name === name) right++
      else needless.push(`${said}: ${hint.heard} = ${hint.name}`)
    }
  return { right, needless }
}
const without = (sentences) => sentences.map((said) => [said, null])

test('misheard names in whole sentences', () => {
  assert.ok(MISHEARD.length >= 20 && MISHEARD.length + ORDINARY.length >= 60)
  const { right, needless } = count([...MISHEARD, ...without(ORDINARY)], NAMES)
  assert.ok(right >= MISHEARD.length - 1, `${right} of ${MISHEARD.length}`)
  assert.ok(needless.length <= 1, needless.join('\n'))
})

// Made after the limits were set, with other names. At first sight it had 24 of these 30 right.
const OTHER_NAMES = `Adobe Lightroom, Affinity Designer, Arduino IDE, Asana, Audacity, Autodesk Fusion, Azure Data Studio, Bambu Studio, Basecamp, Bluebeam Revu, Box Drive, Brave, Calendly, Canva, ChatGPT, Citrix Workspace, Claude, Coda,
Corel Painter, Cura, Cyberduck, Datadog, DeepL, Deezer, DocuSign, Dropbox, Eclipse, Exact Online, Excalidraw, Figma, Firefox, Framer, FreeCAD, Ghostwriter, GitKraken, Google Earth Pro, Google Meet, Grammarly, HubSpot, HWMonitor, iCloud,
IntelliJ IDEA, iTunes, Joplin, KiCad, Kodi, Lastpass, Lucidchart, Mailchimp, Make, Mentimeter, Messenger, Microsoft Access, Microsoft Planner, Microsoft Project, Mindmanager, Mollie, Monday, MuseScore, MySQL Workbench, Nextcloud, Nitro PDF,
Obsidian, Odoo, OneNote, Opera, Overwolf, Perplexity, Plex, Postman, Prezi, Process Hacker, PyCharm, QGIS, Qlik Sense, Quizlet, Raycast, Resolume Arena, Rhinoceros 7, Salesforce, Shopify, Sketchup, Smartsheet, Snagit, Sonos, Sublime Text,
Superhuman, SurveyMonkey, Tableau, Teamleader, Things, TikTok, Todoist, Toggl Track, Tidal, Typeform, Unity Hub, Unreal Engine, VirtualBox, Webflow, Webex, Whereby, Wireshark, WordPress, Xero, Yuki, Zapier, Zendesk, Zoho, Zoom,
Alwin Teunissen, Bianca Roos, Coen Verbeek, Diederik Maas, Emiel Claassen, Frouke Jager, Geert Wiersma, Hanneke Bos, Iris Kolk, Jasmijn Peters, Kevin Aalbers, Liesbeth Vink, Michiel Kramer, Nienke Visser, Olivier Smit, Patricia Mol, Ricardo Lopes, Saskia Veldman, Tjeerd Haan, Vincent Schipper`.split(/,\s+/)
const OTHER_MISHEARD = [
  ['Open een nieuw bord in Asaana', 'Asana'], ['Zoek de klant op in hupspot', 'HubSpot'], ['Ga naar Seepjer en pauzeer die stroom', 'Zapier'], ['Open diepel en vertaal deze tekst', 'DeepL'], ['Teken het schema in Loesidtsjart', 'Lucidchart'],
  ['Maak een factuur in Zjuki', 'Yuki'], ['Stuur Coenraad en Koen een bericht', 'Coen Verbeek'], ['Vraag Magiel om de sleutel', 'Michiel Kramer'], ['Bel Saskja terug', 'Saskia Veldman'], ['Schrijf aan Cheerd dat het later wordt', 'Tjeerd Haan'],
  ['Open sjoppifaai en kijk naar de bestellingen', 'Shopify'], ['Zet het in toedoist', 'Todoist'], ['Open web floo', 'Webflow'], ['Laat perpleksitie iets opzoeken', 'Perplexity'], ['Open molly en kijk of er betaald is', 'Mollie'],
  ['Start virtual boks', 'VirtualBox'], ['Open word pres en ga naar berichten', 'WordPress'], ['Kijk in sales fors', 'Salesforce'], ['Open preezi', 'Prezi'], ['Start skets up', 'Sketchup'],
  ['Ga naar pai charm', 'PyCharm'], ['Open taip form', 'Typeform'], ['Zeg tegen Liesbet dat ze gelijk had', 'Liesbeth Vink'], ['Stuur Vinsent de planning', 'Vincent Schipper'], ['Open odo en zoek de order', 'Odoo'],
  ['Open git kraaken', 'GitKraken'], ['Zet muziek op in Diezer', 'Deezer'], ['Open zen desk', 'Zendesk'], ['Open ekzakt online', 'Exact Online'], ['Vraag Geerd hoe het ging', 'Geert Wiersma'],
]
const OTHER_ORDINARY = `Ik wil de achtergrond een andere kleur geven|Zoek op wanneer de winkels vanavond sluiten|Plaats de cursor aan het eind van de zin|Hoeveel mensen wonen er in Rotterdam|Lees voor wat er in het rode vak staat|Zet alle vensters naast elkaar
Maak een nieuwe map met de naam vakantie|Wat was de uitslag van de wedstrijd|Zeg maar dat ik onderweg ben|Vul overal mijn postcode in|Schrijf dat de levering vertraagd is|Is de printer aangesloten|Vergroot de letters op deze pagina
Kies het groene shirt in maat large|Ga naar het vierde hoofdstuk|Welke films draaien er dit weekend|Zoek een fietsenmaker in de buurt|Laat mijn laatste bestelling zien|Voeg een kolom toe voor het totaalbedrag|Zet de lampen in de woonkamer aan
Neem de tekst van de brief over|Kun je controleren of alles klopt|Haal de oude versie van gisteren terug|Leg uit hoe een warmtepomp werkt|Geef de grafiek een duidelijke titel|Knip het eerste stuk van de video af|Wat eten we vanavond
Zoek uit wat een nieuwe accu kost|Druk het contract twee keer af|Mijn moeder is morgen jarig|De wasmachine maakt een raar geluid|Maak een tekening van een olifant|Schuif de afspraak een uur op|Er ligt sneeuw op het dak
Verbeter de fouten in deze brief|Loop de checklist nog een keer door|Pin deze pagina vast aan de taakbalk|Rond de bedragen af op hele euros|Speel de laatste aflevering af|Dat plaatje mag wel wat scherper`.split(/\||\n/)

test('other names than the ones it was tuned on', () => {
  const { right, needless } = count([...OTHER_MISHEARD, ...without(OTHER_ORDINARY)], OTHER_NAMES)
  assert.ok(right >= 0.8 * OTHER_MISHEARD.length, `${right} of ${OTHER_MISHEARD.length}`)
  assert.ok(needless.length <= 2, needless.join('\n'))
})

test('what a hint looks like', () => {
  assert.deepEqual(misheard('Typ in "Cloud Code", dat het klaar is.', NAMES).map(({ heard, name }) => [heard, name]), [['Cloud Code', 'Claude Code']])
  const many = 'Zeg Barry, Marloos, Stephan en Sjoert gedag'
  assert.equal(misheard(many, NAMES).length, 3)
  assert.deepEqual(misheard(many, NAMES, 9).map(({ heard }) => heard), ['Barry', 'Marloos', 'Stephan', 'Sjoert'])
  assert.equal(misheard('slaak, slaak en nog eens slaak', NAMES).length, 1)
  assert.deepEqual(misheard('Open Born Hub', [...NAMES, 'Barn Hub']).map(({ name }) => name), ['Barn Hub'])
  assert.deepEqual(misheard('Open Born Hub', [...NAMES, 'Born Hub']), [])
  // A name is not put together across a comma.
  assert.deepEqual(misheard('Ik zeg wat, sep', ['WhatsApp']), [])
  for (const nothing of ['', '...', null, undefined]) assert.deepEqual(misheard(nothing, NAMES), [])
  assert.deepEqual(misheard('Open slaak', []), [])
})

test('ordinary words are never a misheard name', () => {
  const close = ['Gmail', 'Mael', 'Kaert', 'Beritje', 'Oppen', 'Zoeck', 'Knob', 'Clique', 'Plack']
  for (const said of ['mail', 'mailtje', 'kaart', 'kaarten', 'berichten', 'berichtje', 'open', 'zoek', 'knoppen', 'klik', 'plakken', 'praten', 'brieven', 'click', 'search'])
    assert.deepEqual(misheard(`Dan ${said} hier`, close), [], said)
})

test('fast enough to run on every sentence', () => {
  const names = NAMES.slice(-200)
  const said = 'Open slaak en zoek het bericht van Barry over de factuur en zet daarna de link in Superbase of Clickhub'
  assert.equal(said.split(' ').length, 20)
  const times = Array.from({ length: 15 }, () => {
    const start = performance.now()
    misheard(said, names)
    return performance.now() - start
  })
  assert.ok(Math.min(...times) < 15, `${Math.min(...times)} ms`)
})
