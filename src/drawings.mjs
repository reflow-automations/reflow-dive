/**
 * Everything that is drawn on the screen. This list is the truth: after each change DeskDive
 * gets all of it again, and the live picture on the phone is made from the same lines. So a
 * drawing can be made larger, get another colour or go away, and both always show the same.
 *
 * All positions here are pixels of the whole desktop.
 */

export const COLORS = {
  orange: [255, 106, 43], red: [235, 47, 47], yellow: [255, 214, 10], green: [48, 209, 88], blue: [48, 140, 255],
  purple: [175, 92, 246], pink: [255, 85, 165], white: [250, 248, 244], black: [18, 19, 22],
}

/** The same small unevenness each time, so a drawing does not wriggle when something changes. */
function steady(seed) {
  let state = (seed * 2654435761) >>> 0 || 1
  return () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 2 ** 32
  }
}

const distance = ([ax, ay], [bx, by]) => Math.hypot(ax - bx, ay - by)

/** A smooth line through these points, as a pen makes it. */
export function smooth(points, closed = false, step = 7) {
  if (points.length < 3 && !closed) return points
  const at = (i) => (closed ? points[(i + points.length) % points.length] : points[Math.max(0, Math.min(points.length - 1, i))])
  const line = []
  for (let i = 0; i < (closed ? points.length : points.length - 1); i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    const parts = Math.max(1, Math.min(60, Math.round(distance(p1, p2) / step)))
    for (let k = 0; k < parts; k++) {
      const t = k / parts
      line.push([0, 1].map((a) => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t * t + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t * t * t)))
    }
  }
  return closed ? line : [...line, points.at(-1)]
}

/** DeskDive takes at most 2000 points in one line. More than this nobody sees. */
const thin = (line, most = 1200) => (line.length <= most ? line : Array.from({ length: most }, (_, i) => line[Math.round((i * (line.length - 1)) / (most - 1))]))

/** Moves a line a little, slowly from one side to the other, like a hand does. */
function byHand(line, random, much) {
  const waves = [1, 2, 3].map((n) => [n * (0.6 + random() * 0.8), random() * 7, (random() * 0.6 + 0.4) / n])
  const wave = (t, shift) => waves.reduce((sum, [speed, start, size]) => sum + Math.sin(t * speed * 6.283 + start + shift) * size, 0)
  return line.map(([x, y], i) => [x + wave(i / line.length, 0) * much, y + wave(i / line.length, 2) * much])
}

/** Goes on a bit past the beginning, just beside it. Nobody closes a circle exactly. */
function overshoot(line, random, much) {
  const extra = Math.max(3, Math.round(line.length * (0.05 + random() * 0.05)))
  const [cx, cy] = [0, 1].map((a) => line.reduce((sum, point) => sum + point[a], 0) / line.length)
  return [...line, ...line.slice(0, extra).map(([x, y], i) => {
    const out = 1 + ((i / extra) * much * 1.6) / Math.max(20, Math.hypot(x - cx, y - cy))
    return [cx + (x - cx) * out, cy + (y - cy) * out]
  })]
}

