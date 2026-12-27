/**
 * Local speech-to-text through one warm faster-whisper process.
 *
 * The model is loaded once and stays loaded, because reloading it for every phrase is
 * what makes local Whisper feel slow. Audio never leaves the computer. Each clip is written
 * to a temporary file and deleted as soon as it has been read.
 *
 * With a video card there can be a second one, the quick one: a smaller model that is ready in half
 * the time. What it hears is only used to begin early. The large one has the last word.
 */

import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const WORKER = join(HERE, 'speech.py')

/** The Python the installer set up, or one that already has faster-whisper. */
function resolvePython() {
  const installed = join(homedir(), '.claude-dive/venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
  for (const python of [process.env.CLAUDE_DIVE_PYTHON, installed, 'python3']) {
    if (python && spawnSync(python, ['-c', 'import faster_whisper'], { stdio: 'ignore', windowsHide: true }).status === 0) return python
  }
  return null
}

/** One folder for all clips. Each clip is gone as soon as it has been read. */
let clips = null
let clipNumber = 0
process.on('exit', () => {
  if (clips) rmSync(clips, { recursive: true, force: true })
})

/** The Python that worked before, so a restart does not have to look for it. */
let found = null

/** One process with one model. `quick`: the small one, which may be missing. Then nobody has to hear about it. */
function listener(quick = false) {
  const warn = (line) => quick || console.warn(line)
  let proc = null
  let ready = false
  let unavailable = false
  /** How often the worker ended soon after it was started. */
  let quickEnds = 0
  let begun = 0
  /** It has worked before, so an end later on is worth another try, always. */
  let worked = false
  /** Serialises requests: the worker handles one clip at a time, in order. */
  let chain = Promise.resolve()
  /** Resolver for the single in-flight transcription, keyed by nothing because
   *  the chain guarantees one at a time. */
  let pending = null
  let stdoutBuf = ''
  /** The video card writes a sentence out in a third of a second, the processor in more than one. */
  let fast = false
  let waiting = 0
  /**
   * Start the worker if it is not already running. Safe to call more than once.
   * The model download (~140 MB for base.en) happens inside the worker on first
   * ever run; `ready` simply flips later in that case.
   */
  function start() {
    if (proc || unavailable) return
    const python = (found ??= resolvePython())
    if (!python && !existsSync(WORKER)) {
      unavailable = true
      return
    }
    if (!python) {
      unavailable = true
      warn('local STT unavailable: faster-whisper not importable by python3 (run the installer again)')
      return
    }

    begun = Date.now()
    stdoutBuf = ''
    const worker = spawn(python, ['-u', WORKER, ...(quick ? ['--quick'] : [])], {
      // Explicit env, plus an unbuffered stdio so lines arrive promptly.
      env: { ...process.env, PYTHONUNBUFFERED: '1' },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    })
    proc = worker
    proc.stdin.on('error', () => {})

    proc.stdout.on('data', (d) => {
      stdoutBuf += d.toString()
      let nl
      while ((nl = stdoutBuf.indexOf('\n')) >= 0) {
        const line = stdoutBuf.slice(0, nl).trim()
        stdoutBuf = stdoutBuf.slice(nl + 1)
        if (!line) continue
        let msg
        try {
          msg = JSON.parse(line)
        } catch {
          continue
        }
        if (msg.ready) {
          ready = worked = true
          fast = msg.where === 'video card'
          console.log(`local STT ready (faster-whisper ${msg.model ?? ''}${msg.where ? `, ${msg.where}` : ''})`)
          continue
        }
        if (msg.note) {
          warn(msg.note)
          continue
        }
        // Otherwise it is a transcription result or a per-clip error.
        if (pending) {
          const p = pending
          pending = null
          if (typeof msg.text === 'string') p.resolve({ text: msg.text, sure: msg.sure ?? 0 })
          else p.reject(new Error(msg.error || 'transcription failed'))
        } else if (msg.error && !ready) {
          // A startup error (bad import / model load) before ready: give up.
          unavailable = true
          warn(`local STT unavailable: ${msg.error}`)
        }
      }
    })

    proc.stderr.on('data', (d) => {
      const s = d.toString().trim()
      if (s && process.env.CLAUDE_DIVE_DEBUG === '1') console.log('[whisper]', s)
    })

    const ended = (code) => {
      if (proc !== worker) return
      proc = null
      ready = false
      if (pending) {
        pending.reject(new Error('whisper worker exited'))
        pending = null
      }
      // Nobody may be there to start it again, so it does that itself. When it keeps ending at
      // once there is something wrong with it, and then it says so.
      quickEnds = Date.now() - begun < 60_000 ? quickEnds + 1 : 0
      if (quickEnds >= 5 && (quick || !worked)) {
        unavailable = true
        return warn(`local STT unavailable: it stopped ${quickEnds} times in a row (${code})`)
      }
      setTimeout(start, quickEnds ? Math.min(2000 * quickEnds, 60_000) : 0)
    }
    proc.on('exit', ended)
    proc.on('error', (error) => ended(error.message))
  }

  /**
   * Transcribe one audio buffer. Resolves to { text, sure }: the text can be empty. Rejects
   * only on a real failure; the caller decides how to surface that. Requests are
   * serialised so the single worker is never asked to do two at once.
   *
   * @param {Buffer} buffer
   * @param {string} contentType  the MediaRecorder mime, used only to pick an ext
   * @param {string} words  names that are likely in it, such as those on the screen
   * @returns {Promise<{ text: string, sure: number }>}
   */
  function transcribe(buffer, contentType, words = '') {
    if (!ready || !proc) return Promise.reject(new Error('local STT not ready'))

    const run = () =>
      new Promise((resolve, reject) => {
        const ext = contentType?.includes('ogg')
          ? 'ogg'
          : contentType?.includes('wav')
            ? 'wav'
            : contentType?.includes('mp4') || contentType?.includes('mpeg')
              ? 'mp4'
              : 'webm'
        let file
        try {
          clips ??= mkdtempSync(join(tmpdir(), 'claude-dive-'))
          // It is empty most of the time, so a cleaning of the temporary files can take it away.
          mkdirSync(clips, { recursive: true })
          file = join(clips, `clip-${++clipNumber}.${ext}`)
          writeFileSync(file, buffer)
        } catch (err) {
          return reject(err)
        }
        // Guard against a wedged worker: never hang the turn forever.
        const timer = setTimeout(() => {
          if (pending !== mine) return
          pending = null
          reject(new Error('local STT timed out'))
          // Its late answer would be taken for the next phrase, so it starts afresh.
          proc?.kill()
        }, 30_000)
        const done = (fn) => (v) => {
          clearTimeout(timer)
          fn(v)
        }
        const mine = (pending = { resolve: done(resolve), reject: done(reject) })
        try {
          proc.stdin.write(`${JSON.stringify({ path: file, words })}\n`)
        } catch (err) {
          clearTimeout(timer)
          pending = null
          reject(err)
        }
      })

    // Append to the chain so calls run one after another; return this call's result.
    waiting++
    const result = chain.then(run, run).finally(() => waiting--)
    chain = result.then(
      () => {},
      () => {},
    )
    return result
  }

  return { start, transcribe, ready: () => ready, unavailable: () => unavailable, hasTime: () => ready && fast && waiting === 0 }
}

const large = listener()
const early = listener(true)

export function startWhisper() {
  large.start()
  // Only where videokaart.ps1 has put it.
  if (existsSync(join(homedir(), '.claude-dive/model-turbo/model.bin'))) early.start()
}
/** True once the model is loaded and the worker can transcribe. */
export const whisperReady = large.ready
/** True when we know local STT can never come up (no Python / no package). */
export const whisperUnavailable = large.unavailable
/** Whether a clip can be written out on the side, before it is certain that the sentence is over. */
export const whisperHasTime = large.hasTime
export const whisperTranscribe = large.transcribe
/** The same for the quick one. Without it nothing begins early, and all the rest works as before. */
export const quickHasTime = early.hasTime
export const quickTranscribe = early.transcribe
