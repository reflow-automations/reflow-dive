// Run with: node --test tests/
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as dutch from '../src/dutch.mjs'
import { grants as grantsNow } from '../src/dutch.mjs'

import { approves, meansGo } from '../src/words.mjs'

test('a Dutch or English yes is a yes', () => {
  for (const yes of ['Ja.', 'Ja, doe maar.', 'Doe maar', 'Oké, stuur maar', 'Verstuur het', 'Akkoord', 'Prima', 'Is goed', 'Ga je gang.', 'Ja, verstuur dat bericht maar.', 'Yes', 'Send it', 'Goed', 'Oke dan', 'Zeker', 'Doe het maar', 'Ja, ga maar door.', 'Druk maar oké', 'Ja accepteer maar', 'Ja, ga verder'])
    assert.ok(approves(yes), yes)
})

test('doubt, a no, a change or a question is never a yes', () => {
  for (const no of ['Nee', 'Niet doen', 'Ja, maar', 'Ja, maar verander de datum', 'Doe maar niet', 'Stuur het naar Bob', 'Wacht even', 'Is dat goed?', 'Is het goed', 'Nee, stuur dat niet', 'Doe het maar niet', "Don't send it", 'Verstuur het morgen', 'Mag dat wel', 'Wat', 'Doe maar eerst iets anders', 'Wat wil je versturen?', 'Wil je dit versturen?', 'Kan je dat bevestigen?', 'Wat wil je versturen', 'Ja, wat is dit?', 'Nou ja', 'What will you send?', 'Toch niet', 'Niet versturen', 'Oke nee', 'Top!', 'Mooi.', 'Klopt.', 'Goed, en dan nu dit.', 'Best', 'Ga door naar de volgende pagina', 'Accepteer niet', 'Ja, ga maar naar huis'])
    assert.ok(!approves(no), no)
})

test('he says himself that OK has to be pressed', () => {
  for (const [text, name] of [['Klik op OK.', 'OK'], ['Los de puzzel op en druk steeds op oké', 'OK'], ['Klik daar maar op ja', 'Ja']]) assert.ok(dutch.tellsToPress(text, name), text)
  for (const [text, name] of [['Klik niet op OK', 'OK'], ['Klik op OK', 'Verwijderen'], ['Oké, open Slack', 'OK'], ['Klik op annuleren', 'OK'], ['Klik op ja', 'OK']]) assert.ok(!dutch.tellsToPress(text, name), text)
})

test('stop and go on, in Dutch', () => {
  for (const stop of ['Stop', 'Stop maar.', 'Wacht even', 'Pauze', 'Oké, stop nu', 'Hou op', 'Laat maar', 'Vergeet het maar', 'Vergeet het', 'Nee, stop!']) assert.ok(dutch.isDutchStop(stop), stop)
  for (const other of ['Stop de muziek in Spotify', 'Wacht op het scherm en klik dan', 'Open Slack', 'Laat maar zien wat daar staat', 'Vergeet het wachtwoord niet']) assert.ok(!dutch.isDutchStop(other), other)
  for (const go of ['Ga door', 'Ga maar verder.', 'Oké, ga door', 'Hervat', 'Go']) assert.ok(meansGo(go), go)
  for (const other of ['Ga naar Slack', 'Ga door naar de volgende pagina']) assert.ok(!meansGo(other), other)
})

test('what the model hears in silence is dropped', () => {
  for (const noise of ['Ondertitels ingediend door de Amara.org gemeenschap', 'Bedankt voor het kijken!', 'TV GELDERLAND 2021', '...', '']) assert.ok(dutch.isNoise(noise), noise)
  for (const real of ['Open Slack', 'Ja.', 'Zet de ondertiteling aan']) assert.ok(!dutch.isNoise(real), real)
})

test('a no is a no, and not much else is', () => {
  for (const no of ['Nee', 'Nee.', 'Nee, niet doen', 'Niet doen', 'Niet versturen', 'No', 'Toch niet', 'Oke, nee', 'Doe maar niet', "Don't", 'Annuleren', 'Laat maar']) assert.ok(dutch.meansNo(no), no)
  for (const other of ['Ja', 'Notitie maken', 'Niets vergeten', 'Nog een keer', 'Neem een screenshot', 'Open Notepad', 'Noteer dit']) assert.ok(!dutch.meansNo(other), other)
})

