/**
 * A big job: more than a few calls, such as making a picture or copying ten contacts to a sheet.
 * This file keeps what the program knows about it: the parts Claude gave, where it is, what it
 * must remember, and how long it may go on by itself. Nothing in here touches the screen, and
 * nothing goes to disk.
 */

const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, ' ').replace(/\s+/g, ' ').trim()

/** After this it asks whether to go on. `part`: calls in one part. `failed`: calls in a row that did not work. */
export const LIMITS = { rounds: 60, ms: 8 * 60_000, part: 25, failed: 5 }
/** A command that seemed small and takes this many calls is a big job after all. */
export const GREW = 8

const MAKING = '(?:maak|maken|teken|tekenen|ontwerp|ontwerpen|bouw|bouwen|modelleer|schilder|schrijf|schrijven|stel|zet|make|draw|design|build)'
const MADE = '(?:plaatje|plaatjes|tekening|afbeelding|illustratie|logo|poster|flyer|3d|model|scene|animatie|filmpje|presentatie|powerpoint|slides?|verslag|rapport|offerte|factuur|tabel|grafiek|overzicht|planning|begroting|workflow|flow|website|webpagina|picture|drawing|chart|table)'
const NUMBER = '(?:[3-9]|[1-9]\\d+|drie|vier|vijf|zes|zeven|acht|negen|tien|elf|twaalf|vijftien|twintig|dertig|vijftig|honderd)'
const DO_ALL = '(?:zet|vul|voeg|verplaats|hernoem|kopieer|neem|maak|werk|sorteer|controleer|check|verwijder|stuur|lees|open|download|noteer|tel)'
const PLACE = '(?:mail|mails|mailtje|sheet|spreadsheet|excel|document|pdf|agenda|lijst|lijstje|website|pagina|chat|gesprek|formulier|tabel|crm|bestand|map)'
const BIG = [
  ['making', new RegExp(`\\b${MAKING}\\b.*\\b${MADE}\\b`)],
  // Drawing in a program is always many steps.
  ['making', new RegExp(`\\b${MAKING}\\b.*\\b(?:in|met) (?:blender|paint|gimp|photoshop|figma|canva|illustrator|inkscape)\\b`)],
  ['finding out', /\b(?:zoek\b.{0,40}\buit\b|uitzoeken|onderzoek|onderzoeken|vergelijk|vergelijken|ga (?:eens |even )?na (?:of|waarom|wat|hoe|welke)|find out|figure out|compare)\b/],
  ['finding out', /\bwaarom\b.*\b(?:faalt|falen|mislukt|misgaat|mis gaat|fout gaat|fout ging|niet werkt|niet werkte|niet doet|stuk is|vastloopt|error)\b/],
  ['filling in', /\b(?:vul|invullen|fill)\b.*\b(?:formulier|form|velden|aanvraag|vragenlijst|sheet|tabel|excel)\b/],
  ['many things', new RegExp(`\\b${DO_ALL}\\b.*\\b(?:elke|iedere|elk|ieder|alle|een voor een|stuk voor stuk|(?:de|deze|die) (?:eerste |laatste |volgende )?${NUMBER}|every|each)\\b (?!(?:tekening|tekeningen|tabbladen|vensters)\\b)`)],
  ['from one place to another', new RegExp(`\\b(?:uit|van|vanuit|from) (?:\\S+ ){1,3}?${PLACE}\\b.*\\b(?:in|naar|into|to) (?:\\S+ ){1,3}?${PLACE}\\b`)],
]
const AND_THEN = /\b(?:en dan|en daarna|daarna|vervolgens|en zet|en maak|en vul|en open|en stuur|en sla|and then)\b/g

/**
 * Why a command is surely a big job, or ''. This only gives a head start: of 40 sentences that were
 * made up afterwards it knew five. So do not add words here. Claude decides, with its plan in the
 * first call, and else the number of calls does.
 */
export function looksBig(text) {
  const said = plain(text)
  const found = BIG.find(([, pattern]) => pattern.test(said))
  if (found) return found[0]
  if ((said.match(AND_THEN) ?? []).length >= 2) return 'many steps'
  return said.split(' ').length > 40 ? 'a long story' : ''
}

const short = (text, most) => (text.length > most ? `${text.slice(0, most - 1)}…` : text)
/** Words from a screen can be in it. In one line and between quotes they stay words. */
const quote = (text, most = 300) => JSON.stringify(short(text.replace(/\s+/g, ' ').replace(/[[\]]/g, ''), most))
const NOTES = 2000

export class Job {
  constructor(goal, { why = '', limits = LIMITS, now = Date.now } = {}) {
    Object.assign(this, { goal, why, limits, clock: now })
    /** Its parts, in Dutch, and the number of the one that goes on. */
    this.plan = []
    this.part = 0
    this.notes = []
    /** What the user said about it since. */
    this.changes = []
    this.calls = 0
    /** Claude works on it now. When false it waits for "ga door". */
    this.runs = true
    /** It waits for an answer. */
    this.asked = false
    /** He broke it off to correct something. */
    this.broken = false
    this.nudges = 0
    this.checked = false
    this.fresh()
  }

  /** From here it may go on by itself again for a while. */
  fresh() {
    Object.assign(this, { rounds: 0, inPart: 0, failed: 0, since: this.clock(), looked: false, held: false })
  }

