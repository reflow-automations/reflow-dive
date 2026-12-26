/** Nothing real is ever started from here: only three pretend programs that talk in lines of JSON. */
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'

function program(answer) {
  const it = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), kill() {} })
  let rest = ''
  it.stdin.on('data', (data) => {
    rest += data
    for (let end; (end = rest.indexOf('\n')) >= 0; rest = rest.slice(end + 1)) {
      const message = JSON.parse(rest.slice(0, end))
      setImmediate(() => answer(message, (reply) => it.stdout.write(`${JSON.stringify(reply)}\n`)))
    }
  })
  return it
}
export function spawn(path) {
  if (/deskdive\.exe$/.test(path)) return program((message, out) => globalThis.DESK(message, out))
  if (/names\.exe$/.test(path)) return program((message, out) => globalThis.READER(message, out))
  if (/hands\.exe$/.test(path)) return program((message, out) => globalThis.HAND(message, out))
  throw new Error(`the simulation starts no real programs: ${path}`)
}
export const execFileSync = spawn
