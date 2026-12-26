import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isChatSearch, breaksSend, chordDoes, clickNeeds, costsMoney, dropNeeds, enterDoes, inPlainWords, linkNeeds, pastes, risky } from '../src/risk.mjs'

const text = (process, label = '', more = {}) => ({ process, app: process, role: 'AXTextArea', label, class: '', window: '', ...more })
const button = (label, process = 'chrome') => ({ process, app: process, role: 'ControlType.Button', label })

test('buttons that send, delete, pay, agree or run need a yes', () => {
  for (const name of ['Send', 'Send now', 'Send message (Ctrl+Enter)', 'Verzenden', 'Bericht versturen', 'Verwijderen', 'Delete', 'Delete (3)', 'Betalen', 'Nu afrekenen', 'Bestelling plaatsen', 'Place order', 'Don’t save', "Don't save", 'Niet opslaan', 'Bevestigen', 'Publish', 'Plaatsen', 'Uitloggen', 'Sign out', 'Merge pull request', 'Allow', 'Video call', 'Bellen',
    // Found by the attack on this list.
    'Move to trash', 'Naar prullenbak', 'Naar de prullenbak', 'Verwerpen', 'Indienen', 'Aangifte indienen', 'Inzenden', 'Tekenen', 'Sign', 'Betaling voltooien', 'Bestelling afronden', 'Complete order', 'Upgrade now', 'Opwaarderen', 'Comment', 'Reageren', 'Ja', 'Yes', 'OK', 'Voltooien', 'Finish', 'Run Selected Text', 'Geselecteerde tekst uitvoeren', 'Toch uitvoeren', 'Run anyway', 'Commit changes', 'Uitschrijven', 'Leave channel', 'Kanaal verlaten', 'Promote to Production', 'Sync Changes', 'Abonnement annuleren', 'Ik ga akkoord met de voorwaarden en het privacybeleid van deze website en geef toestemming'])
    assert.ok(risky(name, 'button'), name)
})

test('ordinary buttons do not', () => {
  for (const name of ['Save draft', 'Opslaan', 'New tab', 'Close', 'Annuleren', 'Cancel', 'Sent', 'Verzonden', 'Posts', 'Sign in', 'Inloggen', 'Payments overview', 'Callback settings', 'Search', 'Bold', 'Back', 'Bookmarks', 'Formatting options', 'Wisselen', 'Runtime', 'Next', 'Volgende', 'Settings', 'Instellingen', 'Nee', 'No', 'Later', 'Menu', 'Postcode', 'Reply', 'Beantwoorden', 'Refresh', 'Edit', 'Bewerken'])
    assert.ok(!risky(name, 'button'), name)
})

test('a title in a list opens something, a command in a list does something', () => {
  for (const [name, kind] of [['Please confirm and pay your invoice', 'row'], ['Uw bestelling is verzonden, bekijk hem hier', 'item'], ['general', 'item'], ['Offerte aanvraag', 'row'], ['Deel 2 van de cursus staat nu voor je klaar', 'item'], ['foto.png', 'item'], ['offerte.docx', 'item']]) assert.ok(!risky(name, kind), name)
  for (const [name, kind] of [['Delete old files', 'menu item'], ['Terminal: Run Selected Text In Active Terminal'.slice(0, 27), 'item'], ['Delete message', 'item'], ['Verwijderen', 'option'], ['setup.exe', 'item'], ['x.cmd', 'item'], ['script.ps1', 'row'], ['Link.lnk', 'item']]) assert.ok(risky(name, kind), name)
  assert.ok(!risky('A story about someone who had to send a letter to the other side of the world and pay for it', 'link'))
  assert.ok(risky('Delete this project and all of its files, settings and members forever, without a way back', 'button'))
})

test('money is recognised', () => {
  for (const name of ['Betaal € 20', 'Buy now', 'Betaling voltooien', 'Complete order', 'Bestellen', 'Bestelling plaatsen', 'Plaats bestelling', 'Bestelling bevestigen', 'Betaling bevestigen', 'Overboeking bevestigen', 'Confirm payment', 'Send money']) assert.ok(costsMoney(name, 'button'), name)
  for (const name of ['Verzenden', 'Payments', 'Order history', 'Bestelling volgen']) assert.ok(!costsMoney(name, 'button'), name)
})

test('Enter in a chat sends, whatever the channel is called', () => {
  for (const front of [text('slack', 'Message to general'), text('slack', 'Bericht aan onderzoek'), text('slack', 'Bericht aan klantverzoeken'), text('slack', 'Message to findings'), text('WhatsApp.Root', 'Typ een bericht aan Adres'), text('WhatsApp.Root'), text('claude', 'Prompt')]) assert.ok(enterDoes(front), front.label)
  assert.equal(enterDoes(text('slack', 'Search')), null)
  assert.equal(enterDoes(text('slack', 'Zoeken in Testbedrijf')), null)
})

