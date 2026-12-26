import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PassThrough } from 'node:stream'
import { jsonLines } from '../src/lines.mjs'
import { Camera } from '../src/live.mjs'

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