test('a no with a new command in it is not only a no', () => {
  for (const no of ['Nee', 'Nee, niet doen', 'Nee dank je', "Don't send it", 'Nee nee', 'Doe maar niet']) assert.ok(dutch.onlyNo(no), no)
  for (const more of ['Nee, klik op annuleren', 'Nee open Slack']) assert.ok(!dutch.onlyNo(more), more)
})

test('stop said more than once is still stop', async () => {
  const { isDutchStop } = await import('../src/dutch.mjs')
  for (const said of ['Stop. Stop.', 'Stop, stop!', 'Stop stop stop', 'Wacht, stop.', 'Genoeg, stop maar.']) assert.ok(isDutchStop(said), said)
  for (const said of ['Stop de muziek.', 'Wacht op Jan.', 'Stop, open Slack.', 'Annuleer de afspraak.']) assert.ok(!isDutchStop(said), said)
})

test('a correction breaks off what runs now', () => {
  const wrong = ['Nee', 'Nee, die andere', 'Nee, ik bedoel Berry', 'Niet die!', 'Die andere', 'Stop, niet versturen', 'Wacht, ik bedoel Berry Visser', 'Ik bedoel Slack', 'Fout', 'Verkeerde chat', 'Dat bedoel ik niet', 'Oh nee, sorry, de andere', 'Toch niet', 'Niet Slack maar Discord', 'Wacht, nee', 'Sorry, ik bedoel het andere scherm', 'No, the other one']
  for (const said of wrong) assert.ok(dutch.corrects(said), said)
  const other = ['Neem een screenshot', 'Stop de muziek', 'Wacht tot hij klaar is', 'Open Slack', 'Neerzetten', 'Niets', 'Ook de andere tabbladen sluiten', 'Notitie maken', 'Foutmelding lezen', 'Klik op die andere knop', 'Ja', 'Is dat fout?', 'Nieuw tabblad', 'Dat is goed', 'Stuur Jan dat ik niet kom', 'Zo is het goed', 'Wacht op het scherm en klik dan']
  for (const said of other) assert.ok(!dutch.corrects(said), said)
  for (const said of ['Nee', 'Niet die!', 'Fout.', 'Dat bedoel ik niet', 'Oh nee, sorry', 'Verkeerde chat']) assert.ok(dutch.onlyWrong(said), said)
  for (const said of ['Nee, die andere', 'Nee, ik bedoel Berry', 'Niet Slack maar Discord', 'Die andere', 'Stop, niet versturen']) assert.ok(!dutch.onlyWrong(said), said)
})

test('after "typ" the next words are the text, whatever they are', () => {
  for (const said of ['Typ', 'Typ maar', 'Schrijf in Slack', 'Stuur aan Berry', 'Zet neer']) assert.ok(dutch.waitsForText(said), said)
  for (const said of ['Typ hallo', 'Open Slack', 'Stuur Berry dat ik later ben', 'Schrijf een mail aan Jan over de factuur']) assert.ok(!dutch.waitsForText(said), said)
})

test('"dat ging fout" is a report, and not a correction with a new command in it', () => {
  for (const said of ['Dat ging fout.', 'Nee, dat ging mis', 'Dat ging niet goed', 'Meld een fout', 'Dat deed je verkeerd']) assert.ok(dutch.reports(said), said)
  for (const said of ['Fout', 'Dat is fout', 'Open de foutmelding', 'Dat ging fout, open Slack', 'Wat ging er fout?']) assert.ok(!dutch.reports(said), said)
})