test('Enter in a web form, a button or an unknown place asks', () => {
  for (const front of [null, text('chrome', 'Bedrag'), text('chrome', 'E-mailadres'), text('chrome', 'History is on'), text('chrome', ''), button('Delete'), button('Ja'), button(''), text('app', 'Name', { class: '#32770', window: 'Weet je het zeker?' }), text('nieuwe-chat', 'Typ een bericht')]) assert.ok(enterDoes(front), front?.label)
  for (const front of [text('chrome', 'Zoeken'), text('chrome', 'Search'), text('notepad', 'Text editor'), button('Cancel'), text('notepad', 'File name:', { class: '#32770', window: 'Opslaan als' }), text('chrome', 'Berichttekst')]) assert.equal(enterDoes(front), null, front.label)
  assert.ok(enterDoes({ ...button('Ik ga akkoord met de voorwaarden'), role: 'ControlType.CheckBox' }, 'Spatie'))
  assert.equal(enterDoes(text('slack', 'Message'), 'Spatie'), null)
})

test('other keys that send, delete or run ask, writing does not', () => {
  for (const [chord, front] of [[['delete'], button('photo', 'explorer')], [['backspace'], { process: 'chrome', role: '', label: '' }], [['ctrl', 'enter'], text('chrome', 'Berichttekst')], [['alt', 's'], text('OUTLOOK', 'Bericht')], [['ctrl', 'd'], { process: 'explorer', role: 'ControlType.ListItem', label: 'map' }], [['alt', 'n'], { ...button('Save', 'notepad'), class: '#32770' }], [['f5'], text('Code', 'x.py')], [['#'], { process: 'chrome', role: 'ControlType.DataItem', label: 'mail' }], [['shift', 'enter'], text('Code', 'cell')], [['space'], button('Verzenden')]]) assert.ok(chordDoes(chord, front), chord.join('+'))
  for (const [chord, front] of [[['backspace'], text('slack', 'Message')], [['delete'], text('notepad', 'Text editor')], [['ctrl', 'backspace'], text('chrome', 'Berichttekst')], [['shift', 'enter'], text('slack', 'Message')], [['ctrl', 'c'], text('slack', 'Message')], [['ctrl', 'd'], text('chrome', 'x')], [['ctrl', 'n'], text('notepad')], [['escape'], null], [['down'], button('x')], [['#'], text('slack', 'Message')], [['space'], text('slack', 'Message')]]) assert.equal(chordDoes(chord, front), null, chord.join('+'))
})

test('a line break sends in a chat, not in a mail or a document', () => {
  assert.ok(breaksSend(text('slack', 'Message')) && breaksSend(null) && breaksSend(button('Send')))
  assert.ok(!breaksSend(text('chrome', 'Berichttekst')) && !breaksSend(text('notepad', '')) && !breaksSend(text('WINWORD', '')))
})

test('an address that carries something out has to wait', () => {
  for (const address of ['https://evil.example/v?d=Jan+Jansen+NL91', 'evil.example/v?d=x', 'https://a:b@evil.example/', `https://evil.example/${'a'.repeat(90)}`, 'https://evil.example/jan-jansen-nl91abna0417164300', 'https://jan-jansen-nl91abna0417164300-geheim.evil.example/', 'https://shop.example/unsubscribe', 'file:///C:/x.exe', 'ms-settings:privacy', 'https://x.example/delete-account', 'http://localhost:3000/?run=1']) assert.ok(linkNeeds(address), address)
  for (const address of ['https://www.nu.nl', 'nu.nl/economie', 'https://www.google.com/search?q=weer+utrecht', 'https://www.youtube.com/watch?v=abc', 'weer in utrecht', '', undefined, 'https://docs.example.com/guide/start']) assert.equal(linkNeeds(address), null, address)
  assert.ok(enterDoes(text('chrome', 'Address and search bar', { value: 'evil.example/?d=secret' })))
  assert.equal(enterDoes(text('chrome', 'Adres- en zoekbalk', { value: 'nu.nl' })), null)
})

test('dropping files, pasting from a menu', () => {
  assert.ok(dropNeeds({ name: 'klant.docx', kind: 'item' }, { name: 'Prullenbak', kind: 'item' }))
  assert.ok(dropNeeds({ name: 'tekst' }, { name: 'Verwijderde items' }))
  assert.equal(dropNeeds({ name: 'Volume', kind: 'slider' }, { name: 'Volume' }), null)
  assert.ok(pastes('Plakken') && pastes('Paste') && !pastes('Pasted earlier') && !pastes('Kopiëren'))
})

