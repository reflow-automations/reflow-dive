// The order of things in the main program, in a pretend world. Run with: node --test tests/
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { describe, test } from 'node:test'

const file = join(import.meta.dirname, 'nabootsing', 'scenarios.mjs')
const run = (name) => new Promise((resolve) => execFile(process.execPath, [file, name], { timeout: 40_000 }, (error, out) => resolve({ ok: !error, out })))
const { out } = await run('--namen')
describe('the order of things', { concurrency: 10 }, () => {
  for (const name of JSON.parse(out)) {
    test(name, async () => {
      const result = await run(name)
      assert.ok(result.ok, result.out)
    })
  }
})
