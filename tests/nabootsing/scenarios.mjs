/**
 * What must keep going right in the order of things. Each one runs in a program of its own:
 *   node tests/nabootsing/scenarios.mjs <name> [--laat-zien]
 * All of them went wrong once, or nearly did.
 */
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { bar, button, claude, dive, hand, motor, phone, phoneOn, print, quiet, screen, state, talk, until, voice, wait } from './wereld.mjs'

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

const scenarios = {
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
    claude.brain = async (words, use) => (told = await use([{ paint: { strokes: [{ box: [300, 300, 700, 600] }, { oval: [500, 450, 50, 50] }] } }]), 'Klaar.')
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
