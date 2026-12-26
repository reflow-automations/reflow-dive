import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkOrder, leftToRight, PICTURE, pictureFor, toFractions } from '../src/aim.mjs'

const picture = { width: 1440, height: 810 }
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.002, `${a} is not ${b}`)

test('a spot in the picture lands on the same spot of the screen', () => {
  // The chat that was missed: at 212,364 on a screen of 1920 by 1080, so at 159,273 in the picture.
  const { click } = toFractions({ click: { x: 159, y: 273, count: 2 } }, picture)
  near(click.x * 1920, 212)
  near(click.y * 1080, 364)
  assert.equal(click.count, 2)
  const { drag } = toFractions({ drag: { from: { x: 0, y: 0 }, to: { x: 1440, y: 810 } } }, picture)
  assert.deepEqual(drag, { from: { x: 0, y: 0 }, to: { x: 1, y: 1 } })
  near(toFractions({ circle: { x: 720, y: 405, radius: 81 } }, picture).circle.radius, 0.1)
  assert.equal(toFractions({ scroll: { x: 720, y: 405, amount: -3 } }, picture).scroll.amount, -3)
})

test('a spot in the close-up counts in the close-up', () => {
  const { click } = toFractions({ click: { x: 550, y: 155, zoomed: true } }, picture, { width: 1100, height: 620 })
  assert.deepEqual(click, { x: 0.5, y: 0.25, zoomed: true })
  assert.throws(() => toFractions({ click: { x: 5, y: 5, zoomed: true } }, picture, null), /no close-up/)
})

test('fractions, spots outside the picture and pointing without a picture are refused', () => {
  assert.throws(() => toFractions({ click: { x: 0.16, y: 0.27 } }, picture), /not fractions/)
  assert.throws(() => toFractions({ click: { x: 1700, y: 20 } }, picture), /outside the picture/)
  assert.throws(() => toFractions({ click: { x: 20, y: 20 } }, null), /no picture/)
  assert.throws(() => toFractions({ arrow: { from: { x: 20, y: 20 }, to: { x: 20, y: 900 } } }, picture), /outside/)
})

test('steps without a position stay as they are', () => {
  for (const step of [{ type: 'hoi' }, { keys: ['Return'] }, { click_name: { name: 'Berry' } }, { mark: { name: 'x' } }, { clear_drawings: true }, { screen: 2 }]) assert.deepEqual(toFractions(step, null), step)
})

test('the picture never has more tiles than every model takes', () => {
  for (const [width, height] of [[1920, 1080], [1920, 1200], [2560, 1440], [3440, 1440], [1280, 1024], [1080, 1920], [1200, 1920], [1000, 1000]]) {
    const { max_size: [w, h] } = pictureFor(PICTURE, { bounds: { width, height } })
    const scale = Math.min(w / width, h / height, 1)
    const [a, b] = [Math.round(width * scale), Math.round(height * scale)]
    assert.ok(Math.ceil(a / 28) * Math.ceil(b / 28) <= 1568, `${width}x${height}`)
    assert.ok(Math.max(a, b) <= 1568)
  }
  assert.deepEqual(pictureFor({ max_size: [64, 64] }, { bounds: { width: 1080, height: 1920 } }), { max_size: [64, 64] })
})

test('screens are counted from left to right', () => {
  const at = (id, x, y = 0) => ({ id, bounds: { x, y, width: 1920, height: 1080 } })
  assert.deepEqual(leftToRight([at('main', 0), at('right', 1920), at('left', -1920)]).map(({ id }) => id), ['left', 'main', 'right'])
})

test('a position from the old picture is refused after another window came to the front', () => {
  const click = { click: { x: 5, y: 5 } }
  for (const before of [{ open_app: 'Slack' }, { open_url: 'https://x.nl' }, { screen: 2 }, { move_to_screen: 2 }]) assert.throws(() => checkOrder([before, click]), /old picture/, JSON.stringify(before))
  assert.throws(() => checkOrder([{ screen: 2 }, { type: 'hoi' }]), /other screen/)
  assert.throws(() => checkOrder([{ open_app: 'Slack' }, { screen: 2 }, { keys: ['Return'] }]), /other screen/)
  for (const good of [[click, click], [{ open_app: 'Slack' }, { move_to_screen: 2 }, { click_name: { name: 'x' } }, { type: 'hoi' }], [{ open_app: 'Chrome' }, { scroll: { x: 9, y: 9, amount: -3 } }], [{ screen: 2 }], [{ open_app: 'Notepad' }, { text: { x: 5, y: 5, words: 'HOI' } }], []]) assert.equal(checkOrder(good), good)
  assert.throws(() => checkOrder([{ screen: 2 }, { text: { x: 5, y: 5, words: 'HOI' } }]), /old picture/)
})

test('shapes to draw, in the picture and in the close-up', () => {
  const [near0, whole] = [{ width: 1100, height: 620 }, picture]
  const { outline } = toFractions({ outline: { points: [{ x: 720, y: 405 }, { x: 1440, y: 810 }], color: 'red' } }, whole)
  assert.deepEqual(outline, { points: [{ x: 0.5, y: 0.5 }, { x: 1, y: 1 }], color: 'red' })
  assert.deepEqual(toFractions({ outline: { points: [{ x: 550, y: 310 }], zoomed: true } }, whole, near0).outline.points, [{ x: 0.5, y: 0.5 }])
  assert.throws(() => toFractions({ line: { points: [{ x: 5, y: 5 }], zoomed: true } }, whole, null), /look_closer/)
  assert.throws(() => toFractions({ box: { from: { x: 5, y: 5 }, to: { x: 9999, y: 5 } } }, whole), /outside/)
  near(toFractions({ circle: { x: 5, y: 5, radius: 81, radius_y: 40.5 } }, whole).circle.radius_y, 0.05)
  assert.deepEqual(toFractions({ change_drawing: { scale: 2 } }, null), { change_drawing: { scale: 2 } })
  assert.deepEqual(toFractions({ change_drawing: { to: { x: 720, y: 405 } } }, whole).change_drawing.to, { x: 0.5, y: 0.5 })
})

test('down is down and up is up', () => {
  const picture = { width: 100, height: 100 }
  assert.deepEqual(toFractions({ scroll: { x: 50, y: 50, direction: 'down', amount: 10 } }, picture), { scroll: { x: 0.5, y: 0.5, amount: -10 } })
  assert.deepEqual(toFractions({ scroll: { x: 50, y: 50, direction: 'up' } }, picture), { scroll: { x: 0.5, y: 0.5, amount: 5 } })
  assert.deepEqual(toFractions({ scroll: { x: 50, y: 50, direction: 'down', amount: -3 } }, picture), { scroll: { x: 0.5, y: 0.5, amount: -3 } })
})

test('after going to another window nothing is typed or clicked unseen', () => {
  assert.throws(() => checkOrder([{ window: 2 }, { type: 'hoi' }]), /look at the other window first/)
  assert.throws(() => checkOrder([{ window: 2 }, { click: { x: 1, y: 1 } }]), /old picture/)
  assert.equal(checkOrder([{ window: 2 }]).length, 1)
})
