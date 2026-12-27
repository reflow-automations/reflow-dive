import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PassThrough } from 'node:stream'
import { jsonLines } from '../src/lines.mjs'
import { Camera } from '../src/live.mjs'
import { Watched } from '../src/watched.mjs'

test('a camera that cannot start gives no picture, and does not hang or crash', async () => {
  const camera = new Camera(() => 'C:/there/is/no/such/program.exe')
  assert.equal(await camera.take(''), null)
  assert.equal(await camera.take('x'), null)
  camera.stop()
})

test('odd characters and half messages do not end anything', async () => {
  const [stream, got] = [new PassThrough(), []]
  jsonLines(stream, (message) => got.push(message))
  const odd = Buffer.from(`${JSON.stringify({ title: 'a\u2028b\u2029é' })}\n{"half": \n${JSON.stringify({ id: 2 })}\r\n{"cut":"off`)
  // Cut in the middle of a character too.
  for (let i = 0; i < odd.length; i += 3) stream.write(odd.subarray(i, i + 3))
  stream.end()
  await new Promise((resolve) => stream.on('close', resolve))
  assert.deepEqual(got, [{ title: 'a\u2028b\u2029é' }, { id: 2 }])
})

test('a screen chosen on the phone stays, until the work goes somewhere else', () => {
  const watched = new Watched()
  assert.equal(watched.now(false), 0)
  watched.choose(2, false)
  assert.equal(watched.now(false), 2)
  watched.saw(1, 2)
  watched.saw(1, 2)
  assert.equal(watched.now(false), 2, 'nothing is open there, and it is shown all the same')
  assert.equal(watched.now(true), 0, 'a new command: he sees where it happens')
  watched.choose(3, true)
  assert.equal(watched.now(true), 3, 'looking around during a job')
  watched.saw(1, 3)
  watched.saw(2, 3)
  assert.equal(watched.now(true), 0, 'the front window went to another screen')
  watched.choose(1, false)
  watched.saw(2, 1)
  watched.choose(3, false)
  watched.saw(1, 1)
  watched.saw(1, 3)
  assert.equal(watched.now(false), 3, 'a late picture of the last choice changes nothing')
})