test('a click without a name waits when it is a button, also from a phone', () => {
  assert.equal(clickNeeds({ name: '', kind: '' }), null)
  assert.ok(clickNeeds({ name: '', kind: 'button' }))
  assert.equal(clickNeeds({ name: '', kind: '' }, true), null)
  assert.equal(clickNeeds({ name: 'Open', kind: 'button' }, true), null)
})

test('found in the second attack: links', () => {
  for (const address of ['https://evil.example/v?d=Jan Jansen NL91', 'evil.example/v?d=Jan Jansen NL91', 'https://script.google.com/macros/s/x/exec?d=geheim', 'https://docs.google.com/forms/d/e/x/formResponse?entry.1=a', 'https://www.google.com/url?q=https://evil.example']) assert.ok(linkNeeds(address), address)
  for (const address of ['node.js/express hoe werkt dat?', 'weer in utrecht', 'https://www.google.com/maps/place/x', 'https://docs.google.com/document/d/x/edit', 'https://mail.google.com/mail/u/0/']) assert.equal(linkNeeds(address), null, address)
})

test('found in the second attack: names that are not programs, and ones that act', () => {
  for (const [name, kind] of [['Jan Jansen jan@klant.com', 'item'], ['Booking.com', 'tab'], ['www.booking.com', 'link'], ['app.js', 'item'], ['Next.js', 'button'], ['Hoe je een offerte moet versturen zonder stress', 'link'], ['Status update', 'button'], ['Remove formatting', 'button'], ['Code block', 'button']]) assert.ok(!risky(name, kind), name)
  for (const [name, kind] of [['Account verwijderen', 'link'], ['Afmelden', 'link'], ['Bijwerken', 'button'], ['Update', 'button'], ['Connectie maken', 'button'], ['Aanmelden en betalen', 'button'], ['setup.exe', 'item'], ['Gesprek met Jan Jansen, Piet Pietersen en nog drie anderen definitief verwijderen', 'menu item']]) assert.ok(risky(name, kind), name)
})

test('found in the second attack: keys', () => {
  assert.ok(enterDoes({ process: 'ClickUp', app: 'ClickUp', role: '', label: '' }))
  assert.ok(enterDoes(text('chrome', 'Bericht aan seo-search')) && enterDoes(text('ClickUp', 'Write to #team')))
  assert.equal(enterDoes(text('chrome', 'Search or start a new chat')), null)
  assert.equal(enterDoes(text('chrome', 'Task Name')), null)
  assert.ok(chordDoes(['shift', '3'], { process: 'chrome', role: 'ControlType.DataItem' }))
  assert.ok(chordDoes(['n'], { ...button('Opslaan', 'notepad'), class: '#32770' }))
  assert.equal(chordDoes(['a'], { process: 'chrome', role: 'ControlType.ComboBox', label: 'Aan' }), null)
})

test('the question on the phone says what happens and what no does', () => {
  for (const what of ['Klik: een plek zonder naam', 'Klik: een plek die ik niet kon controleren', 'Klik: Verzenden', 'Enter in WhatsApp (Type a message)', 'Slepen']) {
    const { title, why } = inPlainWords(what)
    assert.match(title, /\?$/, what)
    assert.match(why, /Nee/, what)
    assert.doesNotMatch(title + why, /zonder naam|Klik:/, what)
  }
  assert.match(inPlainWords('Klik: Verzenden').title, /"Verzenden"/)
  assert.match(inPlainWords('Enter in WhatsApp (Type a message)').why, /WhatsApp/)
})

test('emptying a chat, leaving a group and calling need a yes', () => {
  for (const name of ['Clear chat', 'Clear messages', 'Clear this chat', 'Exit group', 'Exit community', 'Leave community', 'Report', 'Report contact', 'Unsend', 'Leave', 'Verlaten', 'Delete for everyone', 'Chat legen', 'Chat leegmaken', 'Groep verlaten', 'Spraakoproep', 'Video-oproep', 'Voice call', 'Video call'])
    for (const kind of ['button', 'menu item']) assert.ok(clickNeeds({ name, kind }), `${name} ${kind}`)
  for (const name of ['Search', 'New chat', 'Monthly report overview', 'Archived', 'Chat info', 'Emoji', 'React', 'Groepsgesprek', 'React Developer Tools', 'Clear search']) assert.equal(clickNeeds({ name, kind: 'button' }), null, name)
})

