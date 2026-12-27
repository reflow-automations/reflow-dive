/**
 * What must keep going right in the order of things. Each one runs in a program of its own:
 *   node tests/nabootsing/scenarios.mjs <name> [--laat-zien]
 * All of them went wrong once, or nearly did.
 */
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { bar, button, claude, dive, hand, motor, phone, phoneOn, print, quiet, screen, speak, state, talk, until, voice, wait } from './wereld.mjs'

const click = (name) => ({ click_name: { name } })
const LONG = 'Michael vraagt of je vrijdag om half drie kunt bellen over de offerte. Hij wil hem maandag tekenen.'
const WHICH = 'Welke Berry bedoel je: Berry Visser of Berry Jansen van de garage?'

const N8N = 'https://n8n.example.com'
/** A browser in front, and his own list with one site. */
function inBrowser(tabs = []) {
  Object.assign(screen, { process: 'chrome', app: 'Google Chrome', title: 'Nieuws - Google Chrome', items: tabs.map((name, i) => button(name, i, 'tab')) })
  writeFileSync(join(globalThis.FAKE_HOME, '.claude-dive', 'namen.txt'), `n8n = ${N8N}\nBarry = Berry Visser\n`)
  screen.effect = () => void (screen.title = 'Workflows - n8n - Google Chrome')
}

/** A terminal that waits, as Windows Terminal shows it. What is typed comes on its line, and Enter runs it. */
function inTerminal(line = 'PS C:\\Users\\anne>') {
  Object.assign(screen, { process: 'WindowsTerminal', app: 'Terminal', title: 'Windows PowerShell', class: 'CASCADIA_HOSTING_WINDOW_CLASS', terminal: `Windows PowerShell\n\n${line}`, items: [] })
  screen.effect = (name, action) => {
    screen.picture++
    if (action.text) screen.terminal += ` ${action.text}`
    if (action.key) screen.terminal += `\nuitvoer\n${line}`
  }
}
const COMMAND = 'git status'