/** The lines of one drawing, before colour and width. */
function strokes(item) {
  const random = steady(item.id)
  const { kind, points } = item
  const size = Math.max(...[0, 1].map((a) => Math.max(...points.map((p) => p[a])) - Math.min(...points.map((p) => p[a]))))
  const loose = Math.min(7, 1 + size * 0.008)
  if (kind === 'circle') {
    const [[x1, y1], [x2, y2]] = points
    const [cx, cy, rx, ry] = [(x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2]
    const count = Math.max(24, Math.min(240, Math.round((rx + ry) * 0.45)))
    const [start, tilt] = [-2.2 + random() * 0.5, (random() - 0.5) * 0.08]
    const ring = Array.from({ length: count }, (_, i) => {
      const angle = start + (i / count) * 6.2832
      const [x, y] = [Math.cos(angle) * rx, Math.sin(angle) * ry]
      return [cx + x - y * tilt, cy + y + x * tilt]
    })
    return [overshoot(byHand(ring, random, loose), random, loose + 3)]
  }
  if (kind === 'outline') return [overshoot(byHand(smooth(points, true), random, loose * 0.4), random, loose + 2)]
  if (kind === 'line' || kind === 'highlight') return [byHand(smooth(points), random, kind === 'line' ? loose * 0.3 : 0)]
  if (kind === 'underline') {
    const [[x1, y1], [x2, y2]] = points
    return [byHand(smooth([[x1, y1], [(x1 + x2) / 2, (y1 + y2) / 2 + 2], [x2, y2]]), random, Math.min(2.5, loose * 0.6))]
  }
  if (kind === 'box') {
    const [[x1, y1], [x2, y2]] = points
    const corners = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]
    const side = (a, b) => {
      const parts = Math.max(4, Math.min(300, Math.round(distance(a, b) / 9)))
      return Array.from({ length: parts }, (_, i) => [0, 1].map((n) => a[n] + ((b[n] - a[n]) * i) / parts))
    }
    return [overshoot(byHand(corners.flatMap((corner, i) => side(corner, corners[(i + 1) % 4])), random, loose * 0.5), random, 3)]
  }
  if (kind === 'arrow') {
    const [from, to] = points
    const long = distance(from, to) || 1
    const [ux, uy] = [(to[0] - from[0]) / long, (to[1] - from[1]) / long]
    const bend = long * 0.09 * (random() < 0.5 ? -1 : 1)
    const middle = [(from[0] + to[0]) / 2 - uy * bend, (from[1] + to[1]) / 2 + ux * bend]
    const shaft = smooth([from, middle, to])
    const back = shaft.at(-Math.min(shaft.length, 6))
    const angle = Math.atan2(to[1] - back[1], to[0] - back[0])
    const head = Math.max(14, Math.min(60, long * 0.18)) + item.width
    const barb = (turn) => [to[0] - head * Math.cos(angle + turn), to[1] - head * Math.sin(angle + turn)]
    return [shaft, [barb(0.5), to, barb(-0.45)]]
  }
  return []
}

// -- text --------------------------------------------------------------------------

