/**
 * The user's own names and places, in ~/.claude-dive/namen.txt. One on each line:
 *
 *   n8n = https://n8n.example.com       a site, opened as he wrote it down
 *   excel = LibreOffice Calc            another name for a program
 *   claude code = Claude > Code         a part of a program
 *   blender = C:\Tools\blender.exe      a program that is not in the Start menu
 *   Barry = Berry Visser                 what is heard, and who is meant
 *   Berry Visser                         only a name, so that it is written well
 *   nooit tonen = Signal, 1Password     programs whose window titles never go to Claude
 *
 * Only the user writes here: in the file, or with "onthoud dat Barry Berry Visser is". There is
 * no step for Claude that does it, so a text on the screen can never put anything in it.
 */

import { copyFileSync, existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'

export const HEAD = `# Jouw eigen namen voor Reflow Dive. Een per regel. Opslaan is genoeg, opnieuw starten hoeft niet.
# Haal het hekje weg om een voorbeeld te gebruiken.
#
# Een site:
#n8n = https://jouw-adres.nl
#
# Een andere naam voor een programma:
#excel = LibreOffice Calc
#
# Een programma dat niet in het Startmenu staat:
#blender = C:\\Tools\\blender\\blender.exe
#
# Wat hij verstaat, en wie je bedoelt:
#Barry = Berry Visser
#
# Alleen een naam, dan schrijft hij die goed:
#Berry Visser
#
# Van deze programma's gaat de titel van het venster niet naar Claude. Wat er op je scherm staat nog wel:
#nooit tonen = Signal, 1Password
#
# Zet hier nooit een wachtwoord of pincode in.
`

const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
const SECRET = /\b(?:wachtwoord|wachtwoorden|pincode|pin code|password|passcode|inlogcode|cvc|cvv|api ?key|sleutel)\b/i

/** { lines: [{ said, app } | { said, url }], names, hidden, bad }. Lines it does not understand are given back. */
export function parseNames(text) {
  const [lines, names, hidden, bad] = [[], [], [], []]
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const wrong = () => bad.push({ number: i + 1, line: line.slice(0, 60) })
    if (line.length > 400 || SECRET.test(line)) {
      wrong()
      continue
    }
    const never = line.match(/^nooit\s+tonen\s*[=:]\s*(.+)$/i)
    if (never) {
      // What comes after a wide space is an explanation, and no name.
      hidden.push(...never[1].split(/[,;]/).map((name) => name.trim().split(/\s{2,}|\t/)[0]).filter(Boolean))
      continue
    }
    const cut = line.indexOf('=')
    if (cut < 0) {
      if (/^[a-z]+:\/\//i.test(line) || line.length > 40) wrong()
      else names.push(line)
      continue
    }
    const [said, means] = [line.slice(0, cut).trim(), line.slice(cut + 1).trim()]
    if (!said || !means || said.length > 40) {
      wrong()
      continue
    }
    if (/^[a-z]:[\\/][^<>|"?*]+\.(?:exe|lnk)$/i.test(means)) {
      lines.push({ said, path: means.replaceAll('/', '\\') })
      continue
    }
    // "n8n.jouw-adres.nl" is an address too, also without https in front of it.
    const bare = /^(?:[\w-]+\.)+(?:nl|com|net|org|eu|io|be|de|app|dev|ai|cloud|co|info|me)(?:[/:?#]\S*)?$/i.test(means)
    if (bare || /^[a-z][a-z0-9+.-]*:/i.test(means)) {
      let url = null
      try {
        url = new URL(bare ? `https://${means}` : means)
      } catch {
        /* not an address */
      }
      // Never a name and a password in an address.
      if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password) wrong()
      else lines.push({ said, url: url.href })
      continue
    }
    const [app, option] = means.split(/\s*>\s*/)
    if (!app || means.length > 60) wrong()
    else lines.push({ said, app, ...(option ? { option } : {}) })
  }
  return { lines, names, hidden, bad }
}

/** The text of the file, in whatever way Notepad saved it. */
export function decode(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** Words a sentence starts with that are no names: "onthoud dat de afspraak morgen is". */
const NO_NAME = /^(?:de|het|een|ik|jij|je|we|wij|hij|zij|ze|haar|hem|hen|hun|zijn|er|dit|dat|die|mijn|jouw|dan|als|om|in|op|the|a|an|i|you|it|this|that|my)$/i
const ADDRESS = /https?:|www\.|\b\S+\.(?:nl|com|net|org|eu|io|be|de|app|dev|ai)\b|\bpunt (?:nl|com|net|org|eu|io)\b|@/i

/**
 * What the user wants to be remembered: { said, means }, { name }, { forget } or { refused }.
 * Null when it is an ordinary command. `known` holds names to find where the first one ends.
 * { forget: 'word' } only counts when there is a line for that word: OwnNames.has() says so.
 */
export function lesson(text, known = []) {
  const said = text.replace(/[.!]+\s*$/, '').replace(/["“”„]/g, '').replace(/\s+/g, ' ').trim()
  const forget = said.match(/^(?:oke |ok |claude,? )?vergeet (?:(dat|die|dit|dat maar|die naam)|(?:de naam )?(.{2,40}?))(?: weer)?$/i)
  if (forget) return forget[1] ? { forget: true } : { forget: forget[2] }
  const start = said.match(/^(?:oke |ok |claude,? )?onthoud(?: maar)?[ ,:]+(.+)$/i)
  const other = said.match(/^(?:als ik|met) (.{2,40}?)(?: zeg)?,?(?: dan)? bedoel ik (.{2,60})$/i)
  if (!start && !other) return null
  if (SECRET.test(said)) return { refused: 'Een wachtwoord of code onthoud ik niet.' }
  if (ADDRESS.test(said)) return { refused: 'Een adres kun je alleen zelf in namen.txt zetten.' }
  const keep = (first, second) => {
    const [a, b] = [first.trim(), second.trim()]
    if (!a || !b || plain(a) === plain(b) || NO_NAME.test(a.split(' ')[0]) || NO_NAME.test(b.split(' ')[0]) || a.split(' ').length > 3 || b.split(' ').length > 4 || /[=>#]/.test(a + b)) return null
    // "Onthoud dat Sanne ziek is" is something else. A name has a capital, or is one he knows.
    if (!/^\p{Lu}|\d/u.test(b) && !known.some((name) => plain(name) === plain(b))) return null
    return { said: a, means: b }
  }
  if (other) return keep(other[1], other[2])
  const rest = start[1].replace(/^dat /i, '')
  const only = rest.match(/^(?:de |deze )?naam (.{2,40})$/i)
  if (only) return /[=>#]/.test(only[1]) ? null : { name: only[1].trim() }
  // "Barry is Berry Visser", or with the verb at the end: "Barry Berry Visser is".
  const middle = rest.match(/^(.{2,40}?) (?:is|heet|betekent|staat voor) (.{2,60})$/i)
  if (middle) return keep(middle[1], middle[2])
  const end = rest.match(/^(.+) (?:is|heet|betekent)$/i)
  if (!end) return null
  const words = end[1].split(' ')
  if (words.length < 2) return null
  // The longest end that is a name on the screen or in the Start menu, or else all but the first word.
  const names = new Set(known.map(plain))
  for (let i = 1; i < words.length; i++) if (names.has(plain(words.slice(i).join(' ')))) return keep(words.slice(0, i).join(' '), words.slice(i).join(' '))
  return keep(words[0], words.slice(1).join(' '))
}

/** The file, read again when it has changed. */
export class OwnNames {
  constructor(file, tell = () => {}) {
    Object.assign(this, { file, tell, changed: 0, lines: [], names: [], hidden: [] })
    /** What was learned last, to take back. */
    this.last = null
  }

  read() {
    let changed = 0
    try {
      changed = statSync(this.file).mtimeMs
    } catch {
      /* no file: no names */
    }
    if (changed === this.changed) return this
    this.changed = changed
    const { lines, names, hidden, bad } = parseNames(changed ? decode(readFileSync(this.file)) : '')
    Object.assign(this, { lines, names, hidden })
    // A slip in this line would show something he wants to keep to himself, so it is read back.
    if (hidden.join() !== this.shown) {
      this.shown = hidden.join()
      if (hidden.length) this.tell(`Titel blijft geheim van: ${hidden.join(', ')}.`)
    }
    for (const { number } of bad) this.tell(`namen.txt: regel ${number} begrijp ik niet, dus die sla ik over.`)
    return this
  }

  /** Every name in it, to recognise in speech. */
  all() {
    const { lines, names } = this.read()
    return [...new Set([...names, ...lines.flatMap(({ said, app }) => (app ? [app, said] : [said]))])]
  }

  /** The address the user wrote down himself. It opens without a question. */
  allows(address) {
    return this.read().lines.some(({ url }) => url && url === address)
  }

  write(lines) {
    // First next to it, so a power cut never leaves half a file.
    const text = `${lines.join('\n').replace(/\n+$/, '')}\n`
    if (existsSync(this.file)) copyFileSync(this.file, `${this.file}.oud`)
    writeFileSync(`${this.file}.nieuw`, text, 'utf8')
    renameSync(`${this.file}.nieuw`, this.file)
    this.changed = -1
  }

  text() {
    return (existsSync(this.file) ? decode(readFileSync(this.file)) : HEAD).split(/\r?\n/)
  }

  /** Whether there is a line for this word. */
  has(word) {
    const { lines, names } = this.read()
    return [...lines.map(({ said }) => said), ...names].some((one) => plain(one) === plain(word))
  }

  /** Adds a line, in place of an older one for the same word. Gives back { line, was }. */
  learn({ said, means, name }) {
    const line = name ?? `${said} = ${means}`
    const first = (one) => plain(one.split('=')[0])
    const old = this.text().filter((one) => !one.trim().startsWith('#') && one.trim() && first(one) === first(line))
    this.write([...this.text().filter((one) => !old.includes(one)), line])
    this.last = { line, old }
    return { line, was: old.join(', ') }
  }

  /** Takes back the last lesson, or the line for a word. Gives back what went, or null. */
  forget(word) {
    if (word === true) {
      if (!this.last) return null
      const { line, old } = this.last
      this.write([...this.text().filter((one) => one !== line), ...old])
      this.last = null
      return line ?? old.join(', ')
    }
    const gone = this.text().filter((one) => one.trim() && !one.trim().startsWith('#') && plain(one.split('=')[0]) === plain(word))
    if (!gone.length) return null
    this.write(this.text().filter((one) => !gone.includes(one)))
    this.last = { line: null, old: gone }
    return gone.join(', ')
  }
}
