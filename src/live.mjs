/**
 * The live picture for the phone. A second reader takes it, so the one that looks up names
 * for a click never has to wait. It runs only while somebody is watching.
 */

import { spawn } from 'node:child_process'
import { jsonLines } from './lines.mjs'

const NOBODY_WATCHES = 15_000

export class Camera {
  #program
  #reader = null
  #waiting = new Map()
  #count = 0
  #off = null

  constructor(program) {
    this.#program = program
  }

  #start() {
    const reader = spawn(this.#program(), [], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true })
    this.#reader = reader
    const lost = () => {
      if (this.#reader === reader) this.#reader = null
      for (const answer of this.#waiting.values()) answer(null)
      this.#waiting.clear()
    }
    reader.on('exit', lost)
    reader.on('error', lost)
    reader.stdin.on('error', () => {})
    jsonLines(reader.stdout, (reply) => {
      this.#waiting.get(reply.id)?.(reply.error ? null : reply)
      this.#waiting.delete(reply.id)
    })
  }

  /**
   * The display with the front window, or number `screen`. `drawn` is what has to be drawn on it. `seen` is the tag of the picture the phone has already:
   * when nothing has changed only `same` comes back, which saves mobile data.
   */
  take(seen = '', drawn = [], screen = 0) {
    clearTimeout(this.#off)
    this.#off = setTimeout(() => this.stop(), NOBODY_WATCHES)
    this.#off.unref?.()
    if (!this.#reader) this.#start()
    const id = ++this.#count
    return new Promise((resolve) => {
      const late = setTimeout(() => {
        this.#waiting.delete(id)
        resolve(null)
      }, 3000)
      this.#waiting.set(id, (reply) => {
        clearTimeout(late)
        resolve(reply)
      })
      this.#reader.stdin.write(`${JSON.stringify({ id, cmd: 'screen', text: seen, drawn, screen })}\n`)
    })
  }

  stop() {
    clearTimeout(this.#off)
    this.#reader?.kill()
    this.#reader = null
  }
}
