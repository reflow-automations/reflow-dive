// Run with: node --test tests/
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isInField, kindOf, settle } from '../src/settle.mjs'

const before = { id: 1, title: 'Shop' }
/** A pretend screen: `at` gives what it shows after so many milliseconds. */
function screen(at) {
  let time = 0
  let previous = JSON.stringify([1, 'Shop', 0])
  return {
    now: () => time,
    pause: async (ms) => void (time += ms),
    look: async () => {
      time += 15
      const { id = 1, title = 'Shop', picture = 0, part = 0 } = at(time)
      const still = JSON.stringify([id, title, picture]) === previous
      previous = JSON.stringify([id, title, picture])
      return { id, title, still, changed: picture !== 0 || id !== 1, part }
    },
    time: () => time,
  }
}

test('a dead button: nothing changed, and it says so', async () => {
  const s = screen(() => ({}))
  assert.deepEqual(await settle('press', before, s), { change: false, line: 'NOTHING CHANGED on the screen.' })
  assert.ok(s.time() < 1000, `${s.time()}`)
})

test('a button that reacts at once does not wait long', async () => {
  const s = screen((ms) => ({ picture: ms > 20 ? 1 : 0 }))
  assert.equal((await settle('press', before, s)).line, 'Changed: the picture.')
  assert.ok(s.time() < 420, `${s.time()}`)
})

test('a link waits for the new page, and not for the old one to be quiet', async () => {
  const s = screen((ms) => (ms < 1200 ? { picture: ms > 100 ? 1 : 0 } : ms < 1500 ? { title: 'New tab', picture: 2 } : { title: 'Results', picture: ms < 1800 ? ms : 9 }))
  const { change, line } = await settle('link', before, s)
  assert.ok(change && /Results/.test(line), line)
  assert.ok(s.time() > 1800 && s.time() < 2300, `${s.time()}`)
})

test('with dark screens a look takes long, so it asks for fewer of them', async () => {
  const s = screen((ms) => ({ picture: ms > 20 ? 1 : 0 }))
  const slow = async () => {
    await s.pause(250)
    return s.look()
  }
  await settle('press', before, { ...s, look: slow })
  assert.ok(s.time() < 1000, `${s.time()}`)
})

test('a browser that still has to start gets its time', async () => {
  const at = (ms) => (ms < 2500 ? {} : { id: 7, title: 'YouTube - Google Chrome' })
  assert.equal((await settle('link', before, screen(at))).change, false)
  assert.equal((await settle('link', before, { ...screen(at), patient: true })).other, 'YouTube - Google Chrome')
})

test('a small tick stays, a caret comes and goes', async () => {
  assert.equal((await settle('press', before, screen((ms) => ({ part: ms > 30 ? 0.0002 : 0 })))).line, 'Changed: a very small part of the picture.')
  assert.equal((await settle('press', before, screen((ms) => ({ part: Math.floor(ms / 250) % 2 ? 0.0002 : 0 })))).change, false)
})

test('the same address again goes on after a second', async () => {
  const s = screen(() => ({}))
  assert.equal((await settle('link', before, s)).change, false)
  assert.ok(s.time() < 1200, `${s.time()}`)
})

test('a video never stops moving, and still it goes on', async () => {
  const s = screen((ms) => ({ picture: ms }))
  assert.equal((await settle('press', before, s)).change, true)
  assert.ok(s.time() < 1100, `${s.time()}`)
})

test('another window, a stop, and a reader that says nothing', async () => {
  assert.match((await settle('press', before, screen(() => ({ id: 2, title: 'Save as' })))).line, /another window.*Save as/)
  const s = screen(() => ({}))
  await settle('link', before, { ...s, halted: () => s.time() > 100 })
  assert.ok(s.time() < 250)
  assert.deepEqual(await settle('press', before, { ...screen(() => ({})), look: async () => null }), { change: null, line: '' })
  assert.deepEqual(await settle('silent', before, s), { change: null, line: '' })
  assert.deepEqual(await settle('press', null, s), { change: null, line: '' })
})

test('what kind of step it is', () => {
  assert.equal(kindOf({ open_url: 'x' }), 'link')
  assert.equal(kindOf({ keys: ['Return'] }), 'press')
  assert.equal(kindOf({ keys: ['Return'] }, { address: true, browser: true }), 'link')
  assert.equal(kindOf({ keys: ['Ctrl', 'c'] }), 'silent')
  assert.equal(kindOf({ keys: ['Ctrl', 'r'] }, { browser: true }), 'follow')
  assert.equal(kindOf({ click_name: {} }, { item: 'link', browser: true }), 'follow')
  assert.equal(kindOf({ click_name: {} }, { item: 'button', browser: true }), 'press')
  assert.equal(kindOf({ mark: {} }), 'silent')
  assert.equal(kindOf(undefined), 'silent')
})

test('whether the typed text is really there', () => {
  assert.equal(isInField('Hallo Berry, tot zo', 'hallo Berry,  tot zo'), 'whole')
  assert.equal(isInField('it\'s "ok"', 'it\u2019s \u201cok\u201d'), 'whole')
  assert.equal(isInField('regel 1\nregel 2', 'Eerst\nRegel 1\r\nregel 2'), 'part')
  assert.equal(isInField('Jan de Boer', 'JandeBoer'), 'part')
  assert.equal(isInField('om 10 uur', 'om 11 uur'), false)
  assert.equal(isInField('hallo', 'halo'), false)
  assert.equal(isInField('hallo', undefined), null)
  assert.equal(isInField('hallo', 'x'.repeat(4000)), null)
})
