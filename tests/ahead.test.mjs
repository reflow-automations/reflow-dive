// Reading the steps out of a call that is still being written. Run with: node --test tests/
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isFinal, StepList, StepReader } from '../src/ahead.mjs'

const STEPS = [
  { type: 'een "tekst" met ] en } en \\ erin' },
  { paint: { button: 'right', hold: ['Ctrl'], strokes: [{ line: [[1, 2], [3, 4]] }, { oval: [5, 6, 7, 8] }] } },
  { keys: ['Ctrl', '['] },
  { click_name: { name: '"steps":[{', nth: 2 } },
]
const CALL = JSON.stringify({ plan: ['steps', 'twee'], steps: STEPS, done: 'Klaar: {[', note: '"steps":[{"type":"nee"}]' })

test('the steps come out whole, wherever the words are cut', () => {
  for (let size = 1; size <= CALL.length; size++) {
    const reader = new StepReader()
    const got = []
    for (let at = 0; at < CALL.length; at += size) got.push(...reader.push(CALL.slice(at, at + size)))
    assert.deepEqual(got.filter(({ step }) => step).map(({ step }) => step), STEPS, `in pieces of ${size}`)
    assert.deepEqual(got.filter(({ stroke }) => stroke), STEPS[1].paint.strokes.map((stroke) => ({ stroke, pen: { button: 'right', hold: ['Ctrl'] } })), `strokes in pieces of ${size}`)
  }
})
test('a step is only given when all of it is there', () => {
  const reader = new StepReader()
  assert.deepEqual(reader.push('{"steps":[{"type":"hallo"'), [])
  assert.deepEqual(reader.push('}'), [{ step: { type: 'hallo' } }])
  assert.deepEqual(reader.push(',{"type":"half'), [])
})
test('a list that comes as text gives nothing: then the call decides', () => {
  assert.deepEqual(new StepReader().push(JSON.stringify({ steps: JSON.stringify(STEPS) })), [])
})
test('what sends, deletes, closes or starts something waits for the whole list', () => {
  for (const step of [{ type: 'hallo' }, { keys: ['Down'] }, { keys: ['End'] }, { keys: ['Ctrl', 'c'] }, { keys: ['Return'] }, { keys: ['Ctrl', 'w'] }, { run_command: 'dir' }, { click_name: { name: 'Verzenden' } }, { click_name: { name: 'Verwijderen', kind: 'button' } }, { arrange: { to: 'close' } }, { open_file: 'offerte' }, { drag: { from: { name: 'a' }, to: { name: 'b' } } }]) assert.equal(isFinal(step), true, JSON.stringify(step))
  for (const step of [{ open_app: 'Slack' }, { click_name: { name: 'Zoeken' } }, { paint: { strokes: [] } }, { scroll: {} }, { keys: ['Ctrl', 'k'] }, { arrange: { to: 'left' } }]) assert.equal(isFinal(step), false, JSON.stringify(step))
})
test('a list that grows: a step is waited for, and a dropped one ends', async () => {
  const list = new StepList()
  const never = () => false
  setTimeout(() => list.add({ open_app: 'a' }, { open_app: 'a' }), 30)
  assert.deepEqual(await list.at(0, never), { open_app: 'a' })
  assert.equal(list.final, null)
  setTimeout(() => list.drop(), 30)
  assert.equal(await list.at(1, never), undefined)
  assert.equal(await list.whole(never), false)
  let stopped = false
  const other = new StepList()
  setTimeout(() => (stopped = true), 30)
  assert.equal(await other.at(0, () => stopped), undefined)
})