test('a half sentence waits for the rest, a whole one does not', () => {
  const half = ['Stuur Berry een berichtje', 'Open Slack en', 'Ga naar', 'Klik op de', 'Stuur Berry dat', 'Typ in Slack', 'Antwoord', 'Maak een nieuwe notitie en dan', 'Zoek op het', 'Stuur Jan een mail', 'App Berry', 'Open mijn gesprek met', 'Zet de tekst naar']
  for (const said of half) assert.ok(dutch.halfSentence(said), said)
  const whole = ['Stuur maar', 'Verstuur het', 'Doe dat', 'Open dat', 'Zet het geluid aan', 'Ga door', 'Open Slack', 'Klik op die', 'Ja', 'Nee', 'Doe maar', 'Lees dat', 'Stuur Berry dat ik later ben', 'Wat is dat', 'Sluit hem af', 'Lees voor', 'Wat heeft Berry geappt?', 'Stuur dat', 'Stop', 'Scroll naar beneden', 'Maak hem groter', 'Vernieuw de pagina', 'Stuur het door']
  for (const said of whole) assert.ok(!dutch.halfSentence(said), said)
})

test('the many ways to say yes', () => {
  for (const yes of ['Ja graag', 'Graag', 'Ja hoor, doe maar', 'Ja, klopt', 'Ja precies', 'Ja, alsjeblieft', 'Ja, verwijder maar', 'Ja, verzenden maar', 'Ja, sluit maar af', 'Yes, doe maar', 'Ja absoluut', 'Zeker weten', 'Ja hoor', 'Ja, dat klopt', 'Prima, doe maar', 'Ja doe maar', 'Ja, afsluiten', 'Ja, wis maar', 'Is goed, doe maar', 'Ja ja']) assert.ok(approves(yes), yes)
  for (const no of ['Ja, maar verander de datum', 'Klopt', 'Klopt dat', 'Verwijder maar', 'Verwijderen', 'Ja, verwijder niet', 'Ja maar niet verzenden', 'Precies', 'Sluit maar af', 'Alsjeblieft', 'Verwijder Jan', 'Klik op annuleren', 'Ja en verander de datum', 'Wis het niet', 'Hoor je mij', 'Weten we dat zeker?', 'Ja, stuur het naar Bob', 'Niet verwijderen']) assert.ok(!approves(no), no)
  for (const said of ['Ja lekker', 'Ja tof', 'Ja, die knop']) assert.ok(!approves(said) && dutch.nearlyYes(said), said)
  for (const said of ['Ja, maar eerst de datum', 'Ja en stuur het naar Jan', 'Open Slack', 'Nee']) assert.ok(!dutch.nearlyYes(said), said)
})

test('every way to say that it has to stop', () => {
  for (const stop of ['Stop Claude', 'He stop', 'H\u00e9, stop!', 'Stop nou', 'Stop joh', 'Stop maar hoor', 'Wacht even hoor', 'Stop meteen', 'Stop alles', 'Laat maar zitten', 'Hou maar op', 'Hou er mee op', 'Ophouden', 'Vergeet het maar']) assert.ok(dutch.isDutchStop(stop), stop)
  for (const wrong of ['Niet doen!', 'Doe maar niet', 'Niet versturen!', 'Niet klikken', 'Die niet!']) assert.ok(dutch.corrects(wrong) || (dutch.meansNo(wrong) && dutch.onlyNo(wrong)), wrong)
  for (const other of ['Stop de muziek', 'Stop de server', 'Wacht tot hij klaar is', 'Laat maar zien', 'Hou de knop vast', 'Dankjewel', 'Doe het licht aan', 'Alles stoppen in Spotify']) assert.ok(!dutch.isDutchStop(other) && !dutch.corrects(other) && !(dutch.meansNo(other) && dutch.onlyNo(other)), other)
  assert.ok(dutch.onlyPause('Pauzeer') && dutch.onlyPause('Pauze even') && !dutch.onlyPause('Pauzeer de video') && !dutch.onlyPause('Stop'))
})

test('a whole command about "dit" does not wait for a text', () => {
  for (const said of ['Stuur dit naar Berry', 'Zet dit op mijn andere scherm', 'Zet dit op scherm 2', 'Zet dit in mijn agenda', 'Zet op pauze', 'Schrijf dit in het Engels', 'Mail openen', 'Mail verwijderen', 'App afsluiten', 'Stuur Berry hallo', 'Stuur Jan akkoord', 'Antwoord ja', 'Vertel verder', 'Draai het om', 'Ga naar scherm \u00e9\u00e9n', 'Nog \u00e9\u00e9n']) {
    assert.ok(!dutch.waitsForText(said), said)
    assert.ok(!dutch.halfSentence(said), said)
  }
  for (const said of ['Stuur een berichtje naar Berry', 'Stuur een appje naar Sanne', 'Stuur een mail aan Jan', 'Kun je Berry een berichtje sturen', 'Stuur hem een berichtje', 'Stuur Berry een berichtje', 'Stuur Berry', 'Typ in Claude Code']) assert.ok(dutch.halfSentence(said) && dutch.waitsForText(said), said)
  for (const said of ['Klik op', 'Druk op de']) assert.ok(dutch.halfSentence(said), said)
})

