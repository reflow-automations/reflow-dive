/**
 * A pretend computer, motor and Claude around the real main program. The motor follows the rules
 * of motor/src/control/owner.rs: a pause makes a new run, and refuses pictures and actions.
 */
import { rmSync } from 'node:fs'
import { build } from './bouw.mjs'

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
export async function until(check, ms = 6000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(10)) if (check()) return true
  return false
}
globalThis.FAKE_APPS = ['Slack', 'WhatsApp', 'Google Chrome', 'Claude', 'Kladblok'].map((name) => ({ name, id: name }))

// -- the motor ---------------------------------------------------------------------------
export const motor = { state: 'ready', run: 1, review: null, asked: '', did: [], drawn: 0, pause() { Object.assign(this, { state: 'paused', run: this.run + 1, review: null, drawn: 0 }) } }
const display = { id: 1, primary: true, bounds: { x: 0, y: 0, width: 1440, height: 840 } }
let reviews = 0
globalThis.DESK = async (message, out) => {
  const { id, method, params = {} } = message
  if (id === undefined) return
  const ok = (info, image) => out({ id, result: { content: [{ type: 'text', text: JSON.stringify(info) }, ...(image ? [{ type: 'image', data: 'AA', mimeType: 'image/png' }] : [])] } })
  const no = (text) => out({ id, result: { isError: true, content: [{ type: 'text', text }] } })
  const status = () => ({ state: motor.state, generation_id: motor.run, review_id: motor.review })
  const paused = () => motor.state === 'paused'
  await wait(5)
  // What the user does in the bar.
  globalThis.BAR = out
  if (method === 'initialize') return out({ id, result: {} })
  if (method === 'deskdive/pause') {
    if (!paused()) motor.pause()
    return out({ id, result: status() })
  }
  if (method === 'deskdive/rest') {
    if (motor.state === 'running') motor.state = 'ready'
    return out({ id, result: status() })
  }
  if (method === 'deskdive/confirm') {
    if (motor.review !== params.review_id) return out({ id, error: { message: 'gone' } })
    motor.did.push(`yes: ${motor.asked}`)
    Object.assign(motor, { review: null, state: 'running' })
    return out({ id, result: {} })
  }
  const { name, arguments: given = {} } = params
  if (name === 'session_status') return ok(status())
  if (name === 'session_resume') {
    if (paused()) motor.state = 'ready'
    return ok(status())
  }
  if (paused()) return no('Blocked(Paused)')
  if (name === 'desktop_observe' && screen.asleep) motor.oldPictures = (motor.oldPictures ?? 0) + 1
  if (name === 'desktop_observe') return ok({ width: 1440, height: 840, bounds: display.bounds, monitors: [display], active_window: { app: screen.app, title: screen.title, bounds: display.bounds } }, true)
  if (name === 'overlay_annotate') {
    motor.drawn = given.shapes.length
    return ok({ status: 'executed' })
  }
  if (given.ask) {
    Object.assign(motor, { review: ++reviews, asked: given.ask, state: 'reviewing' })
    return ok({ status: 'reviewing', review_id: motor.review })
  }
  motor.state = 'running'
  const { run } = motor
  await wait(40)
  if (run !== motor.run) return no('Blocked(Paused)')
  const { action = {} } = given
  const at = action.click?.target?.point
  const hit = at && screen.items.find((item) => Math.abs(item.y - at.y * 840) < 2)
  const opens = given.update?.semantic_action
  // A wait of nothing only asks whether the user has the mouse.
  if (action.wait?.nanos !== 1_000_000) motor.did.push(opens ? `${opens.intent} ${opens.target}` : hit ? `click ${hit.name}` : action.text !== undefined ? `type ${action.text}` : Object.keys(action)[0])
  screen.effect(hit?.name ?? '', action)
  return ok({ status: 'executed' })
}

// -- the hands -------------------------------------------------------------------------------
/** `touch()` is the user who takes the mouse. Every act takes `ms`. */
export const hand = { did: [], down: false, why: null, ms: 60, touch: () => (hand.why ??= 'hand') }
globalThis.HAND = async (message, out) => {
  const { id, cmd } = message
  if (cmd === 'stop') {
    hand.why = 'told'
    hand.down = false
    return out({ id, ok: true })
  }
  if (cmd === 'arm') {
    hand.why = null
    return out({ id, ok: true })
  }
  out({ id, event: 'begun', ms: hand.ms * message.do.length })
  for (const [act, one] of message.do.entries()) {
    if (hand.why) return out({ id, stopped: hand.why, act })
    hand.down = true
    await wait(hand.ms)
    if (hand.why) {
      hand.down = false
      return out({ id, stopped: hand.why, act })
    }
    hand.down = false
    hand.did.push({ ...one, over: message.over, quiet: message.quiet, motor: motor.state })
    screen.effect('', one)
  }
  out({ id, ok: true })
}

