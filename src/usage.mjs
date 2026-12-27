/**
 * What the commands cost, and which Claude does them.
 *
 *   verbruik.jsonl   one line for each time Claude was asked: when, which model, how much. No words
 *   model.txt        the model he chose, by its short name
 *
 * The amounts are what the same work would cost with an API key. With a plan nobody pays them, but
 * they do show which day and which model weighs more. Claude Code works them out itself.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { calm } from './dutch.mjs'
import { addLine } from './story.mjs'

export const MODELS = { haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5-6', opus: 'claude-opus-5-6' }
const nameOf = (model) => Object.keys(MODELS).find((name) => model?.includes(name)) ?? model
const title = (name) => name[0].toUpperCase() + name.slice(1)

const WORDS = '(?:(?:oke|ok|claude|hey|he|en|zeg|nou|kun je|kan je|wil je|mag je)[ ,]+)*'
const END = '(?: (?:maar|even|nu|graag|alsjeblieft|voortaan|dan|weer|gebruiken))*'
const SWITCH = new RegExp(`^${WORDS}(?:gebruik|neem|pak|zet|schakel|wissel|ga|stap|doe)(?: (?:maar|even|nu|over|om|voortaan|weer|je|jezelf|het model|model))*(?: (?:naar|op))?(?: (?:claude|het model|model))? (haiku|sonnet|sonet|sonnets|opus|hai ?koe)${END}$`)
const WHICH = new RegExp(`^${WORDS}(?:(?:welk|wat voor|met welk) model (?:gebruik|heb|ben|draai|werk)(?: je| jij)?(?: nu| eigenlijk| mee)*|(?:welke|wat voor) modellen (?:heb je|zijn er|kan ik kiezen))$`)
const COST = new RegExp(`^${WORDS}(?:(?:hoeveel|wat)(?: \\S+){0,5} (?:usage|joesits|jusits|verbruik|verbruikt|tokens|gekost|kost je|kost dit)(?: \\S+){0,6}|(?:laat |toon |geef )?(?:me )?(?:(?:mijn|het|de|je) )?(?:usage|verbruik)(?: (?:zien|van vandaag|van deze week|overzicht))*)$`)
const POLITE_COST = /^(?:(?:oke|ok|en|claude|hey|zeg|kan|kun|wil|je|jij|trouwens|eens|even|van|voor|me|mij|zien|vertellen|controleren|nakijken|laten|opzoeken|zeggen)[ ,]+)*hoeveel (?:usage|verbruik|tokens)(?: \S+){1,9}$/
/** Only about Dive itself: "wat kost dit hotel" is about something on the screen. */
const ABOUT_THIS = /\b(?:usage|joesits|jusits|tokens)\b|\b(?:mijn|je|jouw|het) verbruik\b|^verbruik\b|\b(?:heb|hebt|heeft|verbruik|verbruikt) (?:je|jij|dive)\b/

/** { model } for another one, { which: true }, { cost: true }, or null for an ordinary command. */
export function aboutUsage(text) {
  const said = calm(text).replace(/ ?[?!.]+ ?/g, ' ').trim()
  // "Kan je eens controleren hoeveel usage we al gebruikt hebben".
  if (POLITE_COST.test(said) && ABOUT_THIS.test(said) && /\b(?:je|jij|we|wij|ik|dive)\b/.test(said)) return { cost: true }
  if (said.split(' ').length > 12) return null
  const other = said.match(SWITCH)?.[1]
  if (other) return { model: other.startsWith('hai') ? 'haiku' : other.startsWith('son') ? 'sonnet' : 'opus' }
  if (WHICH.test(said)) return { which: true }
  return COST.test(said) && ABOUT_THIS.test(said) ? { cost: true } : null
}

const money = (usd) => (usd > 0 && usd < 0.005 ? 'minder dan 1 cent' : `$${usd.toFixed(2).replace('.', ',')}`)
const DAY = 864e5

export class Usage {
  constructor({ file, choice, usual, now = Date.now, write = addLine }) {
    Object.assign(this, { file, choice, usual, clock: now, write, total: 0, plan: null })
  }

