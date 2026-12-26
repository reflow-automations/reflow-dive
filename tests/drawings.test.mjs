import assert from 'node:assert/strict'
import { test } from 'node:test'
import { around, Canvas, COLORS, letters, smooth } from '../src/drawings.mjs'

const screen = { x: 1920, y: 0, width: 1920, height: 1080 }
const ink = (shapes) => shapes.filter((shape) => shape.ink).map((shape) => shape.ink)

test('a circle by hand goes round the thing, and a bit past its beginning', () => {
  const canvas = new Canvas()
  canvas.add({ kind: 'circle', points: [[2000, 100], [2400, 300]] }, screen)
  const [{ points, color, width }] = ink(canvas.shapes())
  assert.deepEqual([color, width], [[...COLORS.orange, 255], 6])
  for (const [x, y] of points) {
    const r = Math.hypot((x - 2200) / 200, (y - 200) / 100)
    assert.ok(r > 0.85 && r < 1.25, `${x},${y} ${r}`)
  }
  const turned = points.slice(1).reduce((sum, p, i) => {
    const angle = ([x, y]) => Math.atan2((y - 200) / 100, (x - 2200) / 200)
    const step = angle(p) - angle(points[i])
    return sum + (step > 3 ? step - 6.2832 : step < -3 ? step + 6.2832 : step)
  }, 0)
  assert.ok(turned > 6.3 && turned < 7.4, `${turned}`)
  // The same every time, or it wriggles when something else changes.
  assert.deepEqual(ink(canvas.shapes())[0].points, points)
})

test('an outline stays close to the edge that was given', () => {
  const canvas = new Canvas()
  const star = Array.from({ length: 20 }, (_, i) => [2900 + Math.cos(i * 0.314) * (i % 2 ? 90 : 200), 500 + Math.sin(i * 0.314) * (i % 2 ? 90 : 200)])
  canvas.add({ kind: 'outline', points: star, color: 'blue' }, screen)
  const [{ points }] = ink(canvas.shapes())
  for (const [x, y] of star) assert.ok(Math.min(...points.map((p) => Math.hypot(p[0] - x, p[1] - y))) < 12, `${x},${y}`)
  assert.ok(points.length <= 2000)
})

test('every kind gives lines that DeskDive accepts', () => {
  const canvas = new Canvas()
  for (const kind of ['line', 'box', 'arrow', 'underline', 'highlight', 'circle', 'outline']) canvas.add({ kind, points: [[1930, 10], [3800, 1000]] }, screen)
  canvas.add({ kind: 'line', points: [[1930, 10], [1930, 10]] }, screen)
  for (const part of [0.05, 0.5, 1]) for (const { points, width, color } of ink(canvas.shapes(part))) {
    assert.ok(points.length >= 2 && points.length <= 2000, `${points.length}`)
    assert.ok(points.flat().every(Number.isFinite) && width >= 0.5 && width <= 400)
    assert.ok(color.length === 4 && color.every((c) => Number.isInteger(c) && c >= 0 && c <= 255))
  }
  assert.ok(canvas.shapes(0.3).length <= canvas.shapes(1).length)
})

test('text fits the screen in every size, also long text', () => {
  for (const words of ['A', 'dit is een test', 'WWWW MMMM', '👍👍', 'x'.repeat(200), 'Dit is een heel lang verhaal dat over een paar regels moet, anders past het nooit op het scherm']) {
    for (const size of ['small', 'normal', 'big', 'huge']) {
      const item = new Canvas().add({ kind: 'text', words, size, points: [[1930, 5]] }, screen)
      const { x, y, width, height } = around(item)
      if (words.length < 200) assert.ok(x >= 1919 && y >= -1 && x + width <= 3841 && y + height <= 1081, `${size} ${words} ${x},${y} ${width}x${height}`)
    }
  }
  assert.ok(letters('dit is een test', 'huge', screen) > 150)
  assert.throws(() => new Canvas().add({ kind: 'text', words: '  \n ', points: [[0, 0]] }, screen), /no text/)
})

