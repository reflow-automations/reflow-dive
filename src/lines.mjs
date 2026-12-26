/**
 * One JSON message per line, from a helper program. Only a real line end counts: readline
 * also cuts at odd characters that a window title or a chat can hold. Half a message, from a
 * helper that was stopped while writing, is skipped instead of ending everything.
 */

import { StringDecoder } from 'node:string_decoder'

export function jsonLines(stream, onMessage, onBroken = () => {}) {
  const decoder = new StringDecoder('utf8')
  let parts = []
  stream.on('data', (data) => {
    const pieces = decoder.write(data).split('\n')
    parts.push(pieces.shift())
    for (const piece of pieces) {
      const line = parts.join('')
      parts = [piece]
      if (!line.trim()) continue
      let message
      try {
        message = JSON.parse(line)
      } catch {
        onBroken()
        continue
      }
      onMessage(message)
    }
  })
}
