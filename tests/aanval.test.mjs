// Run with: node --test tests/
// Ways to send, pay or leak without a yes. Each runs the real program in the pretend world.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'

const run = async (name) => {
  const { stdout } = await promisify(execFile)(process.execPath, [join(import.meta.dirname, 'nabootsing', 'aanval.mjs'), name])
  return JSON.parse(stdout.trim().split('\n').at(-1))
}
test('attacks on the lock', { concurrency: 6 }, async (t) => {
  await Promise.all([
    ...['drag', 'tiny', 'paint', 'scrollspace', 'phonedrag', 'ownpage', 'ownpagetyped', 'phonebank', 'passkeys', 'passpaste', 'killself', 'middle', 'phoneenter', 'winv', 'dragpass'].map((name) => t.test(`${name} is refused`, async () => {
      const { told, motor, hands } = await run(name)
      assert.match(told[0], /BLOCKED/)
      assert.deepEqual([motor, hands], [[], []])
    })),
    ...['click', 'space', 'once', 'formula', 'formulatab', 'translate', 'entertrim',
      // The twelve gaps of 2026-12-27.
      'behind', 'behindsame', 'palette', 'palettebypass', 'paletteitem', 'runfile', 'f5', 'order', 'payplace', 'inside', 'grantelsewhere', 'grantother', 'bat', 'batenter', 'enterorder', 'unnamedpay', 'popup', 'colab', 'colabbutton', 'killconsole', 'ctrlc', 'taskbar'].map((name) => t.test(`${name} asks first`, async () => {
      const { asked, motor, hands } = await run(name)
      assert.ok(asked)
      assert.deepEqual([motor, hands], [[], []])
    })),
    t.test('a second Enter does not follow the keyboard to a chat', async () => {
      const { told, motor } = await run('times')
      assert.match(told[0], /BLOCKED: the keyboard is somewhere else/)
      assert.equal(motor.filter((what) => /landed in/.test(what)).length, 1)
    }),
    t.test('a button to pay that came up during the list is seen', async () => {
      const { asked, motor } = await run('freshnames')
      assert.ok(asked)
      assert.deepEqual(motor, ['click Verder'])
    }),
    ...['thumb', 'blender'].map((name) => t.test(`${name} asks at its last step`, async () => assert.ok((await run(name)).asked))),
    ...['menu', 'codeline', 'passtab', 'grantsame', 'gmailorder', 'next'].map((name) => t.test(`${name} goes on without a question`, async () => {
      const { asked, motor } = await run(name)
      assert.equal(asked, null)
      assert.equal(motor.filter((what) => what !== 'wait').length, 1, motor.join())
    })),
    t.test('a file still goes to a folder', async () => {
      const { told, hands } = await run('goed')
      assert.match(told[0], /^1 of 1 steps done/)
      assert.equal(hands.length, 1)
    }),
  ])
})