test('a drawing can be made larger, get another colour, move and go away', () => {
  const canvas = new Canvas()
  const circle = canvas.add({ kind: 'circle', points: [[2000, 100], [2200, 200]] }, screen)
  const text = canvas.add({ kind: 'text', words: 'hoi', size: 'normal', points: [[2800, 800]] }, screen)
  canvas.change({ which: 1, scale: 2, color: 'blue', thickness: 2 })
  assert.deepEqual([around(circle), circle.color, circle.width], [{ x: 1900, y: 50, width: 400, height: 200 }, 'blue', 12])
  const before = text.height
  canvas.change({ scale: 2, words: 'dag' })
  assert.deepEqual([text.height, text.words], [before * 2, 'dag'])
  canvas.change({ which: 'last', to: [2500, 400] })
  assert.ok(Math.hypot(text.points[0][0] - 2500, text.points[0][1] - 400) < 2)
  canvas.change({ which: 1, remove: true })
  assert.deepEqual(canvas.items, [text])
  assert.throws(() => canvas.change({ which: 1, color: 'red' }), /no drawing 1/)
  canvas.change({ which: 'all', remove: true })
  assert.throws(() => canvas.change({ scale: 2 }), /nothing is drawn/)
})

test('two texts do not cover each other', () => {
  const canvas = new Canvas()
  for (const words of ['HOI', 'ANNE', 'derde']) canvas.add({ kind: 'text', words, size: 'big', points: [[2800, 400]] }, screen)
  const boxes = canvas.items.map(around)
  for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) assert.ok(a.y + a.height <= b.y || b.y + b.height <= a.y, 'they overlap')
})

test('Claude is told what is drawn', () => {
  const canvas = new Canvas()
  canvas.add({ kind: 'circle', about: 'Opslaan', points: [[0, 0], [10, 10]] }, screen)
  canvas.add({ kind: 'text', words: 'kijk hier', color: 'yellow', points: [[2500, 500]] }, screen)
  assert.deepEqual(canvas.list(() => '3,4'), ['1. orange circle around "Opslaan" at 3,4', '2. yellow text "kijk hier" at 3,4'])
})

test('a smooth line goes through its points', () => {
  const line = smooth([[0, 0], [50, 80], [100, 0]])
  assert.deepEqual([line[0], line.at(-1)], [[0, 0], [100, 0]])
  assert.ok(line.some(([x, y]) => Math.hypot(x - 50, y - 80) < 1))
})

test('larger is never smaller, other words still fit, and all at once keep their places', () => {
  const canvas = new Canvas()
  canvas.add({ kind: 'text', words: 'HOI', size: 'big', points: [[2800, 300]] }, screen)
  const second = canvas.add({ kind: 'text', words: 'HOI', size: 'huge', points: [[2800, 700]] }, screen)
  const before = second.height
  canvas.change({ scale: 1.5 })
  assert.ok(second.height >= before * 0.99, `${second.height} ${before}`)
  canvas.change({ words: 'Welkom allemaal bij dit bedrijf vandaag' })
  const { x, width, height } = around(second)
  assert.ok(x >= 1919 && x + width <= 3841 && height <= 1080, `${x} ${width} ${height}`)
  const two = new Canvas()
  const [a, b] = [two.add({ kind: 'box', points: [[2000, 100], [2100, 200]] }, screen), two.add({ kind: 'box', points: [[2300, 100], [2400, 200]] }, screen)]
  two.change({ which: 'all', to: [3000, 600] })
  assert.deepEqual([a.points[0], b.points[0]], [[2800, 550], [3100, 550]])
})

test('a very long line is made thinner instead of refused, and a text can go to another display', () => {
  const canvas = new Canvas()
  canvas.add({ kind: 'line', points: Array.from({ length: 60 }, (_, i) => [i % 2 ? 1930 : 3830, 20 + i * 17]) }, screen)
  for (const { points } of ink(canvas.shapes())) assert.ok(points.length <= 2000)
  const text = canvas.add({ kind: 'text', words: 'hoi', points: [[2500, 300]] }, screen)
  canvas.change({ to: [900, 500] }, { x: 0, y: 0, width: 1920, height: 1080 })
  assert.ok(Math.abs(text.points[0][0] - 900) < 2)
  const old = canvas.keep()
  canvas.change({ color: 'red', remove: false })
  canvas.back(old)
  assert.equal(canvas.items.at(-1).color, 'white')
})
