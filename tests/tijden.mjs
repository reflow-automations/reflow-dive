/**
 * Shows how fast the commands went: node tests/tijden.mjs [days]
 * Reads only numbers, from ~/.claude-dive/tijden.jsonl.
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const days = Number(process.argv[2] ?? 7)
const lines = readFileSync(join(homedir(), '.claude-dive/tijden.jsonl'), 'utf8').trim().split('\n').flatMap((line) => {
  try {
    return [JSON.parse(line)]
  } catch {
    return []
  }
}).filter(({ at }) => Date.now() - Date.parse(at) < days * 864e5)
const middle = (values, part = 0.5) => values.length ? [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * part))] : null
const seconds = (ms) => (ms === null ? '   -' : (ms / 1000).toFixed(2).padStart(6))
const row = (name, list) => {
  const part = (mark) => middle(list.map((line) => line[mark]).filter((ms) => Number.isFinite(ms)))
  console.log(`${name.padEnd(16)}${String(list.length).padStart(5)}  ${['words', 'first', 'reply'].map((mark) => seconds(part(mark))).join('  ')}  ${seconds(middle(list.map((line) => line.reply), 0.9))}`)
}
console.log(`De laatste ${days} dagen, in seconden na het laatste woord\n`)
console.log(`${''.padEnd(16)}aantal verstaan  begint   klaar  traagste 10%`)
row('meteen gedaan', lines.filter(({ direct }) => direct))
row('via Claude', lines.filter(({ direct }) => !direct))
for (const [name, from, to] of [['geheugen <30k', 0, 3e4], ['30k tot 60k', 3e4, 6e4], ['60k en meer', 6e4, Infinity]]) row(name, lines.filter(({ direct, tokens }) => !direct && tokens >= from && tokens < to))
console.log(`\nVerbeterd door jou: ${lines.filter(({ corrected }) => corrected).length} van ${lines.length}`)