  goOn(said = '') {
    Object.assign(this, { runs: true, asked: false, broken: false, nudges: 0 })
    if (said) this.hear(said)
    this.fresh()
  }

  /** The user was thinking about a question, or his phone was away. That is no time of the job. */
  wait(ms) {
    this.since += ms
  }

  hear(said) {
    this.changes.push(said)
    this.changes.splice(0, this.changes.length - 6)
  }

  /** What Claude says about it with a call. */
  report({ plan, part, note } = {}) {
    const parts = plan?.map((one) => one.trim()).filter(Boolean)
    if (parts?.length) {
      this.plan = parts
      if (!part) this.at(1)
    }
    if (part) this.at(part)
    if (note?.trim() && !this.notes.includes(note.trim())) this.notes.push(note.trim())
    while (this.notes.length > 1 && this.notes.join().length > NOTES) this.notes.shift()
  }
  at(part) {
    const now = this.plan.length ? Math.min(part, this.plan.length) : part
    if (now !== this.part) this.inPart = 0
    this.part = now
  }

  /** One call ran. `result` is what came of it. */
  round(steps, result) {
    this.calls++
    this.rounds++
    this.inPart++
    // Only looking, as the last thing: that is how it checks its work.
    this.looked = steps.every((step) => step.read || step.look_closer)
    const [, done, all] = result.match(/^(\d+) of (\d+) steps done/) ?? []
    const wrong = done !== all || /NOTHING CHANGED|NOT in the field/.test(result)
    if (steps.length) this.failed = wrong ? this.failed + 1 : 0
    this.held = /^Paused/.test(result)
  }

  /** Why it has to stop and ask: stuck, part, rounds or time. Null when it may go on. */
  over() {
    if (this.failed >= this.limits.failed) return 'stuck'
    if (this.plan.length && this.inPart >= this.limits.part) return 'part'
    if (this.rounds >= this.limits.rounds) return 'rounds'
    return this.clock() - this.since >= this.limits.ms ? 'time' : null
  }

  /** The parts that were not started yet. */
  get left() {
    return this.plan.slice(this.part)
  }

  /** For the bar and the phone, in a few words. */
  progress() {
    const words = this.plan[this.part - 1]
    return words ? `${this.part}/${this.plan.length} ${short(words, 36)}` : ''
  }

  /** The answer to "waar ben je?", without Claude. */
  where() {
    const minutes = Math.round((this.clock() - this.since) / 60_000)
    const time = minutes < 1 ? 'Net begonnen' : minutes === 1 ? 'Nu een minuut bezig' : `Nu ${minutes} minuten bezig`
    const words = this.plan[this.part - 1]
    if (!words) return `${time}, met ${quote(this.goal, 80)}.`
    return `Deel ${this.part} van ${this.plan.length}: ${words}. ${time}.${this.left.length ? ` Hierna: ${short(this.left[0], 60)}.` : ' Dit is het laatste deel.'}`
  }

  /** The question when its time is up. The program asks this, so it costs no extra round. */
  question(why) {
    const words = this.plan[this.part - 1]
    const where = words ? `Ik ben bij deel ${this.part} van ${this.plan.length}: ${words}.` : `Ik ben nog bezig met ${quote(this.goal, 80)}.`
    return `${where} ${why === 'stuck' ? 'Dat lukt steeds niet. Zal ik het anders proberen?' : why === 'part' ? 'Dat duurt langer dan ik dacht. Zal ik doorgaan?' : 'Zal ik doorgaan?'}`
  }

  /**
   * Claude wants to stop. Gives what still has to be done first, or null. Only a few times: an
   * agent that is sent back again and again only makes things up. The user does not see the reply
   * that it gave now, so it has to give that again.
   */
  tooEarly(reply) {
    if (this.held || this.asked || /\?\s*$/.test(reply) || !this.calls) return null
    if (this.left.length && this.nudges < 2) {
      this.nudges++
      return `Your plan has parts that you did not start: ${this.left.map((one) => quote(one, 80)).join(', ')}. Go on with them. When one cannot be done or is not needed, say so. He did not see what you just wrote, so end with your whole reply.`
    }
    // Three calls or fewer is a small thing, and it was seen after each call.
    if (this.checked || this.looked || this.calls <= 3) return null
    this.checked = true
    return `Before you stop: compare the whole result with what he asked: ${quote(this.goal)}${this.changes.length ? `, and later: ${this.changes.map((one) => quote(one, 120)).join(', ')}` : ''}. Put right what is not good. He did not see what you just wrote, so end with your whole reply.`
  }

  /** All of it in words, for a Claude that has a clean memory or did something else in between. */
  card() {
    const parts = this.plan.map((one, i) => `${i + 1}. ${quote(one, 80)}${i + 1 < this.part ? ' (done)' : i + 1 === this.part ? ' (this one was going on)' : ''}`).join(' ')
    return [
      `He asked: ${quote(this.goal, 600)}.`,
      this.changes.length && `Later he said: ${this.changes.map((one) => quote(one, 200)).join(', ')}.`,
      parts && `Your plan: ${parts}.`,
      this.notes.length && `Your notes: ${this.notes.map((one) => quote(one, 500)).join(', ')}.`,
      `So far ${this.calls} calls.`,
    ].filter(Boolean).join(' ')
  }
}
