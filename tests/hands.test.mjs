// Run with: node --test tests/
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { z } from 'zod'
import { actsFor, handFractions, handSteps, heldClickNeeds, heldDropNeeds, holdKeyNeeds, isForHands, paintNeeds, pressesOf } from '../src/hands.mjs'
import { chordDoes } from '../src/risk.mjs'
import { shellReason } from '../src/windows.mjs'

const shell = (front) => shellReason({ ...front, inside: '', label: '' })
const point = { x: z.number().min(0), y: z.number().min(0) }
const steps = handSteps(z, point)
const picture = { width: 1440, height: 810 }, bounds = { x: 1920, y: -200, width: 2560, height: 1440 }
const house = { paint: { strokes: [{ box: [500, 400, 800, 600] }, { line: [[500, 400], [650, 280], [800, 400]] }, { oval: [940, 140, 1060, 260] }, { curve: [[300, 620], [500, 640], [900, 615], [1100, 640]] }] } }

test('the steps read what Claude would write, and nothing else', () => {
  assert.ok(steps.paint.safeParse(house).success)
  assert.ok(steps.drag.safeParse({ drag: { from: { x: 1, y: 2 }, to: { x: 3, y: 4 }, through: [[5, 6]], hold: ['Ctrl'], button: 'middle' } }).success)
  assert.ok(steps.drag.safeParse({ drag: { from: { x: 1, y: 2 }, to: { x: 3, y: 4 } } }).success)
  assert.ok(steps.drag.safeParse({ drag: { from: { name: 'a.pdf' }, to: { x: 3, y: 4 } } }).success)
  assert.ok(!steps.drag.safeParse({ drag: { from: { x: 1 }, to: { x: 3, y: 4 } } }).success)
  for (const wrong of [{ paint: { strokes: [] } }, { paint: { strokes: [{ circle: [1, 2, 3] }] } }, { paint: { strokes: [{ line: [[1]] }] } }, { paint: { strokes: [{ line: [[1, 2]], hold: ['Win'] }] } }]) assert.ok(!steps.paint.safeParse(wrong).success)
})
test('positions go from the picture to the right display', () => {
  const acts = actsFor(handFractions(house, picture), bounds)
  assert.deepEqual(acts[0].stroke, [[2809, 511], [3342, 511], [3342, 867], [2809, 867], [2809, 511]])
  assert.equal(acts[2].stroke.length, 17); assert.deepEqual(acts[2].stroke[0], acts[2].stroke[16]); assert.ok(acts[2].curve)
  assert.deepEqual(pressesOf(acts).length, 4)
  assert.throws(() => handFractions({ paint: { strokes: [{ line: [[0.4, 0.5], [0.6, 0.7]] }] } }, picture), /not fractions/)
  assert.throws(() => handFractions({ paint: { strokes: [{ oval: [-40, -40, 80, 80] }] } }, picture), /outside the picture/)
  assert.throws(() => handFractions({ paint: { strokes: [{ line: [[1500, 20]] }] } }, picture), /outside/)
  assert.throws(() => handFractions(house, null), /no picture/)
  assert.deepEqual(actsFor({ scroll: { x: 0.5, y: 0.5, direction: 'left', amount: 5 } }, bounds), [{ wheel: [3200, 520], steps: -5, sideways: true }])
  assert.deepEqual(actsFor({ scroll: { x: 0.5, y: 0.5, amount: -5, hold: ['Ctrl'] } }, bounds), [{ wheel: [3200, 520], steps: -5, hold: ['Ctrl'] }])
  assert.deepEqual(actsFor({ click: { x: 1, y: 1, hold: ['Shift'] } }, bounds), [{ click: [4479, 1239], button: 'left', count: 1, hold: ['Shift'] }])
})
test('only what DeskDive cannot do goes to the hands', () => {
  for (const no of [{ click: { x: 1, y: 1 } }, { scroll: { x: 1, y: 1, direction: 'down' } }, { type: 'x' }]) assert.ok(!isForHands(no))
  for (const yes of [house, { hover: { x: 1, y: 1 } }, { click: { hold: ['Ctrl'] } }, { keys: ['w'], hold_ms: 900 }, { drag: { from: {}, to: {} } }, { drag: { button: 'middle' } }, { scroll: { direction: 'left' } }]) assert.ok(isForHands(yes))
})
test('the lock', () => {
  const canvas = { name: '', kind: '', process: 'mspaint', hwnd: '9' }
  assert.equal(paintNeeds([canvas, canvas]), null)
  assert.throws(() => paintNeeds([canvas, { name: 'Opslaan', kind: 'button', process: 'mspaint', hwnd: '9' }], { shell }), /stroke 2 starts on the button "Opslaan"/)
  assert.throws(() => paintNeeds([{ name: 'rapport.docx', kind: 'item', process: 'explorer' }], { shell }), /BLOCKED/)
  assert.throws(() => paintNeeds([{ ...canvas, unnamed: true }]), /BLOCKED/)
  assert.throws(() => paintNeeds([{ name: 'Terminal 1', kind: 'field', process: 'Code', terminal: true }]), /terminal/)
  assert.throws(() => paintNeeds([{ name: '', kind: '', process: 'WindowsTerminal' }], { shell }), /terminal/)
  assert.throws(() => paintNeeds([canvas, { ...canvas, hwnd: '8' }]), /another window/)
  assert.throws(() => paintNeeds([canvas], { hold: ['Space'], front: { role: 'AXTextArea' } }), /Space/)
  assert.match(paintNeeds([canvas, null]), /niet kon controleren/)
  assert.equal(paintNeeds([canvas], { far: true }), 'Tekenen in mspaint'); assert.equal(paintNeeds([canvas], { far: true, asked: true }), null)
  assert.match(heldClickNeeds(['Alt'], { process: 'chrome', kind: 'link', name: 'Factuur' }), /Downloaden: Factuur/); assert.equal(heldClickNeeds(['Ctrl'], { process: 'chrome', kind: 'link', name: 'x' }), null)
  assert.throws(() => heldDropNeeds({ process: 'explorer' }, { process: 'WindowsTerminal' }, { shell }), /terminal/)
  assert.match(heldDropNeeds({ process: 'explorer', name: 'a.pdf' }, { process: 'chrome' }, { shell }), /van explorer naar chrome/); assert.equal(heldDropNeeds({ process: 'figma' }, { process: 'figma' }, { shell }), null)
  assert.throws(() => holdKeyNeeds(['Enter'], null, chordDoes)); assert.throws(() => holdKeyNeeds(['Win'], null, chordDoes)); assert.equal(holdKeyNeeds(['ArrowRight'], { process: 'mspaint', role: '' }, chordDoes), null)
})