  /** The model for ordinary commands. The file is his choice, and only a known name counts. */
  get model() {
    try {
      return MODELS[readFileSync(this.choice, 'utf8').trim()] ?? this.usual
    } catch {
      return this.usual
    }
  }
  choose(name) {
    writeFileSync(this.choice, `${name}\n`)
  }

  /** Claude Code tells how full the plan is. That is of the whole account, also his other chats. */
  limits({ unifiedWindows: windows } = {}) {
    if (!windows) return
    const part = (one) => (typeof one?.utilization === 'number' ? Math.round(one.utilization * 100) : null)
    this.plan = { day: part(windows.five_hour), week: part(windows.seven_day) }
  }

  /** `usd` is the total of the conversation, which starts at zero again when its memory is cleared. */
  add(usd, { model, used = true } = {}) {
    if (typeof usd !== 'number') return
    const cost = usd >= this.total ? usd - this.total : usd
    this.total = usd
    if (cost > 0) this.write(this.file, { at: new Date(this.clock()).toISOString(), model, usd: Number(cost.toFixed(6)), used, ...(this.plan ? { week: this.plan.week } : {}) })
  }

  /** { count, idle, usd, models } since that moment. `idle`: it heard something that was no command. */
  since(from) {
    const all = { count: 0, idle: 0, usd: 0, idleUsd: 0, models: {} }
    if (!existsSync(this.file)) return all
    for (const line of readFileSync(this.file, 'utf8').split('\n')) {
      let one
      try {
        one = JSON.parse(line)
      } catch {
        continue
      }
      if (!(Date.parse(one.at) >= from) || typeof one.usd !== 'number') continue
      all.usd += one.usd
      all.count++
      if (one.used === false) {
        all.idle++
        all.idleUsd += one.usd
      }
      const name = nameOf(one.model) ?? '?'
      const sum = (all.models[name] ??= { count: 0, usd: 0 })
      sum.count++
      sum.usd += one.usd
    }
    return all
  }

  /** The answer to "hoeveel usage heb je gebruikt". */
  report() {
    const midnight = new Date(this.clock()).setHours(0, 0, 0, 0)
    const [day, week, month] = [this.since(midnight), this.since(midnight - 6 * DAY), this.since(midnight - 29 * DAY)]
    if (!month.count) return 'Ik heb nog geen verbruik geteld. Vanaf nu houd ik het bij.'
    const line = (name, { count, usd }) => `${name}: ${money(usd)}, ${count} keer Claude`
    const models = Object.entries(week.models).filter(([name]) => MODELS[name])
    return [
      line('Vandaag', day),
      line('Laatste 7 dagen', week),
      line('Laatste 30 dagen', month),
      models.length > 1 && `Per keer: ${models.map(([name, { count, usd }]) => `${title(name)} ${(100 * usd / count).toFixed(1).replace('.', ',')} cent`).join(', ')}`,
      week.idle > 0 && `Daarvan ${money(week.idleUsd)} voor ${week.idle} keer praten dat geen opdracht was`,
      this.plan?.week != null && `Je weeklimiet staat op ${this.plan.week}%, met al je andere Claude-werk erbij`,
      'Dit is de prijs met een API-sleutel. Met je abonnement betaal je dit niet los',
    ].filter(Boolean).join('.\n') + '.'
  }

  /** Does what he asked, and gives the answer. */
  answer({ model, which }) {
    if (model) {
      this.choose(model)
      const why = { haiku: 'Goedkoper, maar maakt iets meer fouten.', sonnet: 'Dit is de gewone keuze.', opus: 'Slimmer, maar kost meer en kan trager zijn.' }[model]
      return `Vanaf nu gebruik ik ${title(model)}. ${why}`
    }
    if (which) return `Ik gebruik nu ${title(nameOf(this.model))}. Je kunt kiezen: Haiku, Sonnet of Opus. Zeg bijvoorbeeld: gebruik Opus.`
    return this.report()
  }
}
