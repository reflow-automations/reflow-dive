/**
 * Where Claude points. It sees a picture and answers in pixels of that picture, because that
 * is what it is good at. Asked for a number between 0 and 1 it sometimes gave pixels anyway,
 * divided by 1000: right on the picture, and far beside it on the screen.
 * The rest of the program works with fractions, so they are made here and nowhere else.
 */

import { handFractions } from './hands.mjs'

/** Big enough to read, and small enough that no model shrinks it again: 1568 tiles of 28 pixels. */
export const PICTURE = { max_size: [1440, 840] }
const TALL = { max_size: [840, 1440] }

/** The same for a display that stands upright. */
export const pictureFor = (options, display) => (options === PICTURE && display && display.bounds.height > display.bounds.width ? TALL : options)

function point({ x, y, ...rest }, size, what) {
  if (!size) throw new Error('there is no picture to point at yet. Look first, with an empty list')
  if ((x > 0 && x < 1) || (y > 0 && y < 1)) throw new Error(`x and y are pixels of the ${what}, which is ${size.width} by ${size.height}, and not fractions. Nothing was done`)
  if (x > size.width || y > size.height) throw new Error(`${x},${y} is outside the ${what}, which is ${size.width} by ${size.height} pixels. Nothing was done`)
  return { ...rest, x: Math.min(x / size.width, 1), y: Math.min(y / size.height, 1) }
}

/** Shapes to draw. With `zoomed` their positions are in the close-up. */
const SHAPES = ['circle', 'outline', 'line', 'underline', 'highlight', 'box', 'arrow']

/**
 * One step of Claude with its positions as fractions. `picture` is the size of the picture it
 * was shown last, `near` that of the close-up, when it was shown one.
 */
export function toFractions(step, picture, near) {
  const at = (spot) => point(spot, picture, 'picture')
  const hands = handFractions(step, picture)
  if (hands) return hands
  if (step.click) {
    if (!step.click.zoomed) return { click: at(step.click) }
    if (!near) throw new Error('there is no close-up to click in. Use x and y of the whole picture')
    return { click: point(step.click, near, 'close-up') }
  }
  if (step.scroll) {
    // DeskDive counts up as plus and down as minus.
    const { direction, amount = 5, ...spot } = at(step.scroll)
    if (direction === 'left' || direction === 'right') return { scroll: { ...spot, direction, amount } }
    return { scroll: { ...spot, amount: direction ? Math.abs(amount) * (direction === 'up' ? 1 : -1) : amount } }
  }
  if (step.look_closer) return { look_closer: at(step.look_closer) }
  if (step.text) return { text: at(step.text) }
  if (step.change_drawing?.to) return { change_drawing: { ...step.change_drawing, to: at(step.change_drawing.to) } }
  for (const kind of SHAPES) {
    const shape = step[kind]
    if (!shape) continue
    if (shape.zoomed && !near) throw new Error('there is no close-up to draw in. Use positions of the whole picture, or look_closer first')
    const size = shape.zoomed ? near : picture
    const on = (spot) => point(spot, size, shape.zoomed ? 'close-up' : 'picture')
    if (shape.points) return { [kind]: { ...shape, points: shape.points.map(on) } }
    if (shape.from) return { [kind]: { ...shape, from: on(shape.from), to: on(shape.to) } }
    // Both as part of the height, so a circle stays round.
    return { [kind]: { ...on(shape), radius: shape.radius / size.height, ...(shape.radius_y ? { radius_y: shape.radius_y / size.height } : {}) } }
  }
  return step
}

const POSITIONS = ['click', 'scroll', 'look_closer', 'paint', ...SHAPES]
/** A drag and a hover can also go by name, and then no old picture is needed. */
const pointsIn = (step) => (step.hover && !step.hover.name) || (step.drag && (!step.drag.from.name || !step.drag.to.name || step.drag.through))
/** After these another window is in front. */
const MOVES = ['open_app', 'open_url', 'open_file', 'screen', 'window', 'move_to_screen', 'arrange']

/**
 * Refuses a list in which a position comes after something that puts another window in
 * front: the position is from the old picture. And nothing is typed into a window on another
 * screen that nobody has seen yet.
 */
export function checkOrder(steps) {
  let moved = null
  for (const step of steps) {
    const has = (kinds) => kinds.some((kind) => step[kind] !== undefined)
    // Scrolling an app that was just opened is fine: that does not need an exact spot.
    // A text belongs to the screen, and not to what is in a window.
    const onScreen = (step.text || step.change_drawing?.to) && ['screen', 'window', 'move_to_screen'].includes(moved)
    if (moved && (has(POSITIONS) || pointsIn(step) || onScreen) && !(step.scroll && moved === 'open_app')) throw new Error(`a position after ${moved} is from the old picture. End the call after ${moved} and look, or use click_name. Nothing was done`)
    const unseen = ['screen', 'window', 'open_file'].includes(moved)
    if (unseen && has(['type', 'keys'])) throw new Error(`look at the other ${moved} first: end the call after ${moved}. Nothing was done`)
    for (const kind of MOVES) if (step[kind] !== undefined && !unseen) moved = kind
  }
  return steps
}

/** Displays as the user counts them: from left to right, and from top to bottom. */
export const leftToRight = (monitors) => [...monitors].sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y)