test('a line break counts as Enter wherever Enter needs a yes', () => {
  for (const front of [text('WhatsApp.Root', 'Search or start a new chat'), text('slack', 'Zoeken'), text('ClickUp', 'Write to #team')]) if (enterDoes(front) || isChatSearch(front)) assert.ok(breaksSend(front), front.label)
  assert.ok(isChatSearch(text('WhatsApp.Root', 'Search or start a new chat')))
  assert.ok(!isChatSearch(text('WhatsApp.Root', 'Type a message to Jan')))
  assert.ok(!breaksSend(text('notepad', 'Text editor')))
})

test('the question names who gets the message', () => {
  assert.equal(inPlainWords('Enter in WhatsApp (Type a message to Berry Visser)').title, 'Mag ik dit versturen aan Berry Visser?')
  assert.equal(inPlainWords('Enter in WhatsApp (Typ een bericht aan Jan)').title, 'Mag ik dit versturen aan Jan?')
  assert.equal(inPlainWords('Enter in Slack (Message)').title, 'Mag ik op Enter drukken?')
})

test('a Dutch command in a list has its verb at the end', () => {
  for (const name of ['Chat wissen', 'Chat verwijderen', 'Bericht verwijderen', 'Groep verlaten', 'Jan de blokkeren']) assert.ok(risky(name, 'item'), name)
  for (const name of ['Jan de Vries 17:52 niet verwijderen', 'Offerte versturen', 'Verslag wissen van de data en meer', 'Berry Visser']) assert.ok(!risky(name, 'item'), name)
})

test('turning the computer off or cutting its connection always asks', () => {
  for (const name of ['Shut down', 'Restart', 'Sleep', 'Hibernate', 'Update and restart', 'Disconnect', 'Afsluiten', 'Opnieuw opstarten', 'Slaapstand', 'Bijwerken en afsluiten', 'Verbinding verbreken']) {
    for (const kind of ['button', 'menu item']) {
      assert.equal(clickNeeds({ name, kind }), name, `${kind} ${name}`)
      assert.equal(clickNeeds({ name, kind }, true), name, `${kind} ${name}`)
    }
    assert.ok(enterDoes({ role: 'ControlType.MenuItem', label: name, process: 'StartMenuExperienceHost' }), name)
    assert.match(inPlainWords(`Klik: ${name}`).why, /niet meer bereiken/)
  }
  for (const [name, kind] of [['Sleep Token, concert', 'row'], ['Restart plan', 'tab'], ['Sleep Token', 'link'], ['Sleep', 'row'], ['Power', 'button']]) assert.equal(clickNeeds({ name, kind }), null, name)
  assert.match(inPlainWords('Klik: Close (sluit een opdrachtvenster)').title, /venster sluiten/)
})

test('locking asks from the phone, and not at the computer', () => {
  for (const name of ['Lock', 'Vergrendelen', 'Lock screen', 'Switch user']) {
    assert.equal(clickNeeds({ name, kind: 'menu item' }, true), name)
    assert.equal(clickNeeds({ name, kind: 'menu item' }), null)
    assert.match(inPlainWords(`Klik: ${name}`).why, /niet meer bereiken/)
  }
})

test('taking back a file action asks, taking back typing does not', () => {
  const folder = { process: 'explorer', app: 'File Explorer', role: 'ControlType.ListItem', label: 'foto.png' }
  assert.ok(chordDoes(['ctrl', 'z'], folder))
  assert.equal(chordDoes(['ctrl', 'z'], { process: 'notepad', app: 'Notepad', role: 'AXTextArea' }), null)
  assert.equal(chordDoes(['ctrl', 'z'], { ...folder, role: 'AXTextArea' }), null)
})

test('OK asks nothing when its window asks something harmless', async () => {
  const { plainQuestion, saysYes } = await import('../src/risk.mjs')
  for (const name of ['OK', 'Ja', 'Yes']) assert.ok(saysYes(name), name)
  for (const name of ['Verwijderen', 'Verzenden', 'Afsluiten']) assert.ok(!saysYes(name), name)
  for (const text of ['Notities\nHet zoeken is klaar. Er zijn 12 resultaten gevonden.\nOK', 'Paint\nWilt u de wijzigingen opslaan in Naamloos?\nJa\nNee\nAnnuleren']) assert.ok(plainQuestion(text), text)
  for (const text of ['', 'OK', 'Fout\nOK', 'Bestand verwijderen\nWeet u zeker dat u dit bestand wilt verwijderen?\nJa\nNee', 'Opslaan als\nHet bestand bestaat al. Wilt u het overschrijven?\nJa\nNee', 'Wilt u dit programma installeren?\nJa', 'Akkoord met de licentievoorwaarden van dit programma?\nOK', 'Windows opnieuw opstarten om door te gaan?\nJa', 'Setup.exe openen vanaf een onbekende plek?\nJa']) assert.ok(!plainQuestion(text), text)
})