/** How wide these letters are when they are one pixel high. A little too wide is fine. */
export function room(words) {
  let total = 0
  for (const letter of words) {
    if (/[\u200d\ufe00-\ufe0f]/u.test(letter)) continue
    total += /[\u2600-\u27bf\u{1f000}-\u{1faff}]/u.test(letter) ? 1.4 : /[mw@]|\p{Lu}/u.test(letter) ? 0.86 : /[ .,:;'!|ijl]/.test(letter) ? 0.36 : 0.62
  }
  return total
}

/** Words over lines that fit this width. */
function wrap(words, height, widest) {
  const lines = ['']
  for (const word of words.replace(/\s+/g, ' ').trim().split(' ')) {
    const longer = lines.at(-1) ? `${lines.at(-1)} ${word}` : word
    if (!lines.at(-1) || room(longer) * height <= widest) lines[lines.length - 1] = longer
    else lines.push(word)
  }
  return lines
}

/** The lines of a text and the plate around them. `points` holds its middle. */
function block({ words, height, points: [[cx, cy]], widest }) {
  const lines = wrap(words, height, widest)
  const width = Math.ceil(Math.max(...lines.map(room)) * height + height * 0.9)
  const tall = Math.ceil(height * 1.32)
  const whole = { width, height: Math.ceil(tall * lines.length + height * 0.36) }
  return { lines, tall, ...whole, x: Math.round(cx - whole.width / 2), y: Math.round(cy - whole.height / 2) }
}

const HEIGHTS = { small: 20, normal: 34, big: 72 }

/** The height of the letters for a size in words. `huge` is as large as fits the screen. */
export function letters(words, size, bounds) {
  const scale = Math.min(bounds.width, bounds.height * 1.78) / 1920
  if (size !== 'huge') return Math.round((HEIGHTS[size] ?? HEIGHTS.normal) * scale)
  let height = Math.round(360 * scale)
  for (; height > 40 * scale; height *= 0.94) {
    const { width, height: tall } = block({ words, height, points: [[0, 0]], widest: bounds.width * 0.86 })
    if (width <= bounds.width * 0.9 && tall <= bounds.height * 0.55) break
  }
  return Math.round(height)
}

// -- the list ------------------------------------------------------------------------

/** The rectangle around a drawing. */
export function around(item) {
  if (item.kind === 'text') return block(item)
  const [xs, ys] = [0, 1].map((a) => item.points.map((point) => point[a]))
  return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
}
const middleOf = (item) => {
  const { x, y, width, height } = around(item)
  return [x + width / 2, y + height / 2]
}

export class Canvas {
  items = []
  /** An answer in words, low on the screen. It is not one of the drawings: nobody can change it. */
  answer = null
  #count = 0

  /** Adds a drawing, and gives it. `bounds` is the display it is on. */
  add(item, bounds) {
    const made = { color: item.kind === 'text' ? 'white' : 'orange', width: 6, plate: true, ...item, id: ++this.#count, bounds }
    if (made.kind === 'text') {
      made.words = made.words.replace(/\s+/g, ' ').trim()
      if (!made.words) throw new Error('there is no text to draw')
      made.height ??= letters(made.words, made.size, bounds)
      made.widest ??= bounds.width * 0.86
      this.#settle(made)
    }
    this.items.push(made)
    return made
  }

  clear() {
    this.items = []
  }

  /** Whether there is anything to show. */
  get empty() {
    return !this.items.length && !this.answer
  }

  /** Puts an answer low on the screen, or takes it away with null. */
  say(words, bounds) {
    this.answer = null
    if (!words) return
    const height = letters(words, 'normal', bounds) * (words.length > 260 ? 0.8 : 1)
    const item = { kind: 'text', color: 'white', plate: true, words: words.replace(/\s+/g, ' ').trim(), height, widest: bounds.width * 0.62, points: [[bounds.x + bounds.width / 2, 0]] }
    const { height: tall } = block(item)
    // Above the bar of the program, and never over the top edge.
    item.points = [[item.points[0][0], Math.max(bounds.y + tall / 2, bounds.y + bounds.height * 0.88 - tall / 2)]]
    this.answer = item
  }

  /** How it is now, to go back to when DeskDive refuses a change. */
  keep() {
    return structuredClone(this.items)
  }
  back(items) {
    this.items = items
  }

  /** The drawings that are meant: a number from the list, 'last' or 'all'. */
  find(which = 'last') {
    if (!this.items.length) throw new Error('nothing is drawn on the screen')
    if (which === 'all') return this.items
    const found = which === 'last' ? this.items.at(-1) : this.items.find(({ id }) => id === Number(which))
    if (!found) throw new Error(`there is no drawing ${which}. There is: ${this.items.map(({ id, kind }) => `${id} ${kind}`).join(', ')}`)
    return [found]
  }

  /** Changes drawings: larger or smaller, another colour, other words, another place, or away. */
  change({ which, scale, color, thickness, words, to, plate, remove }, bounds) {
    const chosen = this.find(which)
    if (remove) {
      this.items = this.items.filter((item) => !chosen.includes(item))
      return
    }
    // Several at once keep their places to each other.
    const boxes = chosen.map(around)
    const [left, top] = [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y))]
    const whole = [(left + Math.max(...boxes.map((b) => b.x + b.width))) / 2, (top + Math.max(...boxes.map((b) => b.y + b.height))) / 2]
    for (const item of chosen) {
      const before = item.height
      if (color) item.color = color
      if (thickness) item.width = Math.max(2, Math.min(item.kind === 'highlight' ? 300 : 80, item.width * thickness))
      if (words !== undefined && item.kind === 'text') {
        item.words = words.replace(/\s+/g, ' ').trim() || item.words
        // Other words in a text that filled the screen fill it again.
        if (item.size === 'huge') item.height = letters(item.words, 'huge', item.bounds)
      }
      if (plate !== undefined) item.plate = plate
      const [cx, cy] = middleOf(item)
      if (scale) {
        if (item.kind === 'text') {
          item.height = Math.max(12, item.height * scale)
          item.size = undefined
        }
        else item.points = item.points.map(([x, y]) => [cx + (x - cx) * scale, cy + (y - cy) * scale])
      }
      if (to) {
        const [ox, oy] = chosen.length > 1 ? whole : [cx, cy]
        item.points = item.points.map(([x, y]) => [x + to[0] - ox, y + to[1] - oy])
        // It can go to another display.
        if (bounds) Object.assign(item, { bounds }, item.kind === 'text' ? { widest: bounds.width * 0.86 } : {})
      }
      if (item.kind === 'text') this.#settle(item, scale > 1 ? before : 0)
    }
  }

  /** Keeps a text on its display, and off the other texts: Claude does not see drawings. */
  #settle(item, least = 0) {
    const { bounds } = item
    const others = this.items.filter((other) => other !== item && other.kind === 'text').map(around)
    // As large as was asked, but never larger than the screen.
    for (let i = 0; i < 80; i++) {
      const { width, height } = block(item)
      if (width <= bounds.width * 0.98 && height <= bounds.height * 0.95 && item.height <= 1000) break
      item.height *= 0.94
    }
    const inside = () => {
      const { width, height } = block(item)
      const limit = (value, low, high) => (low > high ? (low + high) / 2 : Math.max(low, Math.min(high, value)))
      item.points = [[limit(item.points[0][0], bounds.x + width / 2, bounds.x + bounds.width - width / 2), limit(item.points[0][1], bounds.y + height / 2, bounds.y + bounds.height - height / 2)]]
    }
    const free = () => {
      const a = block(item)
      return !others.some((b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height)
    }
    inside()
    if (free()) return
    const [[x, y], height] = [item.points[0], item.height]
    for (const smaller of [1, 0.75, 0.55]) {
      // Asked to be larger, so it never gets smaller than it was.
      if (height * smaller < least) break
      item.height = height * smaller
      const own = block(item).height / 2 + 8
      // Right under or over one of the others, as near as possible to where it was meant.
      const places = others.flatMap((b) => [b.y + b.height + own, b.y - own]).sort((a, b) => Math.abs(a - y) - Math.abs(b - y))
      for (const place of places) {
        item.points = [[x, place]]
        inside()
        if (free()) return
      }
    }
    // Then it lies over another one, at the place that was asked for.
    item.height = height
    item.points = [[x, y]]
  }

  /** What Claude is told, because it does not see drawings in its pictures. */
  list(place) {
    return this.items.map((item) => {
      const at = place(middleOf(item))
      return `${item.id}. ${item.color} ${item.kind}${item.kind === 'text' ? ` "${item.words}"` : item.about ? ` around "${item.about}"` : ''}${at ? ` at ${at}` : ''}`
    })
  }

  /** The lines and words to draw, for DeskDive and for the phone. `part` draws the last one halfway. */
  shapes(part = 1, withAnswer = true) {
    return [...this.items, ...(withAnswer && this.answer ? [this.answer] : [])].flatMap((item, i) => {
      const color = [...(COLORS[item.color] ?? COLORS.orange), item.kind === 'highlight' ? 96 : 255]
      if (item.kind === 'text') {
        const { lines, tall, x, y, width, height } = block(item)
        // One plate behind all lines, so it has no words of its own.
        // Black letters do not show on a dark plate.
        const plate = item.plate && item.color !== 'black' ? [{ words: { bounds: { x, y, width, height }, text: '', size: 14, color, plate: true } }] : []
        const pad = (height - tall * lines.length) / 2
        return [...plate, ...lines.map((text, n) => ({ words: { bounds: { x: Math.round(x - width * 0.1), y: Math.round(y + pad + n * tall), width: Math.round(width * 1.2), height: tall }, text, size: Math.round(item.height), color, plate: false } }))]
      }
      const lines = strokes(item).map((line) => thin(line))
      const show = part < 1 && i === this.items.length - 1 ? cut(lines, part) : lines
      return show.map((points) => ({ ink: { points: points.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]), color, width: item.width } }))
    })
  }
}

/** The first part of these lines, for drawing them one bit after the other. */
function cut(lines, part) {
  const total = lines.reduce((sum, line) => sum + line.length, 0)
  let left = Math.max(2, Math.round(total * part))
  const shown = []
  for (const line of lines) {
    if (left < 2) break
    shown.push(line.slice(0, left))
    left -= line.length
  }
  return shown
}