test('subtitles can be a command', () => {
  for (const said of ['Ondertiteling aan', 'Ondertiteling uit']) assert.ok(!dutch.isNoise(said), said)
  for (const said of ['Ondertiteling', 'Ondertiteld door de Amara.org gemeenschap', 'Ondertiteling door', 'Ondertitels']) assert.ok(dutch.isNoise(said), said)
})

test('permission in his own words, and nothing that looks like it', () => {
  for (const said of ['Ja, omdat ik aan het praten was, kon ik niet toestemming geven, maar je hebt toestemming.', 'Je hebt toestemming', 'Ik geef je toestemming', 'Dat mag gewoon', 'Dat mag je doen']) assert.ok(grantsNow(said), said)
  for (const said of ['Je hebt geen toestemming', 'Dat mag niet', 'Heb je toestemming?', 'Mag dat?', 'Zoek de toestemming van de gemeente', 'Je hebt toestemming niet nodig']) assert.ok(!grantsNow(said), said)
})

test('starting the program again, or closing it', () => {
  for (const text of ['Start jezelf opnieuw op.', 'Kan jij jezelf opnieuw opstarten?', 'Herstart Reflow Dive', 'Start Reflow Dive even opnieuw', 'Kun je jezelf herstarten?']) assert.equal(dutch.aboutItself(text), 'again', text)
  for (const text of ['Sluit jezelf af', 'Kan jij jezelf afsluiten?', 'Sluit Reflow Dive af.']) assert.equal(dutch.aboutItself(text), 'quit', text)
  for (const text of ['Start Slack opnieuw', 'Sluit het venster', 'Start de video opnieuw', 'Herstart de pc']) assert.equal(dutch.aboutItself(text), null, text)
})

test('a stop with more words around it, while something runs', () => {
  for (const text of ['Oké, stop maar met de puzzel. Ik zie al dat het je prima lukt.', 'Stop ermee', 'Nee stop daar maar mee', 'Hou op met tekenen', 'Je mag stoppen met de puzzel']) assert.ok(dutch.stopsJob(text), text)
  for (const text of ['Stop de muziek', 'Stop met tekenen en open Slack', 'Zet de bus bij de stop', 'Moet ik stoppen met de puzzel?', 'Ga door met de puzzel']) assert.ok(!dutch.stopsJob(text), text)
})

test('a stop with a remark behind it stops the job', () => {
  for (const text of ['Ja, stop maar, ik ben tevreden.', 'Ja stop maar, ik ben tevreden.', 'Stop maar. Het is goed zo.', 'Oké, stop nu, het is genoeg zo']) assert.equal(dutch.stopsJob(text), true, text)
  for (const text of ['Stop de muziek', 'Stop maar niet', 'Nee, stop niet', 'Stop, open Slack', 'Stop maar, ga eerst naar de mail', 'Stop, niet versturen', 'Stop maar, is dat goed?', 'Stop met luisteren en open Slack', 'Stop, die andere Berry.', 'Stop, het moet vrijdag zijn', 'Stop, links', 'Stop, start Spotify', 'Stop. Het bedrag moet 250 zijn.']) assert.equal(dutch.stopsJob(text), false, text)
})

test('a remark asks for nothing', () => {
  for (const text of ['Oké, duidelijk.', 'Ehm...', 'Oh ja, goed punt.'.replace('ja, ', ''), 'Top.', 'Ah, netjes.']) assert.equal(dutch.isRemark(text), true, text)
  for (const text of ['Ja.', 'Oké, open Slack', 'Duidelijk?', 'Goed', 'Nee', 'Mooi weer vandaag', 'Prima']) assert.equal(dutch.isRemark(text), false, text)
})