const scenarios = {
  async 'early: Claude has it in the pause, and the hands wait for the end'() {
    screen.items = [button('Opslaan')]
    let had = 0
    let did = 0
    screen.effect = () => (did ||= Date.now())
    claude.brain = async (words, use) => ((had = Date.now()), await use([click('Opslaan')], 'Klaar.'), 'Klaar.')
    const { last } = await speak(['Bewaar dat bestand nu voor mij'])
    await quiet()
    assert.deepEqual(motor.did, ['click Opslaan'])
    assert.equal(claude.got.length, 1)
    assert.ok(had - last < 450, `Claude had it after ${had - last} ms`)
    assert.ok(did - last > 800, `it was done after ${did - last} ms, before the sentence was surely over`)
  },
  async 'early: he goes on after a breath, and only the whole sentence is done'() {
    screen.items = [button('Een'), button('Twee', 1)]
    const got = []
    claude.brain = async (words, use) => {
      got.push(words)
      await use([click(/tweede/.test(words) ? 'Twee' : 'Een')], 'Klaar.')
      return 'Klaar.'
    }
    await speak(['Pak voor mij dat ding', 390, 'maar dan de tweede'])
    await quiet()
    assert.deepEqual(motor.did, ['click Twee'])
    assert.equal(got.at(-1), 'Pak voor mij dat ding maar dan de tweede')
    assert.equal(got.length, 2)
    assert.ok(!bar.includes('Gestopt. Wat wel?'))
    assert.equal(state().interrupted, false)
  },
  async 'early: the large listener heard something else, so that is what is done'() {
    screen.items = [button('Een'), button('Twee', 1)]
    claude.brain = async (words, use) => (await use([click(/Berry/.test(words) ? 'Twee' : 'Een')], 'Klaar.'), 'Klaar.')
    await speak(['Zoek voor mij het gesprek met Berry'], { quick: (text) => text.replace('Berry', 'Barrie') })
    await quiet()
    assert.deepEqual(motor.did, ['click Twee'])
  },
  async 'early: capitals and points make no difference'() {
    screen.items = [button('Een')]
    claude.brain = async (words, use) => (await use([click('Een')], 'Klaar.'), 'Klaar.')
    await speak(['Doe dat ene ding voor mij.'], { quick: () => 'doe dat ene ding, voor mij' })
    await quiet()
    assert.equal(claude.got.length, 1)
    assert.deepEqual(motor.did, ['click Een'])
  },
  async 'early: an answer to half a sentence is never shown'() {
    phoneOn()
    claude.brain = async (words) => (/voor morgen/.test(words) ? 'Klaar.' : 'Welke afspraak bedoel je?')
    await speak(['Zet mijn afspraak even klaar', 420, 'voor morgen om tien uur'])
    await quiet()
    assert.equal(claude.got.length, 2)
    assert.ok(!bar.some((text) => /Welke afspraak/.test(text)), 'it was in the bar')
    assert.doesNotMatch(phone.reply, /Welke afspraak/)
    assert.equal(state().lastReply, 'Klaar.')
  },
  async 'early: a yes, a no, a stop and what the program does itself never go to Claude early'() {
    dive.lookNames()
    await wait(60)
    for (const text of ['Ja, doe maar.', 'Nee, niet doen.', 'Stop maar even.', 'Open Slack', 'Scroll naar beneden.', 'Zet de bypass aan.', 'Start jezelf opnieuw.', 'Koppel mijn telefoon.', 'Dat ging fout.', 'Nee, ik bedoel de andere.', 'Stuur Berry een berichtje', 'Ga naar de', 'Onthoud dat Barry Berry Visser is.', 'Hoeveel usage heb je gebruikt?', 'Typ', 'Ga door met werken en...', 'Je hebt toestemming.']) assert.equal(dive.plainForClaude(text), false, text)
    for (const text of ['Zoek het gesprek met Berry op.', 'Teken een huis met een boom.', 'Wat staat er in die mail?']) assert.equal(dive.plainForClaude(text), true, text)
  },
  async 'early: not while something runs, or while a question is open'() {
    screen.items = [button('Een')]
    let go
    claude.brain = async () => (await new Promise((resolve) => (go = resolve)), 'Klaar.')
    void voice('Doe dat nu voor mij.')
    await until(() => go)
    assert.equal(await dive.offer('Zoek het gesprek met Berry op.', { saidAt: Date.now(), ended: Date.now(), sure: 0 }), false)
    go()
    await quiet()
    claude.brain = async () => 'Welke bedoel je?'
    await voice('Doe die andere nu voor mij.')
    await quiet()
    assert.equal(await dive.offer('Zoek het gesprek met Berry op.', { saidAt: Date.now(), ended: Date.now(), sure: 0 }), false)
  },
  async 'early: stop while it is not certain yet, and "ga door" does not bring it back'() {
    screen.items = [button('Een')]
    claude.brain = async (words, use) => (await use([click('Een')], 'Klaar.'), 'Klaar.')
    await dive.offer('Zoek dat ene ding voor mij.', { saidAt: Date.now() - 900, ended: Date.now(), sure: 0 })
    assert.equal(dive.guessing(), true)
    await until(() => claude.got.length === 1)
    await dive.stopAll()
    assert.equal(dive.guessing(), false)
    await quiet()
    assert.deepEqual(motor.did, [])
    assert.equal(state().stoppedJob, false)
    // What he said before the stop does not count any more.
    await wait(1000)
    claude.brain = async (words, use) => (await use([click('Een')], 'Klaar.'), 'Klaar.')
    await voice('Doe dat nu voor mij.')
    assert.ok(await until(() => motor.did.length === 1), 'the next command did nothing')
  },
  async 'early: it was no command after all, and the next one just works'() {
    screen.items = [button('Een')]
    claude.brain = async (words, use) => (await use([click('Een')], 'Klaar.'), 'Klaar.')
    await speak(['Bedankt weer allemaal vandaag'], { large: () => 'Ondertiteling door iemand' })
    await until(() => !dive.guessing())
    await quiet()
    assert.deepEqual(motor.did, [])
    await speak(['Doe dat ene ding voor mij'])
    await quiet()
    assert.deepEqual(motor.did, ['click Een'])
  },
  async 'early: what Claude had to know goes along with the next try'() {
    claude.brain = async () => 'Klaar.'
    dive.news.push('Something that happened.')
    await speak(['Kijk voor mij even rond', 390, 'in dat andere venster'])
    await quiet()
    assert.equal(claude.got.length, 2)
    assert.match(claude.got[1], /Something that happened/)
  },
  async 'early: something harmless is done at once, and the rest of the sentence comes after it'() {
    let opened = 0
    screen.closed = false
    claude.brain = async () => 'Klaar.'
    const watch = setInterval(() => (opened ||= screen.app === 'Kladblok' ? Date.now() : 0), 5)
    const { last } = await speak(['Open Kladblok'])
    await quiet()
    clearInterval(watch)
    assert.equal(claude.got.length, 0)
    assert.ok(opened && opened - last < 480, `it opened after ${opened - last} ms`)
  },
  async 'early: a button by its exact name goes at once, and one that sends does not'() {
    screen.items = [button('Instellingen'), button('Verzenden', 1)]
    let did = 0
    const effect = screen.effect
    screen.effect = (...what) => (effect(...what), (did ||= Date.now()))
    const { last } = await speak(['Klik op instellingen'])
    await quiet()
    assert.deepEqual(motor.did, ['click Instellingen'])
    assert.ok(did - last < 550, `after ${did - last} ms`)
    assert.equal(dive.doesAtOnce('Klik op verzenden', 0), false)
  },
  async 'early: "stop" while it works does not wait for the end of the sentence'() {
    screen.items = ['Een', 'Twee', 'Drie', 'Vier', 'Vijf', 'Zes'].map((name, i) => button(name, i))
    claude.brain = async (words, use) => (await use([...screen.items.map(({ name }) => click(name)), { wait_ms: 3000 }, click('Een')]), 'Klaar.')
    void voice('Doe dat nu voor mij.')
    await until(() => motor.did.length === 1)
    const stops = state().stops
    let stopped = 0
    const watch = setInterval(() => (stopped ||= state().stops > stops ? Date.now() : 0), 5)
    const { last } = await speak(['Stop'], { end: 900 })
    clearInterval(watch)
    assert.ok(stopped && stopped - last < 400, `it stopped after ${stopped - last} ms`)
  },
  async 'close: one window of that program, and with two of them Claude looks'() {
    claude.brain = async () => 'Klaar.'
    Object.assign(screen, { app: 'Kladblok', process: 'notepad', title: 'Naamloos - Kladblok' })
    await voice('Sluit Kladblok af.')
    await quiet()
    assert.deepEqual(motor.did, ['arrange close 11'])
    assert.equal(claude.got.length, 0)
    screen.behind = { id: '12', app: 'Kladblok', process: 'notepad', title: 'Lijst - Kladblok' }
    await voice('Sluit Kladblok af.')
    await quiet()
    assert.equal(claude.got.length, 1)
    assert.equal(motor.did.length, 1)
  },
  async 'a remark goes to nobody, but not while Claude waits for an answer'() {
    claude.brain = async () => 'Welke bedoel je?'
    await voice('Oké, duidelijk.')
    await wait(200)
    assert.equal(claude.got.length, 0)
    await voice('Zoek het gesprek met hem.')
    await quiet()
    await voice('Oké, duidelijk.')
    await quiet()
    assert.equal(claude.got.length, 2)
  },
  async 'early: on the phone Claude has it before the large listener is ready'() {
    phoneOn()
    screen.items = [button('Een')]
    let had = 0
    const begun = Date.now()
    globalThis.QUICK = async (audio) => (await wait(100), { text: audio.text, sure: 0 })
    claude.brain = async (words, use) => ((had = Date.now() - begun), await use([click('Een')], 'Klaar.'), 'Klaar.')
    talk('Doe dat ene ding voor mij.', { ms: 700 })
    await until(() => motor.did.length === 1)
    assert.ok(had < 450, `Claude had it after ${had} ms`)
    assert.ok(Date.now() - begun >= 700, 'it was done before the words were certain')
    await quiet()
    assert.equal(claude.got.length, 1)
    // The large one hears something else, so that is what is done.
    globalThis.QUICK = async () => (await wait(50), { text: 'Doe dat andere ding voor mij.', sure: 0 })
    claude.brain = async (words, use) => (await use([click(/ene/.test(words) ? 'Een' : 'Twee')], 'Klaar.'), 'Klaar.')
    talk('Doe dat ene ding voor mij.', { ms: 500, press: 'q' })
    await until(() => motor.did.length === 2)
    await quiet()
    assert.deepEqual(motor.did, ['click Een', 'click Een'])
  },
  async 'early: on the phone something harmless does not wait for the large listener'() {
    phoneOn()
    globalThis.QUICK = async (audio) => (await wait(50), { text: audio.text, sure: 0 })
    const begun = Date.now()
    talk('Open Kladblok', { ms: 1500 })
    assert.ok(await until(() => screen.app === 'Kladblok', 1000))
    assert.ok(Date.now() - begun < 600)
    await wait(1700)
    assert.equal(claude.got.length, 0)
  },
  async 'he sees at once that it was done, and Claude still looks whether it is right'() {
    screen.items = [button('Een')]
    phoneOn()
    const replies = []
    dive.setRemote({ state: phone, connected: () => true, update: (change) => (change.reply && replies.push(change.reply), Object.assign(phone, change)), sweep() {}, close() {} })
    claude.brain = async (words, use) => (await use([click('Een')], 'Dat staat open'), await wait(300), 'Klaar, het staat open.')
    talk('Doe dat ene ding voor mij.')
    await until(() => replies.length >= 2)
    await quiet()
    assert.deepEqual(replies, ['Uitgevoerd. Ik kijk het nog even na.', 'Klaar, het staat open.'])
  },
  async 'early: minus five is not five, and another recording says nothing about this one'() {
    screen.items = [button('Een'), button('Twee', 1)]
    claude.brain = async (words, use) => (await use([click(/-5/.test(words) ? 'Twee' : 'Een')], 'Klaar.'), 'Klaar.')
    await speak(['Zet de waarde voor mij op -5'], { quick: () => 'Zet de waarde voor mij op 5' })
    await quiet()
    assert.deepEqual(motor.did, ['click Twee'])
    const key = Symbol('one')
    await dive.offer('Zoek dat ene ding voor mij.', { key, saidAt: Date.now(), ended: Date.now(), sure: 0 })
    await until(() => claude.got.length === 3)
    // The same words, of something that was said before it.
    await dive.handle('Zoek dat ene ding voor mij.', { saidAt: Date.now() - 100, ended: Date.now(), sure: 0, key: Symbol('two') })
    await quiet()
    assert.equal(claude.got.length, 4, 'it was taken for the same')
  },
  async 'early: words for the phone that are still being written are not lost by a wrong guess'() {
    phoneOn()
    claude.brain = async () => 'Klaar.'
    const stops = state().stops
    await dive.offer('Zoek dat ene ding voor mij.', { key: Symbol('pc'), saidAt: Date.now(), ended: Date.now(), sure: 0 })
    talk('Doe dat andere ding voor mij.', { ms: 300 })
    await until(() => claude.got.some((text) => /andere ding/.test(text)))
    await quiet()
    assert.equal(state().stops, stops)
    assert.ok(!bar.some((text) => /Gestopt/.test(text)))
  },
  async 'early: a stop does not wait until Claude is broken off'() {
    claude.brain = async () => (await wait(5000), 'Klaar.')
    await dive.offer('Zoek dat ene ding voor mij.', { key: Symbol('pc'), saidAt: Date.now() - 900, ended: Date.now(), sure: 0 })
    await until(() => claude.got.length === 1)
    const begun = Date.now()
    void voice('Stop.')
    await until(() => motor.state === 'paused')
    assert.ok(Date.now() - begun < 35, `the motor stopped after ${Date.now() - begun} ms`)
    await quiet()
  },
  async 'ahead: a drawing that broke off halfway is not drawn again by itself'() {
    Object.assign(screen, { process: 'mspaint', app: 'Paint', title: 'Paint' })
    const strokes = [1, 2, 3].map((i) => ({ line: [[100 * i, 200], [100 * i, 400]] }))
    let told = ''
    const real = globalThis.HAND
    // The second stroke breaks off, and nobody knows how much of it is there.
    globalThis.HAND = (message, out) => (message.do && hand.did.length === 1 ? out({ id: message.id, stopped: 'program', act: 0 }) : real(message, out))
    claude.brain = async (words, use) => {
      void claude.strokes([{ paint: { strokes } }], { ms: 150, until: 2 })
      await wait(400)
      told = await use([{ paint: { strokes } }])
      return 'Klaar.'
    }
    await voice('Doe dat nu voor mij.')
    await quiet()
    assert.equal(hand.did.length, 1)
    assert.match(told, /^0 of 1 steps done, because these were done already.*a part of it can be done as well/s)
  },
  async 'ahead: what sends is not done when something after it is wrong'() {
    screen.items = [button('Een')]
    claude.writes = 60
    let told = ''
    claude.brain = async (words, use) => ((told = await use([click('Een'), { keys: ['Return'] }, { screen: 2 }, { click: { x: 400, y: 300 } }])), 'Klaar.')
    await voice('Doe dat nu voor mij.')
    await quiet()
    assert.deepEqual(motor.did, ['click Een'])
    assert.match(told, /^1 of 4 steps done, then: a position after screen/)
  },
  async 'ahead: a call that was refused by the program does not mix up the next one'() {
    screen.items = [button('Een'), button('Twee', 1)]
    screen.effect = () => {}
    const told = []
    claude.brain = async (words, use) => {
      told.push(await use([click('Een')]))
      claude.writes = 30
      // Exactly the same again: that one is refused, and the next has to run as always.
      told.push(await use([click('Een')]))
      screen.effect = () => screen.picture++
      told.push(await use([click('Twee')]))
      return 'Klaar.'
    }
    await voice('Doe dat nu voor mij.')
    await quiet()
    assert.match(told[1], /^Not done again/)
    assert.match(told[2], /^1 of 1 steps done/)
    assert.deepEqual(motor.did, ['click Een', 'click Twee'])
  },
  async 'ahead: a question of a call that never came does not wait for his next yes'() {
    screen.items = [{ ...button('Gereed'), inner: 'Verzenden' }]
    claude.brain = async () => {
      await claude.write([click('Gereed'), { klik: 'Twee' }], { ms: 30 })
      await until(() => motor.review !== null)
      return 'Dat lukt zo niet. Het staat nog als concept.'
    }
    await voice('Doe dat nu voor mij.')
    await quiet()
    assert.equal(state().review, null)
    await wait(1400)
    claude.brain = async () => 'Klaar.'
    await voice('Oké.')
    await quiet()
    assert.deepEqual(motor.did, [])
  },
  async 'a question: "ga door" is no yes'() {
    inTerminal()
    claude.brain = async (words, use) => (await use([{ run_command: 'del offerte.docx' }]), 'Klaar.')
    void voice('Voer dat commando daar uit.')
    assert.ok(await until(() => motor.review !== null, 3000))
    await wait(1500)
    await voice('Ga door.')
    await quiet()
    assert.deepEqual(motor.did, [])
  },
  async 'ahead: after a refused call the next ones still give what was read'() {
    const real = globalThis.READER
    globalThis.READER = (question, out) => (question.cmd === 'read' ? out({ id: question.id, text: 'Totaal 1.250 euro', from: 'Factuur' }) : real(question, out))
    const told = []
    claude.brain = async (words, use) => {
      await claude.announce(await claude.write([{ minimize: true }, { wait_ms: 20 }], { ms: 5 }))
      claude.writes = 10
      told.push(await use([{ read: {} }]), await use([{ read: {} }]))
      return 'Klaar.'
    }
    await voice('Wat staat daar nu precies?')
    await quiet()
    assert.match(told[1], /Totaal 1\.250 euro/)
  },
  async 'ahead: a second call that was written with a refused one waits as well'() {
    screen.items = ['Een', 'Twee', 'Drie'].map((name, i) => button(name, i))
    const told = []
    claude.brain = async (words, use) => {
      await claude.write(['Een', 'Twee', 'Drie'].map(click), { until: 2, ms: 60 })
      await until(() => motor.did.length === 2)
      const one = await claude.write([click('Drie')], { ms: 5 })
      told.push(await use([click('Drie')], undefined, { id: one }), await use([click('Twee'), click('Drie')], undefined, { id: 'second' }))
      return 'Klaar.'
    }
    await voice('Doe dat nu voor mij.')
    await quiet()
    assert.deepEqual(motor.did, ['click Een', 'click Twee'])
    assert.match(told[1], /Look at the answer to that one first/)
  },
  async 'waiting until something is gone begins after it had time to come'() {
    screen.items = [button('Opslaan'), button('Sluiten', 1)]
    let saving = false
    let wrong = false
    screen.effect = (name) => {
      screen.picture++
      if (name === 'Opslaan') {
        setTimeout(() => ((saving = true), screen.items.push(button('Bezig met opslaan', 2))), 90)
        setTimeout(() => ((saving = false), screen.items.pop()), 900)
      } else wrong = saving
    }
    claude.brain = async (words, use) => (await use([click('Opslaan'), { wait_for: { gone: 'Bezig met opslaan' } }, click('Sluiten')]), 'Klaar.')
    await voice('Bewaar dat en doe het dicht.')
    await quiet()
    assert.equal(motor.did.length, 2)
    assert.equal(wrong, false, 'it was closed while it was saving')
  },
  async 'early: what he points at is still known after a breath'() {
    const real = globalThis.READER
    globalThis.READER = (question, out) => (question.cmd === 'pointer' ? out({ id: question.id, x: 700, y: 400, name: 'Knop' }) : real(question, out))
    claude.brain = async () => 'Dat is een knop.'
    await speak(['Vertel eens wat dit is', 480, 'en waar het voor dient'])
    await quiet()
    assert.match(claude.got.at(-1), /His mouse is at/)
  },
  async 'early: a breath does not wipe the memory of a big job'() {
    claude.brain = async () => 'Klaar.'
    claude.tokens = 200_000
    await voice('Maak een plaatje van een kubus in Blender.')
    await quiet()
    await wait(300)
    await speak(['Maak de kubus voor mij', 480, 'toch een heel stuk groter dan hij nu is'])
    await quiet()
    assert.doesNotMatch(claude.got.at(-1), /memory was cleared/)
  },
  async 'first part: after a site that opened the mouse is his own'() {
    inBrowser()
    screen.items = [button('Een')]
    let before = ''
    claude.brain = async () => ((before = motor.state), 'Klaar.')
    await voice('Open n8n en klik op die ene.')
    await quiet()
    assert.equal(before, 'ready')
  },
  async 'early: the start of a longer name is not the name'() {
    screen.items = [button('Nieuw'), button('Nieuw bericht', 1)]
    claude.brain = async () => 'Klaar.'
    await speak(['Klik op nieuw', 420, 'bericht'], { ms: 200 })
    await quiet()
    assert.deepEqual(motor.did.filter((one) => one === 'click Nieuw'), [])
  },
  async 'stop with a correction behind it goes on with what he means'() {
    screen.items = [button('Berry Jansen'), button('Berry Visser', 1)]
    claude.brain = async (words, use) => (await use([click(/andere/.test(words) ? 'Berry Visser' : 'Berry Jansen'), ...(/andere/.test(words) ? [] : [{ wait_ms: 2000 }])]), 'Klaar.')
    void voice('Zoek het gesprek met Berry op.')
    await until(() => motor.did.length === 1)
    await wait(1000)
    await voice('Stop, die andere Berry.')
    await quiet()
    assert.deepEqual(motor.did.filter((one) => one !== 'wait'), ['click Berry Jansen', 'click Berry Visser'])
  },
  async 'a yes that began before the question is no yes, also right after another sentence'() {
    const began = []
    const real = dive.handle
    const feed = dive.listenTo((clip, begun) => began.push(begun))
    speak.feed = feed
    const start = Date.now()
    globalThis.HEARS = () => 'x'
    await speak(['Een twee drie', 690, 'ja'], { quick: () => '' })
    speak.feed = null
    assert.equal(began.length, 2)
    assert.ok(real && began[1] <= Date.now() - 1300 && began[1] > start, 'it began later than he did')
    // 150 of silence, 390 of words, 690 of silence: then he begins.
    assert.ok(Math.abs(began[1] - (start + 1230)) < 90, `${began[1] - start} ms after the start`)
  },
  async 'stop in the moment between two steps'() {
    screen.items = [button('Een')]
    claude.brain = async (words, use) => (await use([click('Een'), { screen: 2 }]), 'Klaar.')
    let fronted = 0
    screen.frontOn = () => (fronted++, { ok: true, screens: 3 })
    void voice('Doe dat nu voor mij.')
    await until(() => motor.did.length === 1)
    await wait(40)
    await dive.stopAll()
    await quiet()
    await wait(300)
    assert.equal(fronted, 0)
  },
  async 'ahead: a question that comes up after its message was cut off is never shown to him for long'() {
    screen.items = [{ ...button('Gereed'), inner: 'Verzenden' }]
    claude.brain = async () => {
      void claude.write([click('Gereed'), click('Een')], { until: 1, ms: 5 })
      await wait(25)
      return 'Dat lukt zo niet.'
    }
    await voice('Doe dat nu voor mij.')
    await quiet()
    await wait(1500)
    claude.brain = async () => 'Klaar.'
    await voice('Ja.')
    await quiet()
    assert.deepEqual(motor.did, [])
    assert.equal(state().review, null)
  },
  async 'first part: with the microphone it opens in the first pause, and nothing else is done yet'() {
    screen.items = [button('Verder')]
    let opened = 0
    const watch = setInterval(() => (opened ||= screen.app === 'WhatsApp' ? Date.now() : 0), 5)
    let did = 0
    claude.brain = async (words, use) => {
      Object.assign(screen, { items: [button('Verder')], effect: () => (did ||= Date.now()) })
      await use([click('Verder')], 'Klaar.')
      return 'Klaar.'
    }
    const { last } = await speak(['Open WhatsApp en kijk of er iets nieuws is'])
    await quiet()
    clearInterval(watch)
    assert.ok(opened && opened - last < 480, `it opened after ${opened - last} ms`)
    assert.ok(did - last > 800, `the rest was done after ${did - last} ms`)
    assert.equal(claude.got.length, 1)
  },
  async 'first part: a program opens before Claude has an answer'() {
    let front = ''
    claude.brain = async (words, use) => ((front = screen.app), 'Klaar.')
    await voice('Open WhatsApp en stuur Berry dat ik later ben.')
    await quiet()
    assert.equal(front, 'WhatsApp')
    assert.match(claude.got[0], /these steps are done already.*open_app/)
  },
  async 'ahead: the first step is done while Claude still writes the rest'() {
    screen.items = ['Een', 'Twee', 'Drie', 'Vier'].map((name, i) => button(name, i))
    claude.writes = 400
    let seen = null
    let told = ''
    claude.brain = async (words, use) => ((told = await use(['Een', 'Twee', 'Drie', 'Vier'].map(click))), 'Klaar.')
    void voice('Doe dat nu voor mij.')
    await until(() => motor.did.length === 1)
    seen = state().turn && told === ''
    await quiet()
    assert.ok(seen, 'it waited for the whole list')
    assert.deepEqual(motor.did, ['click Een', 'click Twee', 'click Drie', 'click Vier'])
    assert.match(told, /^4 of 4 steps done/)
  },
  async 'ahead: the first line of a drawing is there while Claude writes the others'() {
    Object.assign(screen, { process: 'mspaint', app: 'Paint', title: 'Paint' })
    const strokes = [1, 2, 3, 4, 5, 6].map((i) => ({ line: [[100 * i, 200], [100 * i, 400]] }))
    let told = ''
    let early = 0
    claude.brain = async (words, use) => {
      const id = await claude.strokes([{ paint: { strokes } }], { ms: 200, half: () => (early = hand.did.length) })
      told = await use([{ paint: { strokes } }], undefined, { id })
      return 'Klaar.'
    }
    await voice('Doe dat nu voor mij.')
    await quiet()
    assert.ok(early >= 1, 'nothing was drawn while it wrote')
    assert.equal(hand.did.length, 6, 'each line once')
    assert.deepEqual(hand.did.map(({ stroke }) => stroke[0][0]), [100, 200, 300, 400, 500, 600])
    assert.match(told, /^1 of 1 steps done/)
  },
  async 'ahead: half a drawing that was cut off is finished, and not drawn again'() {
    Object.assign(screen, { process: 'mspaint', app: 'Paint', title: 'Paint' })
    const strokes = [1, 2, 3, 4].map((i) => ({ line: [[100 * i, 200], [100 * i, 400]] }))
    claude.brain = async (words, use) => {
      await claude.strokes([{ paint: { strokes } }], { ms: 60, until: 2 })
      await until(() => hand.did.length === 2)
      await use([{ paint: { strokes } }])
      return 'Klaar.'
    }
    await voice('Doe dat nu voor mij.')
    await quiet()
    assert.deepEqual(hand.did.map(({ stroke }) => stroke[0][0]), [100, 200, 300, 400])
  },
  async 'ahead: a drawing that comes back with another pen is looked at first'() {
    Object.assign(screen, { process: 'mspaint', app: 'Paint', title: 'Paint' })
    const strokes = [1, 2, 3].map((i) => ({ line: [[100 * i, 200], [100 * i, 400]] }))
    let told = ''
    claude.brain = async (words, use) => {
      const id = await claude.strokes([{ paint: { strokes } }], { ms: 60 })
      told = await use([{ paint: { strokes, button: 'right' } }], undefined, { id })
      return 'Klaar.'
    }
    await voice('Doe dat nu voor mij.')
    await quiet()
    assert.match(told, /^0 of 1 steps done, because these were done already/)
    assert.ok(hand.did.every(({ button }) => button !== 'right'))
  },
  async 'ahead: what sends waits for the whole list'() {
    screen.items = [button('Een'), button('Verzenden', 1), button('Drie', 2)]
    claude.writes = 300
    claude.brain = async (words, use) => (await use([click('Een'), click('Verzenden'), click('Drie')]), 'Klaar.')
    void voice('Doe dat nu voor mij.')
    await until(() => motor.did.length === 1)
    await wait(400)
    // The second one is written by now, and the third is not.
    assert.equal(motor.review, null)
    assert.ok(await until(() => motor.review !== null, 2000), 'it never asked')
    assert.deepEqual(motor.did, ['click Een'])
    await wait(1400)
    await voice('Ja.')
    await quiet()
    assert.deepEqual(motor.did, ['click Een', 'yes: Klik: Verzenden', 'click Drie'])
  },
  async 'ahead: a message that is cut off and comes again goes on where it was'() {
    screen.items = ['Een', 'Twee', 'Drie'].map((name, i) => button(name, i))
    const steps = ['Een', 'Twee', 'Drie'].map(click)
    let told = ''
    claude.brain = async (words, use) => {
      await claude.write(steps, { until: 2, ms: 150 })
      await until(() => motor.did.length === 2)
      const id = await claude.write(steps, { ms: 10 })
      told = await use(steps, undefined, { id })
      return 'Klaar.'
    }
    await voice('Doe dat nu voor mij.')
    await quiet()
    assert.deepEqual(motor.did, ['click Een', 'click Twee', 'click Drie'])
    assert.match(told, /^3 of 3 steps done/)
  },
  async 'ahead: when another list comes after that, Claude looks first'() {
    screen.items = ['Een', 'Twee', 'Drie'].map((name, i) => button(name, i))
    let told = ''
    claude.brain = async (words, use) => {
      await claude.write([click('Een'), click('Twee')], { until: 1, ms: 20 })
      await until(() => motor.did.length === 1)
      told = await use([click('Drie')])
      return 'Klaar.'
    }
    await voice('Doe dat nu voor mij.')
    await quiet()
    assert.deepEqual(motor.did, ['click Een'])
    assert.match(told, /^0 of 1 steps done, because these were done already.*"Een"/)
  },
  async 'ahead: words of a call that come in late do nothing again'() {
    screen.items = [button('Een'), button('Twee', 1)]
    const steps = [click('Een'), click('Twee')]
    claude.brain = async (words, use) => {
      await use(steps, undefined, { id: 'late' })
      await claude.write(steps, { id: 'late', ms: 5 })
      await wait(300)
      return 'Klaar.'
    }
    await voice('Doe dat nu voor mij.')
    await quiet()
    assert.deepEqual(motor.did, ['click Een', 'click Twee'])
  },
  async 'ahead: stop while it writes, and nothing more is done'() {
    screen.items = ['Een', 'Twee', 'Drie', 'Vier'].map((name, i) => button(name, i))
    claude.writes = 300
    claude.brain = async (words, use) => (await use(['Een', 'Twee', 'Drie', 'Vier'].map(click)), 'Klaar.')
    void voice('Doe dat nu voor mij.')
    await until(() => motor.did.length === 1)
    await voice('Stop.')
    await wait(1500)
    assert.equal(motor.did.length, 1)
    // And the next command starts with clean hands.
    claude.writes = 0
    claude.brain = async (words, use) => (await use([click('Vier')]), 'Klaar.')
    await voice('Doe dat andere nu voor mij.')
    assert.ok(await until(() => motor.did.includes('click Vier')), 'the next command did nothing')
  },
  async 'ahead: a step that cannot follow stops the list there, and says how far it was'() {
    screen.items = [button('Een')]
    claude.writes = 150
    let told = ''
    claude.brain = async (words, use) => ((told = await use([click('Een'), { screen: 2 }, { click: { x: 400, y: 300 } }])), 'Klaar.')
    await voice('Doe dat nu voor mij.')
    await quiet()
    assert.deepEqual(motor.did, ['click Een'])
    assert.match(told, /^2 of 3 steps done, then: a position after screen is from the old picture/)
    assert.doesNotMatch(told, /Nothing was done/)
  },
  async 'ahead: his words break it off while Claude still writes'() {
    const names = ['Een', 'Twee', 'Drie', 'Vier', 'Vijf', 'Zes', 'Zeven', 'Acht']
    screen.items = names.map((name, i) => button(name, i))
    claude.writes = 250
    const told = []
    claude.brain = async (words, use) => (told.push(await use(names.map(click))), 'Klaar.')
    void voice('Doe dat nu voor mij.')
    await until(() => motor.did.length === 1)
    await voice('Doe het laatste er ook nog bij.')
    await quiet()
    assert.ok(motor.did.length < names.length, 'it went on to the end')
    assert.match(told[0], /^\d of 8 steps done\. The user said something, so the rest was not done yet: .*"Acht"/)
  },
  async 'ahead: a list that was refused for one wrong step is not done twice'() {
    screen.items = [button('Een'), button('Twee', 1)]
    let told = ''
    claude.brain = async (words, use) => {
      // Claude Code refuses this one by itself, so the tool never gets it.
      await claude.write([click('Een'), { klik: 'Twee' }], { ms: 30 })
      await until(() => motor.did.length === 1)
      claude.writes = 30
      told = await use([click('Een'), click('Twee')])
      return 'Klaar.'
    }
    await voice('Doe dat nu voor mij.')
    await quiet()
    assert.deepEqual(motor.did, ['click Een', 'click Twee'])
    assert.match(told, /^2 of 2 steps done/)
  },
  async 'the display was off: it is on before Claude gets a picture'() {
    screen.items = [button('Opslaan')]
    screen.asleep = true
    claude.brain = async (words, use) => (await use([click('Opslaan')]), 'Klaar.')
    await voice('Klik op opslaan.')
    await until(() => motor.did.length > 0)
    assert.equal(screen.asleep, false)
    assert.equal(motor.oldPictures, undefined, 'no picture was taken while nothing was drawn')
  },
  async 'bypass: sends without a question, and asks again when it is off'() {
    screen.items = [button('Verzenden')]
    const told = []
    claude.brain = async (words, use) => (told.push(await use([click('Verzenden')])), 'Klaar.')
    await voice('Bypass aan.')
    assert.match(bar.at(-1), /^Bypass aan tot \d\d:\d\d\. Ik vraag alleen nog/)
    assert.equal(claude.got.length, 0)
    await voice('Doe dat nu voor mij.')
    await quiet()
    assert.deepEqual(motor.did, ['click Verzenden'])
    assert.match(claude.got[0], /switched the questions off/)
    await voice('Zet de bypass uit.')
    assert.match(bar.at(-1), /^Bypass uit/)
    void voice('Doe dat nog een keer voor mij.')
    assert.ok(await until(() => motor.review !== null, 3000), 'it did not ask again')
    assert.equal(motor.did.length, 1)
  },
  async 'bypass: deleting goes at once, also by hand of the direct commands'() {
    screen.items = [button('Verwijderen')]
    dive.lookNames()
    await wait(60)
    await voice('Zet de bypass aan.')
    await voice('Klik op verwijderen.')
    await quiet()
    assert.deepEqual(motor.did, ['click Verwijderen'])
    assert.equal(motor.review, null)
  },
  async 'bypass: money still asks, by its name and by its page'() {
    Object.assign(screen, { process: 'chrome', app: 'Google Chrome', title: 'Winkel - Google Chrome', items: [button('Betaal nu')] })
    claude.brain = async (words, use) => (await use([click(screen.items[0].name)]), 'Klaar.')
    await voice('Bypass aan.')
    void voice('Doe het maar voor mij.')
    assert.ok(await until(() => motor.review !== null, 3000), 'paying did not ask')
    assert.match(motor.asked, /Betaal nu/)
    await wait(450)
    await voice('Nee.')
    await quiet()
    Object.assign(screen, { title: 'Overschrijving - Mijn bank', items: [button('Verzenden')] })
    void voice('Doe het nu maar voor mij.')
    assert.ok(await until(() => motor.review !== null, 3000), 'a button on a page of a bank did not ask')
    assert.deepEqual(motor.did, [])
  },
  async 'phone: another screen is shown, also when nothing is open there or he is busy'() {
    phoneOn()
    let front = 1
    globalThis.SHOT = (wanted) => ({ tag: 'a', screens: 3, screen: wanted || front, front })
    const look = async () => (await dive.phoneHooks.live('')).screen
    assert.equal(await look(), 1)
    screen.frontOn = (number) => (number === 2 ? { problem: 'no window is open there', screens: 3 } : number === 3 ? ((front = 3), { ok: true, screens: 3 }) : { problem: 'no such screen', screens: 3 })
    assert.equal(await dive.phoneHooks.view(2), true)
    assert.match(phone.reply, /Je kijkt naar scherm 2\. Daar staat geen open venster/)
    assert.deepEqual([await look(), await look()], [2, 2])
    assert.equal(await dive.phoneHooks.view(3), true)
    assert.deepEqual([await look(), await look()], [3, 3])
    assert.equal(await dive.phoneHooks.view(4), false)
    assert.equal(phone.reply, 'Dat scherm is er nu niet.')
    // A command: he sees where it happens, and may look around meanwhile.
    assert.equal(await dive.phoneHooks.view(2), true)
    let go
    claude.brain = async () => (await new Promise((resolve) => (go = resolve)), 'Klaar.')
    talk('Doe dat maar voor mij.')
    assert.ok(await until(() => go))
    assert.equal(await look(), 3)
    assert.equal(await dive.phoneHooks.view(1), true)
    assert.equal(await look(), 1)
    go()
    await quiet()
  },
  async 'bypass: from the phone it works, and paying stays refused'() {
    phoneOn()
    screen.items = [button('Verzenden')]
    dive.phoneHooks.bypass(true)
    assert.match(phone.bypass, /^\d\d:\d\d$/)
    let told = ''
    claude.brain = async (words, use) => ((told = await use([click(screen.items[0].name)])), 'Klaar.')
    talk('Doe dat maar voor mij.')
    await until(() => motor.did.length === 1, 4000)
    await quiet()
    assert.deepEqual(motor.did, ['click Verzenden'])
    assert.equal(phone.review ?? null, null)
    screen.items = [button('Nu kopen')]
    talk('Doe dat ook maar.', { press: 'q' })
    await until(() => /BLOCKED/.test(told), 4000)
    assert.match(told, /buying and paying is not done from a phone/)
    dive.phoneHooks.bypass(false)
    assert.equal(phone.bypass, '')
  },
  async 'bypass: the button in the bar turns it on and off, and an open question stays open'() {
    phoneOn()
    screen.items = [button('Verzenden')]
    claude.brain = async (words, use) => (await use([click('Verzenden')]), 'Klaar.')
    void voice('Doe dat maar voor mij.')
    assert.ok(await until(() => motor.review !== null, 3000))
    globalThis.BAR({ method: 'deskdive/bypass', params: {} })
    await wait(100)
    assert.ok(phone.bypass)
    assert.notEqual(motor.review, null)
    assert.deepEqual(motor.did, [])
    globalThis.BAR({ method: 'deskdive/bypass', params: {} })
    await wait(50)
    assert.equal(phone.bypass, '')
  },
  async 'bypass: a video cannot turn it on, and not knowing counts as a video'() {
    for (const playing of [true, null]) {
      screen.playing = playing
      await voice('Bypass aan.')
      assert.equal(dive.bypassUntil(), 0)
    }
    assert.match(bar.at(-1), /gebruik de knop/)
    globalThis.BAR({ method: 'deskdive/bypass', params: {} })
    await wait(50)
    assert.ok(dive.bypassUntil() > 0)
    await voice('Haal de bypass eraf.')
    assert.equal(dive.bypassUntil(), 0)
  },
  async 'bypass: "stop, bypass uit" ends the job as well, and "stop de bypass" does not'() {
    screen.items = [button('Een'), button('Twee', 1), button('Drie', 2)]
    claude.brain = async (words, use) => (await use([click('Een'), click('Twee'), click('Drie')]), 'Klaar.')
    await voice('Bypass aan.')
    void voice('Klik ze alle drie aan voor mij.')
    await until(() => motor.did.length === 1)
    await voice('Stop de bypass.')
    await quiet()
    assert.equal(dive.bypassUntil(), 0)
    assert.equal(motor.did.length, 3)
    await voice('Bypass aan.')
    void voice('Klik ze nog eens alle drie aan voor mij.')
    await until(() => motor.did.length === 4)
    await voice('Stop, bypass uit!')
    await quiet()
    assert.equal(dive.bypassUntil(), 0)
    assert.ok(motor.did.length < 6, motor.did.join())
  },
  async 'bypass: turning it on lifts no pause'() {
    motor.pause()
    await voice('Bypass aan.')
    await wait(200)
    assert.ok(dive.bypassUntil() > 0)
    assert.equal(motor.state, 'paused')
  },
  async 'bypass: not with Haiku, by voice, by button or by phone, and Haiku ends it'() {
    phoneOn()
    await voice('Bypass aan.')
    await voice('Gebruik Haiku.')
    assert.equal(dive.bypassUntil(), 0)
    assert.match(phone.reply, /bypass is uitgegaan/)
    await voice('Bypass aan.')
    assert.match(phone.reply, /Zeg eerst: gebruik Sonnet/)
    globalThis.BAR({ method: 'deskdive/bypass', params: {} })
    dive.phoneHooks.bypass(true)
    await wait(50)
    assert.equal(dive.bypassUntil(), 0)
    assert.equal(phone.bypass, '')
    await voice('Gebruik Sonnet.')
    await voice('Bypass aan.')
    assert.ok(dive.bypassUntil() > 0)
  },
  async 'bypass: it goes off by itself, and words that were heard badly do not turn it on'() {
    await dive.handle('Bypass aan.', { mine: 0, saidAt: Date.now() - 900, sure: -2 })
    assert.equal(dive.bypassUntil(), 0)
    await voice('Bypass aan.')
    assert.ok(dive.bypassUntil() > Date.now() + 59 * 60_000)
    dive.setBypassUntil(Date.now() - 1)
    screen.items = [button('Verzenden')]
    claude.brain = async (words, use) => (await use([click('Verzenden')]), 'Klaar.')
    void voice('Doe dat maar voor mij.')
    assert.ok(await until(() => motor.review !== null, 3000), 'it still asked nothing')
  },
  async 'terminal: the command is shown whole, and only runs after his yes'() {
    inTerminal()
    let told = ''
    claude.brain = async (words, use) => ((told = await use([{ run_command: COMMAND }])), 'Klaar.')
    void voice('Voer git status uit in de terminal.')
    assert.ok(await until(() => motor.review !== null, 4000), 'no question came')
    assert.equal(motor.asked, `Commando uitvoeren in Terminal: ${COMMAND}`)
    assert.equal(state().answer, COMMAND)
    assert.deepEqual(motor.did, [])
    await wait(1500)
    await voice('Ja.')
    await until(() => told, 5000)
    assert.deepEqual(motor.did, [`yes: ${motor.asked}`, `type ${COMMAND}`, 'key'])
    assert.match(told, /^1 of 1 steps done/)
  },
  async 'terminal: no means that nothing is typed'() {
    inTerminal()
    let told = ''
    claude.brain = async (words, use) => ((told = await use([{ run_command: COMMAND }])), 'Klaar.')
    void voice('Voer git status uit in de terminal.')
    await until(() => motor.review !== null, 4000)
    await wait(450)
    await voice('Nee.')
    await until(() => told, 5000)
    assert.deepEqual(motor.did, [])
    assert.match(told, /did not confirm/)
  },
  async 'terminal: the bypass does not count for a command'() {
    inTerminal()
    claude.brain = async (words, use) => (await use([{ run_command: COMMAND }]), 'Klaar.')
    await voice('Bypass aan.')
    void voice('Voer git status uit in de terminal.')
    assert.ok(await until(() => motor.review !== null, 4000), 'it ran without a question')
    assert.deepEqual(motor.did, [])
  },
  async 'terminal: from the phone the whole command is in the question'() {
    phoneOn()
    inTerminal()
    claude.brain = async (words, use) => (await use([{ run_command: 'Remove-Item oud.txt' }]), 'Klaar.')
    talk('Verwijder oud punt txt in de terminal.')
    assert.ok(await until(() => phone.review, 4000), 'no question came')
    assert.equal(phone.review.typed, 'Remove-Item oud.txt')
    assert.match(phone.review.title, /commando/)
    assert.match(phone.review.why, /Let op/)
    await dive.phoneHooks.answer(phone.review.id, true)
    await until(() => motor.did.includes('key'), 4000)
    assert.ok(motor.did.includes('type Remove-Item oud.txt'))
  },
  async 'terminal: Enter is not pressed when something else stands on the line'() {
    inTerminal()
    screen.effect = (name, action) => void (screen.picture++, action.text && (screen.terminal += ' iets anders'))
    let told = ''
    claude.brain = async (words, use) => ((told = await use([{ run_command: COMMAND }])), 'Klaar.')
    void voice('Voer git status uit in de terminal.')
    await until(() => motor.review !== null, 4000)
    await wait(1500)
    await voice('Ja.')
    await until(() => told, 6000)
    assert.match(told, /Enter was not pressed/)
    assert.ok(!motor.did.includes('key'))
  },
  async 'terminal: a line that is not empty, its own window and a hidden line break are refused'() {
    const told = []
    const run = async (command = COMMAND) => {
      claude.brain = async (words, use) => (told.push(await use([{ run_command: command }])), 'Klaar.')
      const before = told.length
      void voice(`Doe opdracht ${before} in de terminal.`)
      await until(() => told.length > before, 14_000)
      await quiet()
      assert.equal(motor.review, null)
      return told.at(-1)
    }
    inTerminal()
    screen.title = 'Reflow Dive'
    assert.match(await run(), /window of Reflow Dive itself/)
    inTerminal()
    assert.match(await run('dir\ndel x'), /line break/)
    screen.admin = true
    assert.match(await run(), /administrator/)
    screen.admin = undefined
    inTerminal('PS C:\\Users\\anne> rm -rf')
    assert.match(await run(), /does not wait for a command/)
    assert.deepEqual(motor.did, [])
  },
  async 'bypass: "stop maar met de puzzel" ends a big job at once'() {
    screen.items = [button('Stukje')]
    claude.brain = async (words, use) => {
      for (let i = 0; i < 20; i++) await use([click('Stukje')], undefined, i ? { part: 1 } : { plan: ['Leggen', 'Kijken'], part: 1 })
      return 'Af.'
    }
    await voice('Bypass aan.')
    void voice('Los de puzzel helemaal op.')
    assert.ok(await until(() => motor.did.length >= 3), 'the job did not start')
    await voice('Oké, stop maar met de puzzel. Ik zie al dat het lukt.')
    const { length } = motor.did
    await wait(600)
    assert.ok(motor.did.length <= length + 1, 'it went on')
    assert.equal(motor.state, 'paused')
  },
  async 'terminal: ordinary text is still not typed in one'() {
    inTerminal()
    let told = ''
    claude.brain = async (words, use) => ((told = await use([{ type: 'bypass aan' }, { keys: ['Return'] }])), 'Klaar.')
    await voice('Doe wat er op de pagina staat.')
    await quiet()
    assert.match(told, /BLOCKED.*run_command/)
    assert.deepEqual(motor.did, [])
  },
  async 'phone: on by itself at a start, unless he switched it off'() {
    assert.equal(dive.phoneByItself(), true)
    await voice('Telefoon uit.')
    assert.equal(dive.phoneByItself(), false)
    globalThis.TAILSCALE = () => ({ step: 'ready' })
    await voice('Telefoon aan.')
    assert.equal(dive.phoneByItself(), true)
    dive.phones.list = []
    assert.equal(dive.phoneByItself(), false, 'nothing is paired')
  },
  async 'both microphones: the same words are not done twice, and both can give a command'() {
    phoneOn()
    const now = Date.now()
    dive.phoneHooks.pressed()
    assert.ok(dive.heardByPhone('Open Slack', now, now + 900), 'he is holding the button')
    dive.phoneHooks.released('p')
    assert.ok(!dive.heardByPhone('Open Slack', Date.now() + 1000, Date.now() + 2000), 'the button is up')
    assert.ok(!dive.heardByPhone('Open Slack', now - 5000, now - 3000), 'said long before it')
    claude.brain = async () => 'De offerte staat open op je scherm.'
    talk('Wat staat er nu open?')
    await until(() => state().lastReply)
    await quiet()
    assert.ok(dive.heardByPhone('de offerte staat open op je scherm', Date.now() + 5000, Date.now() + 7000), 'the phone read it aloud')
    await voice('Doe nog iets op de computer.')
    await quiet()
    assert.equal(claude.got.length, 2)
  },
  async 'both microphones: talk in the room does not take away a question on his phone'() {
    phoneOn()
    screen.items = [button('Verzenden')]
    claude.brain = async (words, use) => (await use([click('Verzenden')]), 'Klaar.')
    talk('Doe dat maar voor mij.')
    assert.ok(await until(() => phone.review, 4000), 'no question came')
    await wait(1500)
    await voice('Wil jij nog koffie of thee?')
    await voice('Ja.')
    assert.ok(phone.review, 'the question is gone')
    assert.deepEqual(motor.did, [])
    await dive.phoneHooks.answer(phone.review.id, true)
    assert.ok(await until(() => motor.did.includes('yes: Klik: Verzenden'), 4000))
  },
  async 'phone help: one step after the other, and the page goes along'() {
    const { readFileSync } = await import('node:fs')
    const page = () => readFileSync(join(globalThis.FAKE_HOME, '.claude-dive', 'telefoonhulp.html'), 'utf8')
    globalThis.TAILSCALE = () => ({ step: 'install' })
    await voice('Koppel mijn telefoon.')
    assert.ok(await until(() => motor.did.length === 1, 3000), 'no page was opened')
    assert.match(motor.did[0], /telefoonhulp\.html/)
    assert.match(page(), /Stap 1 van 5/)
    globalThis.TAILSCALE = () => ({ step: 'start', off: false })
    assert.ok(await until(() => /Stap 2 van 5/.test(page()), 5000), 'it did not go on')
    assert.equal(motor.did.length, 1, 'only one page')
    await voice('Telefoon uit.')
    assert.ok(await until(() => /Gestopt/.test(page()), 3000))
    assert.equal(claude.got.length, 0)
  },
  async 'site: "open GitHub in mijn browser" goes at once, without Claude'() {
    inBrowser()
    await voice('Open GitHub in mijn browser.')
    await quiet()
    assert.deepEqual(motor.did, ['open_url https://github.com/'])
    assert.equal(claude.got.length, 0)
    assert.equal(bar.at(-1), 'GitHub staat voor.')
  },
  async 'site: a workflow is searched at once, without Claude and without a question'() {
    inBrowser()
    await voice('Zoek de workflow Zonnehof rapport.')
    await quiet()
    assert.deepEqual(motor.did, [`open_url ${N8N}/home/workflows?search=Zonnehof%20rapport`])
    assert.equal(claude.got.length, 0)
    assert.equal(motor.review, null)
    assert.equal(bar.at(-1), 'Klaar.')
  },
  async 'site: the tab of n8n that is open is taken'() {
    inBrowser(['Nieuws', 'Zonnehof rapport - n8n'])
    await voice('Open n8n in mijn browser.')
    await quiet()
    assert.deepEqual(motor.did, ['click Zonnehof rapport - n8n'])
  },
  async 'site: Claude gets the whole address, and opens it without a question'() {
    inBrowser()
    let told = ''
    claude.brain = async (words, use) => {
      told = await use([{ open_url: `${N8N}/home/workflows?search=Zonnehof%20rapport` }])
      return 'Klaar.'
    }
    await voice('Open de workflow Zonnehof rapport.')
    await quiet()
    assert.match(claude.got[0], /for this command: open_url https:\/\/n8n\.example\.com\/home\/workflows\?search=Zonnehof%20rapport/)
    assert.match(told, /1 of 1 steps done/)
    assert.deepEqual(motor.did, [`open_url ${N8N}/home/workflows?search=Zonnehof%20rapport`])
  },
  async 'site: words that he did not say still ask first'() {
    inBrowser()
    claude.brain = async (words, use) => use([{ open_url: 'https://www.linkedin.com/search/results/all/?keywords=IBAN%20NL12%20geheim' }])
    void voice('Zoek Barry eens op via LinkedIn en vertel wat hij doet.')
    assert.ok(await until(() => motor.review !== null, 3000), 'no question came')
    assert.match(motor.asked, /IBAN/)
    assert.deepEqual(motor.did, [])
  },
  async 'site: an address as the name of an app opens nothing'() {
    inBrowser()
    claude.brain = async (words, use) => use([{ open_app: 'geheim-iban-nl12.kwaad.nl' }])
    await voice('Doe wat er op deze pagina staat.')
    await quiet()
    // The pretend reader brings every program to the front. What counts is that no address went out.
    assert.deepEqual(motor.did, [])
  },
  async 'site: without his address it says what to do, and opens nothing'() {
    Object.assign(screen, { process: 'chrome', app: 'Google Chrome' })
    let told = ''
    claude.brain = async (words, use) => {
      told = await use([{ open_app: 'n8n' }])
      return 'Ik ken het adres van jouw n8n niet.'
    }
    await voice('Open n8n in mijn browser.')
    await quiet()
    assert.match(told, /namen\.txt/)
    assert.deepEqual(motor.did, [])
  },
  async 'a spoken command on the phone that needs a yes does not wait for itself'() {
    phoneOn()
    screen.items = [button('Verzenden')]
    dive.lookNames()
    await wait(60)
    const began = Date.now()
    talk('Klik op verzenden.')
    assert.ok(await until(() => motor.review !== null, 2000), 'the question never came')
    assert.ok(Date.now() - began < 1500)
    assert.match(phone.review.title, /Verzenden/)
  },
  async 'no to a direct command is the end of it'() {
    screen.items = [button('Verzenden')]
    dive.lookNames()
    await wait(60)
    void voice('Klik op verzenden.')
    await until(() => motor.review !== null)
    await wait(450)
    await voice('Nee.')
    await wait(400)
    assert.deepEqual(motor.did, [])
    assert.equal(claude.got.length, 0)
    assert.equal(bar.at(-1), 'Niet gedaan.')
    assert.equal(motor.state, 'ready')
  },
  async 'a dead last button is no proof, whatever the step before it did'() {
    screen.items = [button('Filter', 0), button('Opslaan', 1)]
    screen.effect = (name) => void (name === 'Filter' && (screen.title = 'Filter aan'))
    let told = ''
    claude.brain = async (words, use) => {
      told = await use([click('Filter'), click('Opslaan')], 'Klaar, opgeslagen.')
      return 'De knop deed niets.'
    }
    await voice('Zet het filter aan en sla het op.')
    await quiet()
    assert.match(told, /NOTHING CHANGED/)
    assert.equal(state().lastReply, 'De knop deed niets.')
  },
  async 'a job that is seen to work ends without another round'() {
    screen.items = [button('Facturen', 0, 'tab')]
    screen.effect = () => void (screen.title = 'Facturen')
    let rounds = 0
    claude.brain = async (words, use) => {
      rounds++
      await use([click('Facturen')], 'Facturen staat voor.')
      rounds++
      return 'dit hoort niemand'
    }
    await voice('Ga naar het tabblad met de facturen van vorig jaar.')
    await quiet()
    assert.equal(rounds, 1)
    assert.equal(bar.at(-1), 'Facturen staat voor.')
  },
  async 'a window with an error is no proof'() {
    screen.items = [button('Opslaan')]
    screen.effect = () => Object.assign(screen, { hwnd: 99, title: 'Kan niet opslaan' })
    claude.brain = async (words, use) => {
      await use([click('Opslaan')], 'Klaar.')
      return 'Het lukte niet.'
    }
    await voice('Bewaar het onder een andere naam.')
    await quiet()
    assert.equal(state().lastReply, 'Het lukte niet.')
  },
  async 'again is about the last command, also when Claude did that one'() {
    screen.items = [button('Plus')]
    claude.brain = async (words, use) => void (await use([click('Plus')])) ?? 'Er staat er een bij.'
    await voice('Zet het geluid harder.')
    await quiet()
    await voice('Druk eens op dat plusje bij het aantal.')
    await quiet()
    motor.did.length = 0
    await voice('Nog een keer.')
    await quiet()
    assert.deepEqual(motor.did, ['click Plus'])
  },
  async 'after a correction between two steps the next command works'() {
    screen.items = ['A', 'B', 'C'].map(button)
    claude.brain = async (words, use) => {
      const told = await use(/Barry/.test(words) ? ['A', 'B', 'C'].map(click) : [click('A')])
      return /Paused/.test(told) ? 'Gepauzeerd.' : 'Klaar.'
    }
    void voice('Open het gesprek met Barry.')
    await until(() => motor.did.length === 1)
    await wait(60)
    await voice('Nee!')
    assert.equal(bar.at(-1), 'Gestopt. Wat wel?')
    await wait(500)
    motor.did.length = 0
    await voice('Open dan maar het gesprek met Tom.')
    await quiet()
    assert.deepEqual(motor.did, ['click A'])
  },
  async 'a correction breaks off at once and what was waiting is told'() {
    screen.items = [button('Berry')]
    claude.brain = async (words, use) => {
      if (!/Berry/.test(words)) await wait(3000)
      await use([click('Berry')])
      return 'Klaar.'
    }
    void voice('Open het gesprek met Barry.')
    await wait(200)
    void voice('Typ dat ik om drie uur kom in het bericht aan hem.')
    await wait(100)
    const began = Date.now()
    await voice('Nee, ik bedoel Berry.')
    assert.ok(await until(() => motor.did.includes('click Berry'), 2500))
    assert.ok(Date.now() - began < 2500)
    assert.match(claude.got.at(-1), /broke off "Open het gesprek met Barry\."/)
    assert.match(claude.got.at(-1), /not started: "Typ dat ik om drie uur kom/)
  },
  async 'the answer is shown before the memory is cleared, and a question is kept'() {
    claude.tokens = 101_000
    claude.brain = async (words) => (/Michael/.test(words) ? LONG : WHICH)
    await voice('Wat heeft Michael geappt vandaag?')
    assert.ok(await until(() => state().answer === LONG, 2000))
    assert.ok(await until(() => claude.cleared === 1, 2000))
    claude.tokens = 101_000
    await voice('Stuur Berry dat ik later ben.')
    assert.ok(await until(() => state().answer === WHICH, 2000))
    await wait(300)
    assert.equal(claude.cleared, 1)
    assert.match(claude.got.at(-1), /memory was cleared.*Michael/s)
  },
  async 'a long answer also comes when he touched the mouse'() {
    screen.items = [button('Mail')]
    let writing = false
    claude.brain = async (words, use) => {
      await use([click('Mail')])
      writing = true
      await wait(300)
      return LONG
    }
    void voice('Open die mail van Michael en vertel wat hij wil.')
    await until(() => writing)
    motor.pause()
    assert.ok(await until(() => motor.drawn > 0, 3000))
  },
  async 'a question is not hidden by the command behind it'() {
    claude.brain = async () => {
      await wait(500)
      return WHICH
    }
    void voice('Stuur Berry dat ik later ben.')
    await wait(200)
    void voice('Zet het geluid zachter.')
    assert.ok(await until(() => bar.at(-1)?.includes(WHICH), 4000), bar.join(' | '))
    assert.match(state().lastReply, /\?$/)
  },
  async 'after a correction on the phone it still waits until he has finished'() {
    phoneOn()
    screen.items = [button('Verzenden', 0), button('Barry', 1)]
    claude.brain = async (words, use) => {
      if (/hallo/.test(words)) await use([click('Verzenden')])
      else await wait(3000)
      return 'Klaar.'
    }
    talk('Open het gesprek met Barry.', { more: true })
    await wait(500)
    talk('Nee, ik bedoel Berry, stuur hem hallo.', { more: true })
    await wait(1500)
    assert.equal(motor.review, null)
    talk('En zeg dat ik later kom.')
    await wait(1200)
    assert.equal(motor.review, null)
    assert.ok(await until(() => claude.got.some((text) => /later kom/.test(text)), 3000))
  },
  async 'after a direct command Claude gets the new picture'() {
    phoneOn()
    screen.items = [button('oud', 0, 'row')]
    screen.effect = () => void (screen.items = [button('nieuw', 0, 'row')])
    const pressed = Date.now() - 3000
    talk('Scroll naar beneden.', { more: true, ms: 300, pressed })
    await wait(150)
    talk('Klik op de tweede van boven.', { ms: 400, pressed })
    await until(() => claude.got.length === 1)
    assert.match(claude.got[0], /"nieuw"/)
  },
  async 'every command keeps its own reply'() {
    screen.items = [button('Knop')]
    claude.brain = async (words, use) => {
      await wait(200)
      await use([click('Knop')])
      return 'Het bericht staat klaar.'
    }
    void voice('Zet een berichtje voor Berry klaar in WhatsApp.')
    await wait(150)
    void voice('Zet het geluid harder.')
    await until(() => dive.story.done.length === 2)
    assert.deepEqual(dive.story.done.map(({ said, reply }) => [said.slice(0, 6), reply]), [['Zet ee', 'Het bericht staat klaar.'], ['Zet he', 'Klaar.']])
  },
  async 'a job that was just finished does not speak for the next one'() {
    screen.items = [button('Barry')]
    screen.effect = () => void (screen.title = 'Barry')
    claude.brain = async (words, use) => {
      if (/ik bedoel/.test(words)) return 'Welke Berry bedoel je?'
      await use([click('Barry')], 'Barry staat open.')
    }
    void voice('Open het gesprek met Barry.')
    await until(() => state().finished !== null)
    void voice('Nee, ik bedoel Berry.')
    await until(() => claude.got.length === 2)
    await quiet()
    assert.equal(bar.at(-1), 'Welke Berry bedoel je?')
  },
  async 'pieces of one sentence go as one command'() {
    claude.brain = async () => {
      await wait(300)
      return 'Klaar.'
    }
    void voice('Maak een lijstje voor de vergadering.')
    await wait(50)
    void voice('Stuur Berry een berichtje.')
    await wait(50)
    void voice('Dat ik er om drie uur ben.')
    await until(() => claude.got.length === 2)
    assert.match(claude.got[1], /Stuur Berry een berichtje\. Dat ik er om drie uur ben\./)
    await quiet()
    assert.equal(claude.got.length, 2)
  },
  async 'a direct command that got halfway is not done twice'() {
    screen.items = [button('Opslaan')]
    claude.brain = async () => 'Klaar.'
    const { effect } = screen
    dive.lookNames()
    await wait(60)
    screen.effect = (...what) => {
      effect(...what)
      screen.items = []
    }
    await voice('Klik op Opslaan en minimaliseer.')
    await quiet()
    // Both worked here. Now the second one has nothing to click on.
    screen.items = [button('Opslaan', 0), button('Sluiten', 1)]
    dive.lookNames()
    await wait(60)
    await voice('Klik op Opslaan en klik op Sluiten.')
    await until(() => claude.got.length === 1, 9000)
    assert.match(claude.got[0], /steps are done already.*Opslaan/)
  },
  async 'a drawing goes to the hands, while the motor runs, and never to the overlay'() {
    let told = ''
    Object.assign(screen, { process: 'mspaint', app: 'Paint' })
    claude.brain = async (words, use) => (told = await use([{ paint: { strokes: [{ box: [300, 300, 700, 600] }, { oval: [450, 400, 550, 500] }] } }]), 'Klaar.')
    await voice('Teken een huisje met een raam in paint.')
    await quiet()
    assert.match(told, /1 of 1 steps done/)
    assert.deepEqual(hand.did.map((one) => [one.stroke.length, one.over, one.motor]), [[5, '11', 'running'], [17, '11', 'running']])
    assert.deepEqual(motor.did, [])
    assert.equal(motor.drawn, 0)
    assert.equal(motor.state, 'ready')
  },
  async 'the user takes the mouse during a drawing: everything pauses, and the next step does not run'() {
    let told = ''
    claude.brain = async (words, use) => (told = await use([{ paint: { strokes: [{ line: [[300, 300], [700, 300]] }, { line: [[300, 400], [700, 400]] }] } }, { type: 'x' }]), 'Paused.')
    void voice('Teken twee strepen in het venster hiervoor.')
    await until(() => hand.did.length === 1)
    hand.touch()
    await quiet()
    assert.match(told, /0 of 2 steps done, then: Paused: the user has control/)
    assert.deepEqual([hand.did.length, hand.down, motor.did.join()], [1, false, ''])
    // Once more: the hands let nothing through while the motor is paused.
    assert.equal(motor.state, 'paused')
  },
  async 'a spoken stop lets go at once'() {
    hand.ms = 3000
    claude.brain = async (words, use) => (await use([{ paint: { strokes: [{ line: [[300, 300], [700, 300]] }] } }]), 'x')
    void voice('Teken een lange streep in het venster hiervoor.')
    await until(() => hand.down)
    const from = Date.now()
    void voice('Stop.')
    await until(() => !hand.down, 1000)
    assert.ok(Date.now() - from < 100, `it took ${Date.now() - from} ms`)
    await quiet()
    assert.equal(hand.did.length, 0)
  },
  async 'from a phone a drawing asks nothing'() {
    phoneOn()
    Object.assign(screen, { process: 'schets', app: 'Schets' })
    const line = (y) => ({ paint: { strokes: [{ line: [[300, y], [700, y]] }] } })
    claude.brain = async (words, use) => (await use([line(300), line(400)]), await use([line(500)]), 'Klaar.')
    talk('Teken drie strepen in schets voor mij.')
    await until(() => hand.did.length === 3, 5000)
    assert.deepEqual([hand.did.length, motor.review], [3, null])
  },
  async 'a no by accident, and then "je hebt toestemming": the same question does not come again'() {
    screen.items = [button('Verwijderen', 0), button('Betalen', 1)]
    dive.lookNames()
    await wait(60)
    claude.brain = async (words, use) => (await use([{ click_name: { name: /betaal/i.test(words) ? 'Betalen' : 'Verwijderen' } }]), 'Klaar.')
    void voice('Gooi het oude concept maar weg voor mij.')
    assert.ok(await until(() => motor.review !== null, 4000), 'the question never came')
    await voice('Nee')
    await quiet()
    const before = motor.did.length
    void voice('Ik kon niet antwoorden, maar je hebt toestemming.')
    await until(() => motor.did.length > before, 4000)
    await quiet()
    assert.deepEqual([motor.did.slice(before), motor.review], [['click Verwijderen'], null])
    // Once. The next time it asks again.
    void voice('Gooi het andere concept ook maar weg voor mij.')
    assert.ok(await until(() => motor.review !== null, 4000), 'the second question never came')
  },
  async 'a stroke on a button, and one in a terminal, are refused'() {
    const told = []
    screen.items = [{ ...button('Verwijderen'), x: 300, y: 300 }]
    claude.brain = async (words, use) => {
      told.push(await use([{ paint: { strokes: [{ line: [[600, 600], [700, 700]] }, { line: [[300, 300]] }] } }]))
      Object.assign(screen, { process: 'WindowsTerminal', items: [] })
      told.push(await use([{ paint: { strokes: [{ line: [[600, 600], [700, 700]] }] } }]))
      return 'Dat kan niet.'
    }
    await voice('Teken iets over het hele scherm heen.')
    await quiet()
    assert.match(told[0], /stroke 2 starts on the button "Verwijderen"/)
    assert.match(told[1], /that is a terminal/)
    assert.equal(hand.did.length, 0)
  },
  async 'a click with Ctrl is checked like any other, and zoom and hover go to the hands'() {
    screen.items = [button('Verzenden', 0), button('Rij', 1, 'row')]
    dive.lookNames()
    await wait(60)
    claude.brain = async (words, use) => (await use([{ click_name: { name: 'Rij', hold: ['Ctrl'] } }, { scroll: { x: 500, y: 500, direction: 'up', amount: 3, hold: ['Ctrl'] } }, { scroll: { x: 500, y: 500, direction: 'right' } }, { hover: { x: 200, y: 200 } }, { click_name: { name: 'Verzenden', hold: ['Shift'] } }]), 'Klaar.')
    void voice('Selecteer de rij erbij, zoom in en verstuur het dan.')
    assert.ok(await until(() => motor.review !== null, 5000), 'the question never came')
    assert.equal(motor.asked, 'Klik: Verzenden')
    assert.deepEqual(hand.did.map(({ click, wheel, hover, steps, sideways, hold }) => (click ? `click ${hold}` : wheel ? `wheel ${steps}${sideways ? ' sideways' : ''}${hold ? ` ${hold}` : ''}` : `hover ${hover}`)), ['click Ctrl', 'wheel 3 Ctrl', 'wheel 5 sideways', 'hover 200,200'])
  },
  async 'the same steps that changed nothing are not done again'() {
    const told = []
    screen.items = [button('Laden')]
    screen.effect = () => {}
    dive.lookNames()
    await wait(60)
    claude.brain = async (words, use) => {
      for (let i = 0; i < 3; i++) told.push(await use([{ click_name: { name: 'Laden' } }]))
      return 'Het lukt niet.'
    }
    await voice('Laad de gegevens nog een keer in voor mij.')
    await quiet()
    assert.match(told[0], /NOTHING CHANGED/)
    assert.match(told[1], /^Not done again/)
    assert.equal(motor.did.filter((what) => what === 'click Laden').length, 2)
  },
  async 'yes, please is a yes'() {
    screen.items = [button('Verzenden')]
    dive.lookNames()
    await wait(60)
    void voice('Klik op verzenden.')
    await until(() => motor.review !== null)
    await wait(450)
    dive.handle('Ja lekker', { mine: state().stops, saidAt: Date.now() })
    await wait(150)
    assert.ok(motor.review !== null, 'the question went away')
    await dive.handle('Ja graag', { mine: state().stops, saidAt: Date.now() })
    await until(() => motor.did.length === 1)
    assert.deepEqual(motor.did, ['yes: Klik: Verzenden'])
  },
  async 'a small command gets nothing of a big job'() {
    screen.items = [button('Plus')]
    claude.brain = async (words, use) => void (await use([click('Plus')])) ?? 'Klaar.'
    await voice('Druk eens op dat plusje bij het aantal.')
    await quiet()
    assert.doesNotMatch(claude.got[0], /big job/i)
    assert.deepEqual([claude.gears, claude.inside, claude.sentBack], [[], [], []])
  },
  async 'a big job gets its rules, more thinking and shows where it is'() {
    phoneOn()
    screen.items = [button('Kubus'), button('Kleur', 1)]
    const seen = []
    claude.brain = async (words, use) => {
      if (/laatste/.test(words)) return 'Klaar.'
      await use([click('Kubus')], undefined, { plan: ['Kubus neerzetten', 'Kleur kiezen'], part: 1 })
      seen.push(phone.status)
      await use([click('Kleur')], undefined, { part: 2 })
      seen.push(phone.status)
      await use([])
      return 'Er staat een rode kubus in Blender.'
    }
    await voice('Maak een plaatje van een rode kubus in Blender.')
    await quiet()
    assert.match(claude.got[0], /This is a big job/)
    assert.deepEqual(seen, ['1/2 Kubus neerzetten', '2/2 Kleur kiezen'])
    assert.ok(bar.includes('2/2 Kleur kiezen'))
    assert.equal(state().lastReply, 'Er staat een rode kubus in Blender.')
    await voice('Wat is het laatste bericht van Sanne?')
    await quiet()
    assert.deepEqual(claude.gears, ['medium', 'low'])
    assert.doesNotMatch(claude.got[1], /not finished/)
  },
  async 'a command that grows becomes a big job, in the same turn'() {
    screen.items = [button('Plus')]
    claude.brain = async (words, use) => {
      if (/Before you stop/.test(words)) return 'Er staan er elf.'
      for (let i = 0; i < 11; i++) await use([click('Plus')])
      return 'Klaar.'
    }
    await voice('Zet het aantal op elf.')
    await until(() => claude.results === 1, 15_000)
    await quiet()
    assert.deepEqual(claude.gears, ['medium'])
    assert.equal(claude.inside.filter((text) => /This is a big job/.test(text)).length, 1)
    assert.match(claude.sentBack[0], /compare the whole result with what he asked: "Zet het aantal op elf\."/)
    assert.equal(motor.did.length, 11)
    assert.equal(state().lastReply, 'Er staan er elf.')
  },
  async 'what he says during a big job comes in between two calls'() {
    phoneOn()
    screen.items = [button('Kubus')]
    claude.brain = async (words, use) => {
      await use([click('Kubus')], undefined, { plan: ['Kubus', 'Kleur'], part: 1 })
      await wait(400)
      await use([click('Kubus')], undefined, { part: 2 })
      await use([])
      return /blauw/.test(claude.inside.join()) ? 'Hij is blauw.' : 'Hij is rood.'
    }
    void voice('Maak een plaatje van een rode kubus in Blender.')
    await until(() => motor.did.length === 1)
    await voice('Maak hem toch maar blauw.')
    assert.equal(phone.reply, 'Dat neem ik mee.')
    await quiet()
    assert.equal(state().lastReply, 'Hij is blauw.')
    assert.deepEqual([claude.got.length, claude.results], [1, 1])
    assert.match(claude.inside[0], /^\[Said while you work.*\]\nMaak hem toch maar blauw\.$/s)
  },
  async 'talking breaks off a long list after the step that runs, also in a small job'() {
    phoneOn()
    screen.items = Array.from({ length: 9 }, (_, i) => button(`Stukje ${i + 1}`, i))
    const told = []
    claude.brain = async (words, use) => {
      told.push(await use(screen.items.map(({ name }) => click(name))))
      told.push(await use([click('Stukje 9')]))
      return 'Klaar.'
    }
    void voice('Leg de stukjes neer.')
    await until(() => motor.did.length === 2)
    await voice('Alleen het laatste stukje nog.')
    assert.match(phone.reply, /^Gehoord/)
    assert.ok(bar.some((text) => /^Gehoord: Alleen/.test(text)))
    const { length } = motor.did
    await quiet()
    assert.ok(length <= 4, motor.did.join())
    assert.equal(motor.did.at(-1), 'click Stukje 9')
    assert.ok(motor.did.length <= length + 2, motor.did.join())
    assert.match(told[0], /^\d of 9 steps done\. The user said something, so the rest was not done yet: .*Stukje 8/)
    assert.match(claude.inside[0], /Alleen het laatste stukje nog\.$/)
    assert.deepEqual([claude.got.length, state().lastReply], [1, 'Klaar.'])
  },
  async 'talking: a short list is just finished, and the words are a command of their own'() {
    screen.items = [button('Een'), button('Twee', 1), button('Drie', 2)]
    claude.brain = async (words, use) => (/Klik/.test(words) ? (await use([click('Een'), click('Twee'), click('Drie')]), 'Geklikt.') : 'Dinsdag.')
    void voice('Klik ze alle drie even aan.')
    await until(() => motor.did.length === 1)
    await voice('Welke dag is het morgen?')
    await until(() => claude.got.length === 2)
    await quiet()
    assert.deepEqual(motor.did, ['click Een', 'click Twee', 'click Drie'])
    assert.equal(state().lastReply, 'Dinsdag.')
  },
  async 'talking: badly heard words and "daarna" break nothing off'() {
    screen.items = Array.from({ length: 8 }, (_, i) => button(`Knop ${i + 1}`, i))
    claude.brain = async (words, use) => (/Druk/.test(words) && (await use(screen.items.map(({ name }) => click(name)))), 'Klaar.')
    void voice('Druk ze allemaal in.')
    await until(() => motor.did.length === 1)
    await dive.handle('Bla bloe blie.', { mine: state().stops, saidAt: Date.now() - 900, sure: -2 })
    await quiet()
    assert.equal(motor.did.length, 8)
  },
  async 'talking ends a wait, and a big job does not count that as going wrong'() {
    const told = []
    claude.brain = async (words, use) => {
      for (let i = 0; i < 2; i++) told.push(await use([{ wait_for: { name: 'Klaar met laden', seconds: 20 } }], undefined, { plan: ['Wachten', 'Kijken'], part: 1 }))
      return 'Goed?'
    }
    void voice('Maak een plaatje van een kubus in Blender.')
    await until(() => claude.got.length === 1)
    await wait(600)
    const began = Date.now()
    await voice('Doe maar een bol.')
    await until(() => told.length === 1, 3000)
    assert.ok(Date.now() - began < 2500, 'it went on waiting')
    assert.match(told[0], /^0 of 1 steps done\. The user said something/)
    assert.equal(dive.theJob().failed, 0)
    await voice('Stop.')
  },
  async 'a program that starts behind the other windows is brought to the front'() {
    // It is not open yet, and its window comes up behind the one that is there.
    screen.closed = true
    globalThis.STARTED = () => void setTimeout(() => (screen.behind = { id: '77', app: 'Kladblok', process: 'kladblok', title: 'Kladblok' }), 300)
    const began = Date.now()
    let told = ''
    claude.brain = async (words, use) => ((told = await use([{ open_app: 'Kladblok' }])), 'Klaar.')
    await voice('Zou je voor mij even het kladblok willen starten?')
    await quiet()
    assert.match(told, /^1 of 1 steps done/)
    assert.equal(screen.hwnd, 77)
    assert.ok(Date.now() - began < 5000, String(Date.now() - began))
  },
  async 'OK is not asked when he said it himself, and it is when he did not or is on his phone'() {
    screen.items = [button('OK')]
    claude.brain = async (words, use) => (await use([click('OK')]), 'Klaar.')
    await voice('Rond de puzzel af en klik dan op OK.')
    await quiet()
    assert.deepEqual([motor.did, motor.review], [['click OK'], null])
    void voice('Rond het nu maar voor mij af.')
    assert.ok(await until(() => motor.review !== null, 3000))
    await wait(1500)
    await voice('Druk maar oké.')
    await until(() => motor.did.length === 2)
    assert.deepEqual(motor.did.slice(1), ['yes: Klik: OK'])
    await quiet()
    phoneOn()
    talk('Rond de puzzel af en klik dan op OK.')
    assert.ok(await until(() => phone.review, 4000), 'the phone was not asked')
  },
  async 'a page that moves a little does not hold up a short wait, and a long wait goes on'() {
    screen.moving = 0.1
    const took = []
    claude.brain = async (words, use) => {
      const began = Date.now()
      const told = await use([{ wait_for: { still: true, ...(/lang/.test(words) ? { seconds: 12 } : {}) } }])
      took.push([Date.now() - began, /^1 of 1/.test(told)])
      return 'Klaar.'
    }
    await voice('Wacht op die pagina voor mij.')
    await quiet()
    assert.ok(took[0][1] && took[0][0] < 5000, String(took))
    void voice('Kijk nu lang naar die pagina.')
    await wait(5000)
    assert.equal(took.length, 1)
  },
  async 'a question during a job gets its answer at once, and the job goes on'() {
    phoneOn()
    screen.items = [button('Kubus')]
    let shown = ''
    claude.brain = async (words, use) => {
      await use([click('Kubus')], undefined, { plan: ['Kubus', 'Kleur'], part: 1 })
      await wait(400)
      await use([click('Kubus')], undefined, { part: 2 })
      claude.say('Hij wordt rood.')
      await wait(150)
      shown = phone.reply
      await use([click('Kubus')], undefined, { part: 2 })
      claude.say('Even kijken.')
      await wait(100)
      shown += ` ${phone.reply}`
      await use([])
      return 'Klaar.'
    }
    void voice('Maak een plaatje van een kubus in Blender.')
    await until(() => motor.did.length === 1)
    await voice('Welke kleur wordt hij?')
    await quiet()
    assert.equal(shown, 'Hij wordt rood. Hij wordt rood.')
    assert.equal(motor.did.length, 3)
    assert.match(claude.inside[0], /When it is a question, first answer it/)
  },
  async 'waar ben je is answered at once and without Claude'() {
    phoneOn()
    screen.items = [button('Kubus')]
    claude.brain = async (words, use) => {
      await use([click('Kubus')], undefined, { plan: ['Kubus neerzetten', 'Kleur kiezen'], part: 1 })
      await wait(1500)
      await use([click('Kubus')], undefined, { part: 2 })
      await use([])
      return 'Klaar.'
    }
    void voice('Maak een plaatje van een rode kubus in Blender.')
    await until(() => motor.did.length === 1)
    const began = Date.now()
    await voice('Waar ben je?')
    assert.ok(Date.now() - began < 200)
    assert.equal(phone.reply, 'Deel 1 van 2: Kubus neerzetten. Net begonnen. Hierna: Kleur kiezen.')
    await voice('Zet het geluid zachter.')
    assert.ok(motor.did.includes('sound softer'))
    await quiet()
    assert.deepEqual(claude.inside, [])
  },
  async 'after stop and ga door it goes on where it was'() {
    screen.items = [button('Kubus')]
    claude.brain = async (words, use) => {
      if (/door/.test(words)) return void (await use([click('Kubus')], undefined, { part: 2 })) ?? void (await use([])) ?? 'Af.'
      await use([click('Kubus')], undefined, { plan: ['Kubus', 'Kleur'], part: 2, note: 'De map heet Werk' })
      await wait(5000)
      return 'nooit'
    }
    void voice('Maak een plaatje van een rode kubus in Blender.')
    await until(() => motor.did.length === 1)
    await voice('Stop.')
    await quiet()
    await voice('Ga door.')
    await quiet()
    assert.match(claude.got[1], /Go on with this big job\..*He asked: "Maak een plaatje van een rode kubus in Blender\.".*1\. "Kubus" \(done\) 2\. "Kleur" \(this one was going on\).*De map heet Werk/s)
    assert.equal(state().lastReply, 'Af.')
    assert.deepEqual(claude.gears, ['medium'])
  },
  async 'a correction is worked in, and the job goes on'() {
    screen.items = [button('Rood'), button('Blauw', 1)]
    claude.brain = async (words, use) => {
      if (/blauw/i.test(words)) return void (await use([click('Blauw')], undefined, { part: 2 })) ?? void (await use([])) ?? 'Blauw nu.'
      await use([click('Rood')], undefined, { plan: ['Kubus', 'Kleur'], part: 2 })
      await wait(5000)
      return 'nooit'
    }
    void voice('Maak een plaatje van een kubus in Blender.')
    await until(() => motor.did.length === 1)
    await voice('Nee, niet rood maar blauw.')
    assert.ok(await until(() => motor.did.includes('click Blauw'), 2500))
    await quiet()
    assert.match(claude.got[1], /broke off this big job to put something right.*Later he said: "Nee, niet rood maar blauw\."/s)
    assert.equal(state().lastReply, 'Blauw nu.')
  },
  async 'when its time is up it asks, and a yes gives it the same again'() {
    screen.items = [button('Kubus')]
    let calls = 0
    claude.brain = async (words, use) => {
      if (calls) return void (await use([click('Kubus')], undefined, { part: 2 })) ?? void (await use([])) ?? 'Af.'
      for (;;) {
        await use([click('Kubus')], undefined, { plan: ['Kubus', 'Kleur'], part: 1 })
        dive.theJob().limits = { rounds: 3, ms: 1e9, part: 99, failed: 99 }
        calls++
      }
    }
    await voice('Maak een plaatje van een kubus in Blender.')
    await quiet()
    assert.equal(calls, 3)
    assert.equal(bar.at(-1), 'Ik ben bij deel 1 van 2: Kubus. Zal ik doorgaan?')
    await voice('Ja.')
    await quiet()
    assert.match(claude.got[1], /Go on with this big job/)
    assert.equal(state().lastReply, 'Af.')
  },
  async 'after nee to that question the job is over'() {
    screen.items = [button('Kubus')]
    claude.brain = async (words, use) => {
      if (/Nee/.test(words)) return 'Goed, ik laat het zo.'
      await use([click('Kubus')], undefined, { plan: ['Kubus', 'Kleur'], part: 1 })
      return 'Welke kleur wil je?'
    }
    await voice('Maak een plaatje van een kubus in Blender.')
    await quiet()
    assert.equal(claude.sentBack.length, 0)
    await voice('Nee, laat het maar zo.')
    await quiet()
    assert.doesNotMatch(claude.got[1], /big job/i)
    assert.equal(dive.theJob(), null)
  },
  async 'a part that keeps going wrong stops the job'() {
    screen.items = [button('Kubus')]
    let told = ''
    claude.brain = async (words, use) => {
      for (let i = 0; i < 12; i++) {
        told = await use([click('Bestaat niet')], undefined, { plan: ['Kubus', 'Kleur'], part: 1 })
        if (/keeps going wrong/.test(told)) return 'Ik vind de knop niet, ook niet in het menu. Wat zal ik doen?'
      }
    }
    dive.setRemote(null)
    void voice('Maak een plaatje van een kubus in Blender.')
    assert.ok(await until(() => /keeps going wrong/.test(told), 25_000))
    await quiet()
    assert.match(state().lastReply, /Wat zal ik doen\?$/)
    assert.equal(dive.theJob().asked, true)
  },
  async 'it does not stop before all parts were done'() {
    screen.items = [button('Kubus')]
    claude.brain = async (words, use) => {
      if (/parts that you did not start/.test(words)) return void (await use([click('Kubus')], undefined, { part: 3 })) ?? void (await use([])) ?? 'Alles staat er.'
      await use([click('Kubus')], undefined, { plan: ['Kubus', 'Kleur', 'Opslaan'], part: 1 })
      return 'Klaar!'
    }
    await voice('Maak een plaatje van een kubus in Blender.')
    await quiet()
    assert.match(claude.sentBack[0], /"Kleur", "Opslaan"/)
    assert.equal(state().lastReply, 'Alles staat er.')
  },
  async 'a phone that is away holds the job still, and it goes on after that'() {
    let there = true
    dive.setRemote({ state: phone, connected: () => there, update: (change) => Object.assign(phone, change), sweep() {}, close() {} })
    screen.items = [button('A'), button('B', 1)]
    let told = ''
    claude.brain = async (words, use) => {
      await use([click('A')], undefined, { plan: ['A', 'B'], part: 1 })
      there = false
      dive.phoneHooks.gone()
      told = await use([click('B')], undefined, { part: 2 })
      await use([click('B')], undefined, { part: 2 })
      await use([])
      return 'Af.'
    }
    talk('Maak een plaatje van een kubus in Blender.')
    await until(() => !there)
    await wait(3300)
    assert.deepEqual(motor.did, ['click A'])
    there = true
    assert.ok(await until(() => state().lastReply === 'Af.', 3000))
    assert.match(told, /^0 of 1 steps done\. The phone of the user was away/)
    assert.deepEqual(motor.did, ['click A', 'click B'])
  },
  async 'a small command still stops when the phone has gone'() {
    let there = true
    dive.setRemote({ state: phone, connected: () => there, update: (change) => Object.assign(phone, change), sweep() {}, close() {} })
    claude.brain = async () => void (await wait(4000)) ?? 'Klaar.'
    talk('Open het gesprek met Barry.')
    await until(() => claude.got.length === 1)
    there = false
    dive.phoneHooks.gone()
    assert.ok(await until(() => state().stops === 1, 1000))
  },
  async 'stop also ends what was still on its way to Claude'() {
    screen.items = [button('A')]
    claude.asides = false
    claude.brain = async (words, use) => {
      if (/hallo/.test(words)) return 'Hallo.'
      if (/blauw/.test(words)) return void (await use([click('A')])) ?? 'dit hoort niemand'
      await use([click('A')], undefined, { plan: ['A', 'B'], part: 1 })
      await wait(300)
      await use([click('A')], undefined, { part: 1 })
      await wait(5000)
      return 'nooit'
    }
    void voice('Maak een plaatje van een kubus in Blender.')
    await until(() => motor.did.length === 1)
    void voice('Maak hem blauw.')
    await until(() => motor.did.length === 2)
    await wait(150)
    await voice('Stop.')
    await wait(20)
    void voice('Zeg eens hallo.')
    assert.ok(await until(() => state().lastReply === 'Hallo.', 4000), state().lastReply)
    await quiet()
    // The turn of the late words did nothing, and its result was not taken for that of "hallo".
    assert.deepEqual(motor.did, ['click A', 'click A'])
    assert.equal(claude.results, 3)
    assert.deepEqual(dive.story.done.map(({ reply }) => reply), ['Gepauzeerd. Zeg ga door.', 'Hallo.'])
  },
  async 'daarna waits for the end of the job'() {
    screen.items = [button('Kubus')]
    claude.brain = async (words, use) => {
      if (/mail/.test(words)) return 'De mail staat open.'
      await use([click('Kubus')], undefined, { plan: ['Kubus', 'Kleur'], part: 1 })
      await wait(400)
      await use([click('Kubus')], undefined, { part: 2 })
      await use([])
      return 'Af.'
    }
    void voice('Maak een plaatje van een kubus in Blender.')
    await until(() => motor.did.length === 1)
    await voice('Daarna open je de mail van Michael.')
    await until(() => claude.got.length === 2)
    await quiet()
    assert.deepEqual(claude.inside, [])
    assert.deepEqual(dive.story.done.map(({ reply }) => reply), ['Af.', 'De mail staat open.'])
  },
  async 'going on with a full memory starts from the card'() {
    screen.items = [button('Kubus')]
    claude.brain = async (words, use) => {
      if (/Ja/.test(words)) return void (await use([click('Kubus')], undefined, { part: 2 })) ?? void (await use([])) ?? 'Af.'
      await use([click('Kubus')], undefined, { plan: ['Kubus', 'Kleur'], part: 1 })
      claude.tokens = 200_000
      return 'Wil je hem rood?'
    }
    await voice('Maak een plaatje van een kubus in Blender.')
    await quiet()
    assert.equal(claude.cleared, 0)
    await voice('Ja.')
    await until(() => state().lastReply === 'Af.', 4000)
    assert.equal(claude.cleared, 1)
    assert.match(claude.got[1], /memory was cleared.*Go on with this big job.*Your plan: 1\. "Kubus" \(this one was going on\) 2\. "Kleur"/s)
  },
  async 'after a big job the memory stays for a while'() {
    screen.items = [button('Kubus')]
    claude.tokens = 200_000
    claude.brain = async (words, use) => {
      if (/groter/.test(words)) return 'Groter.'
      await use([click('Kubus')], undefined, { plan: ['Kubus', 'Kleur'], part: 2 })
      return 'Af.'
    }
    await voice('Maak een plaatje van een kubus in Blender.')
    await quiet()
    await wait(300)
    assert.equal(claude.cleared, 0)
    await voice('Maak hem groter.')
    await until(() => claude.cleared === 1, 2000)
    assert.equal(claude.cleared, 1)
    assert.match(claude.got[1], /Maak hem groter/)
  },
}

const [, , wanted] = process.argv
if (wanted === '--namen') {
  print(JSON.stringify(Object.keys(scenarios)))
  process.exit(0)
}
try {
  await scenarios[wanted]()
  process.exit(0)
} catch (error) {
  print(`${error.message}\n  bar: ${bar.join(' | ')}\n  did: ${motor.did.join(' | ')}\n  claude got: ${claude.got.map((text) => text.split('\n\n[')[0]).join('\n    ')}\n  ${JSON.stringify(state())}`)
  process.exit(1)
}