// -- the screen, as the reader sees it -----------------------------------------------------
export const button = (name, i = 0, kind = 'button') => ({ name, kind, x: 100, y: 100 + 40 * i, width: 80, height: 30 })
export const screen = { hwnd: 11, title: 'Window', process: 'slack', app: 'Slack', items: [], content: '', picture: 0, marked: '', last: '', effect: () => screen.picture++ }
/** A page or a file that was opened comes in front. */
globalThis.OPENED = (what) => {
  motor.did.push(what)
  screen.effect('', { opened: what })
}
globalThis.READER = async ({ id, cmd, ...asked }, out) => {
  await wait(3)
  const say = (answer) => out({ id, ...answer })
  const now = `${screen.hwnd} ${screen.picture}`
  const { hwnd, title, process, app, items } = screen
  if (cmd === 'wake') {
    const was = !screen.asleep
    screen.asleep = false
    return say({ on: true, was })
  }
  if (cmd === 'list') return say({ process, app, items })
  if (cmd === 'focus') return say({ hwnd: String(hwnd), window: title, process, app, class: screen.class ?? '', admin: screen.admin, role: screen.role ?? 'AXTextArea', label: screen.label ?? 'Field', control: 'Edit/1', inside: '', password: screen.password, value: screen.value ?? '' })
  if (cmd === 'address') return say({ address: screen.address ?? '' })
  if (cmd === 'playing') return say(screen.playing === null ? { error: 'late' } : { ok: true, playing: Boolean(screen.playing) })
  if (cmd === 'windows') return say({ windows: [String(hwnd)], open: [{ id: String(hwnd), app, process, title }, ...(screen.behind ? [screen.behind] : [])] })
  if (cmd === 'front' && screen.behind?.id === asked.hwnd) {
    Object.assign(screen, { hwnd: Number(asked.hwnd), app: screen.behind.app, process: screen.behind.process, title: screen.behind.title, behind: null })
    return say({ ok: true })
  }
  if (cmd === 'at') return say({ name: '', kind: '', process, hwnd: String(hwnd), class: '', window: title, ...items.find((item) => item.x === asked.x && item.y === asked.y) })
  if (cmd === 'spots') return say({ spots: asked.at.map(([x, y]) => ({ name: '', kind: '', process, app, hwnd: String(hwnd), class: '', ...items.find((item) => Math.abs(item.x - x) <= item.width / 2 && Math.abs(item.y - y) <= item.height / 2) })) })
  if (cmd === 'arrange') {
    motor.did.push(`arrange ${asked.to} ${asked.hwnd}`)
    screen.picture++
    return say({ ok: true, gone: true })
  }
  if (cmd === 'front_on') return say(screen.frontOn?.(asked.screen) ?? { ok: true, screens: 3 })
  if (cmd === 'set') return say(screen.set?.(asked) ?? { ok: true })
  if (cmd === 'prompt') return say(screen.terminal === undefined ? { error: 'no terminal text' } : { text: screen.terminal })
  if (cmd === 'copy') globalThis.COPIED = asked.text
  if (cmd === 'terminal') return say({ text: screen.box ?? '' })
  if (cmd === 'content') return say({ text: screen.content })
  if (cmd === 'look') {
    if (asked.mark) screen.marked = now
    const still = screen.last === now
    screen.last = now
    return say({ hwnd: String(hwnd), title, process, still: screen.moving === undefined && still, moving: screen.moving ?? (still ? 0 : 0.01), ...(asked.mark ? {} : { changed: screen.marked !== now, part: screen.marked === now ? 0 : 0.01 }) })
  }
  if (cmd === 'activate') {
    if (screen.closed) return say({ problem: 'not open' })
    Object.assign(screen, { app: asked.name, process: asked.name.toLowerCase(), hwnd: hwnd + 1, title: asked.name })
    return say({ ok: true, hwnd: String(screen.hwnd), process: screen.process, app: screen.app, title: screen.title })
  }
  if (cmd === 'sound') motor.did.push(`sound ${asked.what}`)
  return say({ ok: true })
}

