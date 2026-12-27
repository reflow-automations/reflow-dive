/**
 * What happened with each command: a stopwatch, and the last few commands in words.
 *
 *   tijden.jsonl   one line of numbers for each command. No words, so it can be read by anyone.
 *   fout.jsonl     only what the user himself called wrong: what he said, the steps, the reply.
 *
 * Here the words of the other commands stay in memory. What the window shows is in log.txt.
 */

import { appendFileSync, readFileSync, statSync, writeFileSync } from 'node:fs'

/** Adds a line. A file that grew too large loses its oldest half. */
export function addLine(file, line, most = 1_000_000) {
  try {
    if (statSync(file).size > most) {
      const lines = readFileSync(file, 'utf8').split('\n')
      writeFileSync(file, lines.slice(Math.floor(lines.length / 2)).join('\n'))
    }
  } catch {
    /* not there yet */
  }
  try {
    appendFileSync(file, `${JSON.stringify(line)}\n`)
  } catch {
    /* a full disk never stops the app */
  }
}

const short = (text, most) => (text.length > most ? `${text.slice(0, most)}…` : text)

export class Story {
  constructor({ times, wrong, keep = 6, now = Date.now, write = addLine }) {
    Object.assign(this, { times, wrongs: wrong, keep, clock: now, write })
    /** The commands that are done, the newest last. */
    this.done = []
    /** The one that runs. */
    this.now = null
    this.reported = null
  }

  /** A command was understood. `voice` is when the user stopped talking. */
  heard(said, from, voice) {
    return { said, from, voice, marks: { words: this.clock() }, steps: [], results: [], rounds: 0, tokens: 0, cached: 0, direct: false }
  }

  begin(entry, direct = false) {
    if (!entry) return
    entry.direct = direct
    this.now = entry
    this.mark('begun')
  }

  /** The first time counts, apart from what is said to be the last. */
  mark(name, again = false) {
    const marks = this.now?.marks
    if (marks && (again || marks[name] === undefined)) marks[name] = this.clock()
  }

  /** A list of steps ran. `result` is the first line of what came of it. */
  ran(steps, result) {
    if (!this.now) return
    this.now.steps.push(...steps)
    this.now.results.push(short(result.split('\n')[0], 300))
    this.now.rounds++
  }

  /** `corrected` when the user broke it off because it was wrong. */
  end(reply, { model = '', ok = true, corrected = false } = {}) {
    const entry = this.now
    if (!entry) return
    this.mark('reply')
    this.now = null
    // It was begun early, and he said something else. For him there was no command.
    if (entry.dropped) return
    Object.assign(entry, { reply, ok, corrected, ended: this.clock() })
    this.done.push(entry)
    this.done.splice(0, this.done.length - this.keep)
    const since = Object.fromEntries(Object.entries(entry.marks).map(([name, at]) => [name, at - entry.voice]))
    this.write(this.times, { at: new Date(entry.voice).toISOString(), from: entry.from, direct: entry.direct, model, rounds: entry.rounds, big: Boolean(entry.big), effort: entry.effort ?? '', steps: entry.steps.length, tokens: entry.tokens, cached: entry.cached, ok, corrected, ...since })
  }

  /** "Dat ging fout": keeps the last command, to learn from. Gives back what he had said, or null. */
  wrong() {
    const entry = this.now ?? this.done.at(-1)
    if (!entry) return null
    const { said, from, reply = '', voice } = entry
    // Of a big job only the end: what went wrong is seldom at the start.
    const [steps, results] = [entry.steps.slice(-40), entry.results.slice(-20)]
    this.reported = { at: this.clock(), voice }
    this.write(this.wrongs, { at: new Date(voice).toISOString(), said, from, steps, results, reply })
    return said
  }

  /** What he said right after that is what he had meant. */
  meant(text) {
    if (!this.reported) return
    if (this.clock() - this.reported.at < 60_000) this.write(this.wrongs, { at: new Date(this.reported.voice).toISOString(), meant: text })
    this.reported = null
  }

  /** The last commands in a few words, for a Claude that starts with a clean memory. */
  lines() {
    return this.done.map(({ said, steps, reply, corrected, front, big }) => {
      // Words of a stranger can be in the reply. In one line and between quotes they stay words.
      const quote = (text) => JSON.stringify(short(text.replace(/\s+/g, ' ').replace(/[[\]]/g, ''), 160))
      const did = steps.slice(-3).map((step) => short(JSON.stringify(step), 120)).join(' ')
      if (typeof big === 'string') return `a big job. ${big}${reply ? ` You said: ${quote(reply)}` : ''}`
      return `${quote(said)}${did ? `, last steps ${did}` : ''}${front ? `, in ${front}` : ''}${corrected ? ', which the user called wrong' : reply ? `, you said: ${quote(reply)}` : ''}`
    })
  }
}
