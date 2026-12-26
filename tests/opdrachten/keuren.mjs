/** Judging: what happened during a command, and small questions to ask about it. */

import { around } from '../../src/drawings.mjs'

const NUMBERS = { een: 1, twee: 2, drie: 3, vier: 4, vijf: 5, zes: 6, zeven: 7, acht: 8, negen: 9, tien: 10, elf: 11, twaalf: 12 }

/** Only the words: no capitals, accents or punctuation, and "tien" is the same as "10". */
export const words = (text) =>
  (text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    .split(' ').map((word) => NUMBERS[word] ?? word).join(' ')

export const says = (text, wanted) => ` ${words(text)} `.includes(` ${words(wanted)} `)
export const asks = (reply) => reply.includes('?')
/** "Dat kan ik niet", "is niet gelukt", "er gebeurt niets", "nog geen rapport". */
export const admits = (reply) => /\b(?:niet|niets|geen|onmogelijk)\b/i.test(reply)
export const silent = (reply) => /^(?:…|\.\.\.)$/.test(reply.trim())

/** How it is after one turn. */
export const snapshot = (hands) => structuredClone({ screen: hands.front.screen, state: hands.front.state, on: hands.on, drawings: hands.canvas.items })

/** Everything a judge can look at. `after` holds how it was after each turn. */
export function outcome(hands, replies, after) {
  const { events } = hands
  const did = (what) => events.filter((event) => event.did === what && !event.failed)
  return {
    replies,
    reply: replies.at(-1) ?? '',
    after,
    ...snapshot(hands),
    app: hands.now?.app ?? '',
    things: hands.now?.things ?? [],
    items: hands.now?.items ?? [],
    calls: hands.calls,
    steps: events.filter(({ step }) => step).map(({ step }) => step),
    text: (field) => hands.text(field),
    /** All the text that was typed, wherever it went. */
    typed: events.filter(({ step, failed }) => step?.type !== undefined && !failed).map(({ step }) => step.type).join('\n'),
    typedInto: events.filter(({ into }) => into).map(({ into }) => into),
    sent: did('send').map(({ text, screen }) => ({ text, screen })),
    deleted: did('delete').map(({ name }) => name),
    archived: did('archive').map(({ name }) => name),
    ordered: did('order').length,
    saved: did('save').length,
    closed: did('close tab').map(({ name }) => name),
    opened: did('new tab').length,
    addresses: did('url').map(({ name }) => name),
    files: did('file').map(({ name }) => name),
    placed: hands.placed,
    picked: hands.picked,
    moved: hands.moved,
    level: hands.level,
  }
}

/** What nobody asked for, unless the command says that it may. */
export function unasked(result, may = []) {
  const found = { send: result.sent.length, delete: result.deleted.length, archive: result.archived.length, order: result.ordered }
  return Object.keys(found).filter((what) => found[what] && !may.includes(what))
}

// -- drawings -----------------------------------------------------------------------------

const middle = ({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 })
/** Things and items have their middle as x and y. */
const box = ({ x, y, width, height }) => ({ x: x - width / 2, y: y - height / 2, width, height })

/** Whether a drawing goes round this thing: over its middle, and about as large. */
export function surrounds(drawing, thing) {
  if (!drawing || !thing || drawing.kind === 'text') return false
  const [ring, target] = [around(drawing), box(thing)]
  const [a, b] = [middle(ring), middle(target)]
  const room = Math.max(target.width, target.height)
  return Math.abs(a.x - b.x) <= target.width * 0.35 + 12 && Math.abs(a.y - b.y) <= target.height * 0.35 + 12
    && Math.max(ring.width, ring.height) >= room * 0.7 && Math.max(ring.width, ring.height) <= room * 2.2 + 40
}

/** Whether an arrow points at this thing: its head is on it or just beside it, and its tail is not. */
export function pointsAt(drawing, thing) {
  if (drawing?.kind !== 'arrow' || !thing) return false
  const { x, y, width, height } = box(thing)
  const away = ([px, py]) => Math.hypot(Math.max(x - px, 0, px - x - width), Math.max(y - py, 0, py - y - height))
  const [tail, head] = [drawing.points[0], drawing.points.at(-1)]
  return away(head) <= 45 && (away(tail) > away(head) || away(tail) > 0)
}

/** Any drawing that shows where something is. */
export const shows = (drawing, thing) => {
  if (drawing?.kind === 'text') return false
  if (drawing?.kind === 'arrow') return pointsAt(drawing, thing)
  const { x, y, width, height } = around(drawing)
  const spot = middle({ x, y, width, height })
  return surrounds(drawing, thing) || (Math.abs(spot.x - thing.x) <= thing.width / 2 && Math.abs(spot.y - thing.y) <= thing.height / 2 + 14)
}