// -- Claude --------------------------------------------------------------------------------
/** `brain(words, use)` gives the reply. `use(steps, done)` calls the tool and gives what it says. */
/** `inside`: messages that came in while a turn ran. `sentBack`: what the Stop hook wanted first. */
/** `writes`: how many ms it takes to write one step. Then the steps come in one by one, before the call. */
export const claude = { writes: 0, brain: async () => 'Klaar.', tokens: 5000, got: [], cleared: 0, inside: [], sentBack: [], gears: [], results: 0, asides: true }
globalThis.CLAUDE = (prompt, options) => {
  const [results, waiting] = [[], []]
  let [more, next, cut] = [null, null, null]
  const give = (message) => {
    results.push(message)
    more?.()
  }
  /** Words between two calls. */
  claude.say = (text) => give({ type: 'assistant', message: { model: 'pretend', content: [{ type: 'text', text }], usage: { input_tokens: claude.tokens } } })
  const hook = options.hooks.PostToolUse[0].hooks[0]
  const announce = options.hooks.PreToolUse?.[0].hooks[0]
  const event = (one) => give({ type: 'stream_event', event: one })
  let calls = 0
  /** Writes a call the way the real one comes in. `until`: cut off after so many steps. */
  claude.write = async (steps, { done, until = Infinity, id = `call-${++calls}`, ms = claude.writes } = {}) => {
    event({ type: 'message_start', message: {} })
    event({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id, name: 'mcp__mac__do', input: {} } })
    const piece = (partial_json) => event({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json } })
    piece('{"steps":[')
    for (const [i, step] of steps.entries()) {
      if (i >= until) return id
      const text = (i ? ',' : '') + JSON.stringify(step)
      piece(text.slice(0, 7))
      await wait(ms)
      piece(text.slice(7))
    }
    piece(`]${done === undefined ? '' : `,"done":${JSON.stringify(done)}`}}`)
    event({ type: 'content_block_stop', index: 0 })
    event({ type: 'message_stop' })
    return id
  }
  const stopHook = options.hooks.Stop?.[0].hooks[0]
  const ended = new Error('the turn ended in the hook')
  /** What Claude Code says just before a call goes to the tool, or is refused. */
  claude.announce = async (id) => announce?.(typeof id === 'object' ? id : { tool_use_id: id })
  /** Any piece of the line, for tests that write calls in their own way. */
  claude.event = event
  /** The same for a drawing: stroke by stroke. */
  claude.strokes = async (steps, { id = `call-${++calls}`, ms = 50, until = Infinity, half } = {}) => {
    event({ type: 'message_start', message: {} })
    event({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id, name: 'mcp__mac__do', input: {} } })
    const piece = (partial_json) => event({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json } })
    const [{ paint: { strokes, ...pen } }] = steps
    piece(`{"steps":[{"paint":{${Object.entries(pen).map(([key, value]) => `${JSON.stringify(key)}:${JSON.stringify(value)},`).join('')}"strokes":[`)
    for (const [i, stroke] of strokes.entries()) {
      if (i >= until) return id
      await wait(ms)
      piece((i ? ',' : '') + JSON.stringify(stroke))
      if (i === strokes.length - 2) half?.()
    }
    piece(']}}]}')
    event({ type: 'message_stop' })
    return id
  }
  void (async () => {
    for await (const message of prompt) {
      waiting.push(message)
      next?.()
    }
  })()
  void (async () => {
    for (;;) {
      while (!waiting.length) await new Promise((resolve) => (next = resolve))
      const { content } = waiting.shift().message
      if (content === '/clear') {
        claude.cleared++
        await wait(60)
        claude.tokens = 5000
        give({ type: 'result', subtype: 'success', result: '' })
        continue
      }
      const { text } = content[0]
      claude.got.push(text)
      const use = async (steps, done, { id, ...more } = {}) => {
        if (claude.writes && !id) id = await claude.write(steps, { done })
        await claude.announce(id ?? `call-${++calls}`)
        const { content: said } = await globalThis.DO({ steps, done, ...more })
        // As Claude Code does it: a message that waits is read when the call has ended, in the same turn.
        const words = claude.asides ? waiting.splice(0).map(({ message }) => message.content[0].text) : []
        claude.inside.push(...words)
        if ((await hook()).continue === false) {
          await wait(30)
          throw ended
        }
        return [said[0].text, ...words].join('\n')
      }
      const stopped = new Promise((resolve) => (cut = () => resolve(null)))
      const think = async () => {
        let answer = await claude.brain(text.split('\n\n[')[0].split('\n').pop(), use)
        for (let more; (more = (await stopHook?.({ last_assistant_message: answer ?? '' }))?.hookSpecificOutput?.additionalContext); ) {
          claude.sentBack.push(more)
          answer = await claude.brain(more, use)
        }
        return answer
      }
      const reply = await Promise.race([stopped, think().catch((error) => (error === ended ? '' : Promise.reject(error)))])
      cut = null
      claude.results++
      give({ type: 'assistant', message: { model: 'pretend', content: [], usage: { input_tokens: claude.tokens } } })
      give(reply === null ? { type: 'result', subtype: 'error_during_execution', is_error: true } : { type: 'result', subtype: 'success', result: reply })
    }
  })()
  return {
    async interrupt() {
      await wait(40)
      const left = waiting.map(({ uuid }) => uuid).filter(Boolean)
      cut?.()
      return { still_queued: left }
    },
    async applyFlagSettings(settings) {
      claude.gears.push(settings.effortLevel)
    },
    async setModel(model) {
      claude.gears.push(model)
    },
    async *[Symbol.asyncIterator]() {
      for (;;) {
        while (!results.length) await new Promise((resolve) => (more = resolve))
        yield results.shift()
      }
    },
  }
}

