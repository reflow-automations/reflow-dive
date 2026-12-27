/**
 * Simple commands that need no thinking, so they run at once without asking Claude. Only
 * when the whole phrase fits exactly. Everything else goes to Claude as before. Nothing in here
 * sends or deletes, and every step still passes the same checks as a step from Claude.
 */

import { resolveApp, soundsLikeApp } from './apps.mjs'
import { siteSteps } from './sites.mjs'
import { nameIn } from './windows.mjs'

/** A minus stays a word, so "-5" is never taken for 5. */
const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[-−–](?=\d)/g, ' min ').replace(/[^\p{L}\p{N}+&' ]/gu, ' ').replace(/\s+/g, ' ').trim()

/** Words around a command that change nothing. A question only counts with one of the last three. */
const BEFORE = /^(?:oke|ok|hey|he|claude|nou|en|dan|nu|please|and|now|ja|kun je|kan je|wil je|zou je|can you)(?: (?:even|eens|voor mij|please|nu))* (?=\S)/
const AFTER = / (?:voor mij|voor me|even|eens|maar|alsjeblieft|graag|nu|for me|please|now)$/
const ASKED = /^(?:(?:oke|ok|hey|he|claude|nou|en) )*(?:kun|kan|wil|zou|can) (?:je|you) /
function bare(text) {
  let said = plain(text)
  for (let before = ''; before !== said; ) {
    before = said
    // "Kun je Slack openen" is "open Slack".
    said = said.replace(BEFORE, '').replace(AFTER, '').replace(/^(.+) (?:openen|opstarten|starten)$/, 'open $1')
  }
  return said
}

const TAB = '(?:tabblad|tab|tap|tappblad)'
/**
 * [pattern, steps, options]. `where`: only in a browser, or only outside one. `again`: "nog een
 * keer" may repeat it. A paste or a closed tab is never repeated by itself.
 */
const TABLE = [
  [`(?:open )?(?:een )?(?:nieuw|nieuwe|new) ${TAB}`, { keys: ['Ctrl', 't'] }, { where: 'browser' }],
  [`(?:ga )?(?:naar )?(?:het |de |the )?(?:volgend|volgende|next) ${TAB}`, { keys: ['Ctrl', 'Tab'] }, { where: 'browser', again: true }],
  [`(?:ga )?(?:naar )?(?:het |de |the )?(?:vorig|vorige|previous) ${TAB}`, { keys: ['Ctrl', 'Shift', 'Tab'] }, { where: 'browser', again: true }],
  [`(?:sluit|close) (?:dit|deze|this) ${TAB}`, { keys: ['Ctrl', 'w'] }, { where: 'browser' }],
  [`(?:open )?(?:dat|het laatste|het gesloten) ${TAB} (?:terug|weer|opnieuw)(?: open)?`, { keys: ['Ctrl', 'Shift', 't'] }, { where: 'browser' }],
  ['(?:ga |een pagina |ga een pagina )?terug|(?:ga )?(?:naar )?(?:de )?vorige pagina|go back', { keys: ['Alt', 'Left'] }, { where: 'browser', again: true }],
  ['(?:vernieuw|ververs|herlaad|refresh|reload)(?: (?:de|deze|the|this) (?:pagina|page|site))?', { keys: ['Ctrl', 'r'] }, { where: 'browser' }],
  ['(?:ga |scroll )?helemaal (?:naar )?(?:boven|omhoog)|(?:ga )?naar het begin van de pagina', { keys: ['Ctrl', 'Home'] }],
  ['(?:ga |scroll )?helemaal (?:naar )?(?:beneden|onder|onderen|omlaag)|(?:ga )?naar het einde? van de pagina', { keys: ['Ctrl', 'End'] }],
  ['(?:(?:druk|klik) op |druk )?(?:de )?(?:escape|esc)(?:-?toets| toets| knop)?', { keys: ['Escape'] }],
  ['druk op (?:de )?tab(?:-?toets| toets)?', { keys: ['Tab'] }, { again: true }],
  ['(?:een )?(?:pagina|page) (?:omlaag|naar beneden|down)', { keys: ['PageDown'] }, { again: true }],
  ['(?:een )?(?:pagina|page) (?:omhoog|naar boven|up)', { keys: ['PageUp'] }, { again: true }],
  ['(?:zoom (?:een stukje |iets |wat )?in|zoom in)', { keys: ['Ctrl', '='] }, { where: 'browser', again: true }],
  ['(?:zoom (?:een stukje |iets |wat )?uit|zoom out)', { keys: ['Ctrl', '-'] }, { where: 'browser', again: true }],
  ['(?:zoom (?:terug|normaal)|normale grootte)', { keys: ['Ctrl', '0'] }, { where: 'browser' }],
  ['(?:zet (?:het |dit )?op |ga naar )?(?:volledig scherm|full ?screen)|(?:volledig scherm|full ?screen) (?:uit|weg)', { keys: ['F11'] }, { where: 'browser' }],
  ['(?:maximaliseer|maximize)(?: (?:dit|het|this|the)(?: (?:venster|scherm|window))?)?|maak (?:dit|het) venster (?:zo )?groot(?: mogelijk)?', { arrange: { to: 'full' } }],
  ['(?:kopieer|copy)(?: (?:dit|dat|het|this|that))?', { keys: ['Ctrl', 'c'] }],
  ['(?:plak|paste)(?: (?:dit|dat|het|hier|this|that|it))*', { keys: ['Ctrl', 'v'] }],
  ['selecteer alles|alles selecteren|select all', { keys: ['Ctrl', 'a'] }],
  ['(?:sla (?:dit |dat |het )?op|opslaan|bewaar(?: (?:dit|dat|het))?|save(?: this)?)', { keys: ['Ctrl', 's'] }, { where: 'program' }],
  ['(?:minimaliseer|verklein|minimize)(?: (?:dit|het|this|the) (?:venster|scherm|window))|minimaliseer(?: dit| dat)?|minimize', { minimize: true }],
  ['(?:(?:zet )?(?:het |de )?(?:geluid|volume|muziek) )?(?:een stuk |veel )?(?:harder|luider)|(?:zet )?(?:het )?volume (?:omhoog|hoger)|louder|volume up', { sound: { what: 'louder', times: 5 } }, { again: true }],
  ['(?:(?:zet )?(?:het |de )?(?:geluid|volume|muziek) )?(?:een stuk |veel )?zachter|(?:zet )?(?:het )?volume (?:omlaag|lager)|volume down', { sound: { what: 'softer', times: 5 } }, { again: true }],
  ['(?:zet )?(?:het )?geluid uit|demp(?: het geluid)?|geluid dempen|mute the sound', { sound: { what: 'off' } }],
  ['(?:zet )?(?:het )?geluid (?:weer )?aan', { sound: { what: 'on' } }],
  ['(?:zet )?(?:de )?muziek (?:uit|op pauze|stil|pauzeren)|(?:pauzeer|stop) de (?:muziek|video)|(?:zet )?(?:de )?video (?:op pauze|stil)', { sound: { what: 'pause' } }],
  ['(?:zet )?(?:de )?muziek (?:weer )?aan|speel (?:de )?(?:muziek|video) (?:weer )?(?:af|verder)|(?:de )?(?:muziek|video) (?:hervatten|afspelen)|speel (?:maar )?(?:af|verder)', { sound: { what: 'play' } }],
  ['(?:speel )?(?:het )?(?:volgend|volgende) (?:nummer|liedje|lied)|next song', { sound: { what: 'next' } }, { again: true }],
  ['(?:speel )?(?:het )?(?:vorig|vorige) (?:nummer|liedje|lied)|previous song', { sound: { what: 'previous' } }, { again: true }],
  ['(?:zet )?(?:de |je )?(?:microfoon|mic) uit|luister (?:even |nu |nu even )?niet(?: mee)?|niet (?:mee)?luisteren|stop met (?:mee)?luisteren', { microphone: false }],
  ['(?:zet )?(?:de |je )?(?:microfoon|mic) (?:weer )?aan', { microphone: true }],
  ['(?:vergrendel|lock)(?: (?:mijn|de|het|my|the))?(?: (?:pc|computer|scherm|laptop|windows|screen))?', { lock: true }],
  ['(?:haal|wis|verwijder|clear)(?: (?:de|alle|die|the|all))* (?:tekeningen|tekening|drawings)(?: weg)?', { clear_drawings: true }],
].map(([pattern, step, options]) => ({ pattern: new RegExp(`^(?:${pattern})$`), step, ...options }))

const AGAIN = /^(?:nog (?:een keer|eens|een stukje|een stuk|een beetje|verder|iets(?: verder)?|meer|een)|again|once more)$/
const NUMBER = { een: 1, one: 1, twee: 2, two: 2, drie: 3, three: 3, vier: 4 }
/** Without "een": that is also the start of "een lagere stand". */
const COUNT = { nul: 0, twee: 2, drie: 3, vier: 4, vijf: 5, zes: 6, zeven: 7, acht: 8, negen: 9, tien: 10, twintig: 20, dertig: 30, veertig: 40, vijftig: 50, zestig: 60, zeventig: 70, tachtig: 80, negentig: 90, honderd: 100 }
/** What people call the things that we draw on the screen. */
const OURS = { tekst: ['text'], cirkel: ['circle', 'outline'], pijl: ['arrow'], kader: ['box', 'outline'], streep: ['line', 'underline', 'highlight'], strep: ['line', 'underline', 'highlight'], lijn: ['line', 'underline'] }
/** A slider that sets an amount of money is no simple thing. */
const MONEY = /budget|\bbod\b|bedrag|prijs|euro|limiet|inzet|donatie|fooi|kosten|saldo|krediet|price|amount|cost|total|totaal|credit|salar|loon/
/** Names of programs that are ordinary words, or that he calls me by. Alone they do not say "open". */
const ORDINARY = /^(?:claude|instellingen|settings|camera|klok|clock|fotos?|photos|foto s|kaarten|maps|mail|agenda|weer|weather|nieuws|news|tips|telefoon|recorder|verkenner|google|start|hulp|help)$/

/** One simple command: { steps, where, again }, or null. */
function one(said, { apps = [], own = [], others = [], items = [], last = null, drawn = [] }) {
  const row = TABLE.find(({ pattern }) => pattern.test(said))
  if (row) return { steps: [row.step], where: row.where, again: row.again }
  if (AGAIN.test(said)) return last
  // "Ga naar het tabblad facturen", "open het gesprek met Berry Visser": one thing in the list fits, and nothing else.
  const tab = said.match(new RegExp(`^(?:(?:ga|spring) naar|open|pak|toon|klik op) (?:het |de )?${TAB} (?:met |van |over )?(?:de |het |mijn )?(.+)$`))
  if (tab) {
    const fits = items.filter((item) => item.kind === 'tab' && ` ${plain(item.name)} `.includes(` ${tab[1]} `))
    return fits.length === 1 && tab[1].length > 2 ? { steps: [{ click_name: { name: fits[0].name, kind: 'tab' } }] } : null
  }
  const chat = said.match(/^(?:open|ga naar|pak|toon|klik op) (?:het |de |mijn )?(?:gesprek|chat) (?:met|van) (.+)$/)
  if (chat) {
    const fits = items.filter((item) => ['row', 'item'].includes(item.kind) && plain(nameIn(item.name)) === chat[1])
    return fits.length === 1 ? { steps: [{ click_name: { name: fits[0].name, kind: fits[0].kind } }] } : null
  }
  const start = said.match(/^(?:open|start|launch)(?: de app| het programma| the app)? (.+)$/)
  const go = start ? null : said.match(/^(?:ga (?:terug )?naar|pak|toon|breng|wissel naar|switch to|go to) (.+?)(?: erbij| naar voren)?$/)
  if (start || go) {
    // "Ga naar" can be about anything, so there the name has to be spelled right and be no
    // name on the screen as well.
    const name = (start ?? go)[1]
    // A button "Instellingen" in the window in front is more likely meant than the program.
    const short = name.replace(/^(?:de|het|mijn|the|my) /, '')
    if (others.concat(items.map((item) => item.name)).some((other) => [name, short].includes(plain(other)))) return null
    // "Open de flow" is about something in front of him. Only a bare name is matched by sound.
    const guess = start && !/^(?:de|het|een|deze|dit|die|dat|mijn|the|my|this) /.test(name)
    const app = resolveApp(name, apps, own) ?? (guess ? soundsLikeApp(name, apps, own, others) : null)
    if (app) return { steps: [{ open_app: app.option ? app.said : app.name }] }
    if (start) return null
  }
  const scroll = said.match(/^(?:scroll(?: (?:een stukje|een stuk|een beetje|verder|iets|a bit|more))?(?: naar)?|(?:een stukje |verder |iets )(?:naar )?) ?(beneden|omlaag|onder|down|boven|omhoog|up)$/)
  if (scroll) return { steps: [{ scroll: { x: 0.5, y: 0.5, amount: /beneden|omlaag|onder|down/.test(scroll[1]) ? -5 : 5 } }], again: true }
  // Only when that kind of thing is drawn. "Verwijder de tekst" can be about his own document.
  const drawing = said.match(/^(?:haal|verwijder|wis|gooi|clear)(?: (?:nou|nu|maar|de|die|het|dat|deze|alle|al))* (tekst|cirkel|pijl|kader|tekening|markering|stre+p|lijn)(?:en|s)?(?: (?:van het scherm|van mijn scherm|weg|eraf))*$/)
  if (drawing && drawn.some((kind) => !OURS[drawing[1]] || OURS[drawing[1]].includes(kind))) return { steps: [{ clear_drawings: true }] }
  // The program itself is known. Which window that is gets looked up when it is done.
  const close = said.match(/^(?:sluit|close) (.+?)(?: af| dicht)?$/) ?? said.match(/^(.+) (?:af|dicht)?sluiten$/)
  if (close) {
    const name = close[1].replace(/^(?:de|het|mijn|the|my) (?:app |programma )?/, '')
    const alike = others.concat(items.filter(({ kind }) => ['tab', 'row', 'item'].includes(kind)).map((item) => item.name))
    const app = alike.some((other) => plain(other) === name) ? null : resolveApp(name, apps, own)
    if (app && !app.url && !app.option) return { steps: [{ close: app.name }] }
  }
  const slide = said.match(/^(?:(?:zet|doe|maak) )?(?:de |het |mijn )?(.+?)(?: ook| weer| nu)?(?: op| naar) (\d{1,3}|\p{L}+)(?: procent)?$/u)
  const to = slide && (/^\d/.test(slide[2]) ? Number(slide[2]) : COUNT[slide[2]])
  if (slide && to !== undefined && !MONEY.test(slide[1])) {
    const sliders = items.filter((item) => item.kind === 'slider' && plain(item.name) === slide[1])
    if (sliders.length === 1) return { steps: [{ set: { name: sliders[0].name, kind: 'slider', to } }] }
  }
  const screen = said.match(/^(?:(?:ga|kijk|switch|wissel)(?: naar| op| to)? |toon |laat )?(?:het )?(?:scherm|beeldscherm|monitor|screen) (\d|een|twee|drie|vier|one|two|three)(?: zien)?$/)
  if (screen) return { steps: [{ screen: Number(screen[1]) || NUMBER[screen[1]] }] }
  // The one thing in the list with exactly this name. Whether it is safe is looked at later.
  const click = said.match(/^(?:klik|druk|click|press)(?: op| on)? (?:(?:de |het )?(?:knop|link|tab|button) )?(.+)$/)
  if (click) {
    const fits = items.filter((item) => plain(item.name) === click[1])
    if (fits.length === 1) return { steps: [{ click_name: { name: fits[0].name, kind: fits[0].kind } }] }
  }
  return null
}

/**
 * "Open WhatsApp en stuur ...": the program that is opened first, when that is certain. It can be on
 * its way while Claude thinks about the rest. Never by sound, and never anything else than opening.
 */
export function firstPart(text, about = {}) {
  if (text.includes('?') && !ASKED.test(plain(text))) return null
  const [, first] = bare(text).match(/^(.+?) (?:en dan|en daarna|en|and then|and) \S/) ?? []
  const step = first && one(bare(first), { ...about, last: null })?.steps[0]
  return step?.open_app && plain(first).includes(plain(step.open_app)) ? step : null
}

/** What can always be done a moment too early: it opens, scrolls or shows something, and that is all. */
const HARMLESS_KEYS = /^ctrl\+(?:(?:shift\+)?tab|t|=|-|0)$/
export const harmless = (steps, text) => steps.every((step) => step.scroll || step.sound || step.screen || step.clear_drawings || (step.open_app && plain(text).includes(plain(step.open_app))) || ['tab', 'row'].includes(step.click_name?.kind) || (step.keys && HARMLESS_KEYS.test(step.keys.map((key) => key.toLowerCase()).join('+'))))

/** Nothing but the name of a program, as it stands in his Start menu. */
function onlyName(text, { apps = [], others = [], items = [], alone = true }) {
  // Right after something else it can be the end of that: "sluit ... WhatsApp".
  if (!alone) return null
  const name = plain(text).replace(/ (?:desktop|app|programma)$/, '')
  if (name.length < 5 || ORDINARY.test(name) || others.concat(items.map((item) => item.name)).some((other) => plain(other) === name)) return null
  const fits = apps.filter((app) => plain(app.name) === name)
  return fits.length === 1 ? { steps: [{ open_app: fits[0].name }] } : null
}

/** A command about a site. With his own words as he said them: a search may hold a dot or a capital. */
const site = (text, about) => {
  const steps = siteSteps(text, about)
  return steps && { steps }
}

/**
 * The steps for a simple command, or null. An array that also has `where` and `again`.
 *
 *   apps    the Start menu, as { name, id }      own    the user's own names
 *   others  names of chats, files and tabs       items  everything in the list on the screen
 *   last    the direct command before this one, when it may be repeated
 *   drawn   the kinds of our own drawings on the screen
 *   alone   nothing was said or done a moment ago
 *
 * An app is only opened when its name is known for sure, or when it sounds like one name and like
 * nothing else, also not like a name on the screen.
 */
export function quickSteps(text, about = {}) {
  if (text.length > 90) return null
  // "Zoek op Google hoe oud hij is?" has a question in it, and is a command all the same.
  if (text.includes('?') && !ASKED.test(plain(text))) {
    const asked = site(text, about)
    return asked && Object.assign([...asked.steps], { where: undefined, again: false })
  }
  const said = bare(text)
  const found = one(said, about) ?? onlyName(text, about) ?? site(text, about)
  if (found) return Object.assign([...found.steps], { where: found.where, again: Boolean(found.again) })
  // Two or three simple commands in one sentence. One of them unknown, and Claude does it all.
  const parts = said.split(/ (?:en dan|en daarna|en|and then|and) /)
  if (parts.length < 2 || parts.length > 3) return null
  const all = parts.map((part) => one(bare(part), { ...about, last: null }) ?? site(part, about))
  // Which window is in front is only known before the first one.
  if (all.some((part, i) => !part || (i > 0 && part.where) || part.steps[0].lock || part.steps[0].microphone !== undefined)) return null
  return Object.assign(all.flatMap(({ steps }) => steps), { where: all[0].where, again: false })
}