// -- the program itself ----------------------------------------------------------------------
const { file, folder } = build()
globalThis.FAKE_HOME = folder
process.on('exit', () => rmSync(folder, { recursive: true, force: true }))
const write = process.stdout.write.bind(process.stdout)
if (!process.argv.includes('--laat-zien')) process.stdout.write = () => true
export const print = (text) => write(`${text}\n`)
export const dive = await import(`file:///${file.replaceAll('\\', '/')}`)
export const { state } = dive
/** Everything that stood in the bar. */
export const bar = []
dive.bar.show = (text) => void bar.push(text)
await wait(60)

/** Said at the computer, and just finished. */
export const voice = (text) => dive.handle(text, { mine: state().stops, saidAt: Date.now() - 900, during: state().listOf, ended: Date.now() - 1 })
/**
 * Talks into the microphone of the computer, in real time. `parts` are what he says and the pauses in
 * ms: ['open de map', 300, 'met offertes']. The quick listener hears it after 60 ms, the large one after 330.
 */
export async function speak(parts, { quick = (text) => text, large = (text) => text, end = 1300, ms = 60 } = {}) {
  const feed = (speak.feed ??= dive.listen())
  const loud = Buffer.alloc(960)
  for (let i = 0; i < 960; i += 2) loud.writeInt16LE(i % 4 ? 6000 : -6000, i)
  const soft = Buffer.alloc(960)
  const said = []
  const now = () => said.join(' ')
  globalThis.QUICK = async () => {
    const text = now()
    await wait(ms)
    return { text: quick(text), sure: 0 }
  }
  globalThis.HEARS = () => large(now())
  const times = {}
  const begun = Date.now()
  let frame = 0
  // A frame of 30 ms at a time, by the clock and not by the timers.
  const play = async (sound, ms) => {
    for (const until = frame + Math.round(ms / 30); frame < until; ) {
      feed(sound)
      const ahead = begun + ++frame * 30 - Date.now()
      if (ahead > 0) await wait(ahead)
    }
  }
  await play(soft, 150)
  for (const part of parts) {
    if (typeof part === 'number') await play(soft, part)
    else {
      said.push(part)
      await play(loud, Math.max(390, part.length * 30))
    }
  }
  times.last = Date.now()
  await play(soft, end)
  return times
}
/** Said on the phone while press `press` goes on, or as its last piece. */
export const talk = (text, { press = 'p', more = false, ms = 200, ago = 1000, pressed = Date.now() - ago - 100 } = {}) => void dive.phoneHooks.talk({ text, ms }, 'audio/webm', { said: Date.now() - ago, pressed, press, more })
/** What the phone shows. */
export const phone = { status: '', reply: '', review: null }
export const phoneOn = () => dive.setRemote({ state: phone, connected: () => true, update: (change) => Object.assign(phone, change), sweep() {}, close() {} })
export const quiet = () => until(() => !state().busy && !state().turn)
