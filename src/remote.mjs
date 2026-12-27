/**
 * The phone as a microphone and remote. A small web server that only this computer can
 * reach. Tailscale Serve puts it on the user's own private network, with HTTPS.
 *
 * A request has to pass all of these before it can do anything:
 *   1. it comes in through Tailscale, from the user who owns this computer, and from another
 *      device: a browser on this computer could be worked by Claude
 *   2. it carries the key of a phone that was paired with a code shown on this computer
 *   3. that phone was unlocked with its PIN less than 15 minutes ago
 *   4. it was sent by our own page, not by another website
 * It holds no rules about what may be clicked. Those are in listen.mjs and risk.mjs, and
 * are stricter when a command comes from here.
 */

import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { createServer } from 'node:http'

const MINUTE = 60_000
export const UNLOCKED_FOR = 15 * MINUTE
const CODE_LASTS = 15 * MINUTE
/** The page says every few seconds that it is there. After this long it is gone. */
export const GONE_AFTER = 20_000
const MAX_AUDIO = 3_000_000

const sha = (text) => createHash('sha256').update(text).digest('hex')
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))
const hashPin = (pin, salt) => scryptSync(pin, salt, 32).toString('hex')

/** Six digits or more, and not the first thing anyone would try. */
export function goodPin(pin) {
  if (typeof pin !== 'string' || !/^\d{6,12}$/.test(pin)) return false
  const steps = [...pin].slice(1).map((digit, i) => Number(digit) - Number(pin[i]))
  return !(new Set(steps).size === 1 && Math.abs(steps[0]) <= 1)
}

/** The paired phones, their PINs and who is unlocked. Only hashes are kept on disk. */
export class Phones {
  constructor(file, now = Date.now) {
    this.file = file
    this.now = now
    this.unlocked = new Map()
    this.code = null
    this.wrong = 0
    this.blockedUntil = 0
    this.list = []
    try {
      if (existsSync(file)) this.list = JSON.parse(readFileSync(file, 'utf8'))
      if (!Array.isArray(this.list)) throw new Error('not a list')
    } catch {
      // Damaged, for example by a power cut. Kept aside, and the phone has to be paired again.
      this.list = []
      renameSync(file, `${file}.kapot`)
    }
  }

  save() {
    // Whole or not at all: a power cut must not leave half a file.
    writeFileSync(`${this.file}.nieuw`, JSON.stringify(this.list, null, 1), { mode: 0o600, flush: true })
    renameSync(`${this.file}.nieuw`, this.file)
  }

  /** A new code for one phone, to be read from the screen of this computer. */
  newCode() {
    this.code = { value: String(randomInt(0, 1e8)).padStart(8, '0'), until: this.now() + CODE_LASTS, tries: 0 }
    return this.code.value
  }

  /** Gives the key for this phone, or null. */
  pair(code, pin) {
    const open = this.code
    if (!open || this.now() > open.until || typeof code !== 'string') return null
    if (!same(sha(code), sha(open.value))) {
      if (++open.tries >= 5) this.code = null
      return null
    }
    if (!goodPin(pin)) return null
    this.code = null
    const key = randomBytes(32).toString('base64url')
    const salt = randomBytes(16).toString('hex')
    const phone = { id: randomBytes(6).toString('hex'), key: sha(key), salt, pin: hashPin(pin, salt), wrong: 0, since: new Date(this.now()).toISOString() }
    this.list.push(phone)
    this.save()
    this.unlocked.set(phone.id, this.now() + UNLOCKED_FOR)
    return key
  }

  /** The phone that belongs to a key, or null. */
  find(key) {
    if (typeof key !== 'string' || !key) return null
    const hash = sha(key)
    return this.list.find((phone) => same(phone.key, hash)) ?? null
  }

  /** ok, wrong, wait (too many tries) or gone (this phone has to be paired again). */
  unlock(phone, pin) {
    if (this.now() < this.blockedUntil) return 'wait'
    if (typeof pin === 'string' && pin.length <= 12 && same(hashPin(pin, phone.salt), phone.pin)) {
      phone.wrong = 0
      this.wrong = 0
      this.save()
      this.unlocked.set(phone.id, this.now() + UNLOCKED_FOR)
      return 'ok'
    }
    phone.wrong++
    if (++this.wrong >= 5) {
      this.wrong = 0
      this.blockedUntil = this.now() + UNLOCKED_FOR
    }
    if (phone.wrong >= 10) {
      this.list = this.list.filter((other) => other !== phone)
      this.save()
      return 'gone'
    }
    this.save()
    return 'wrong'
  }

  isUnlocked(phone) {
    return (this.unlocked.get(phone.id) ?? 0) > this.now()
  }

  /** Every real use keeps it open a little longer. */
  used(phone) {
    if (this.isUnlocked(phone)) this.unlocked.set(phone.id, this.now() + UNLOCKED_FOR)
  }

  forgetAll() {
    this.list = []
    this.unlocked.clear()
    this.code = null
    this.save()
  }
}

const HEADERS = {
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; manifest-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
  'permissions-policy': 'microphone=(self), camera=(), geolocation=()',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
}
const PAGE = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/icon.svg': ['icon.svg', 'image/svg+xml'],
  '/icon-192.png': ['icon-192.png', 'image/png'],
  '/icon-512.png': ['icon-512.png', 'image/png'],
  '/sw.js': ['sw.js', 'text/javascript; charset=utf-8'],
  '/offline.html': ['offline.html', 'text/html; charset=utf-8'],
  '/offline.js': ['offline.js', 'text/javascript; charset=utf-8'],
}

function body(request, limit) {
  return new Promise((resolve, reject) => {
    const parts = []
    let size = 0
    request.on('data', (part) => {
      size += part.length
      if (size > limit) {
        reject(Object.assign(new Error('too large'), { status: 413 }))
        request.destroy()
      } else parts.push(part)
    })
    request.on('end', () => resolve(Buffer.concat(parts)))
    request.on('error', reject)
  })
}

/**
 * Starts the server. `host` is the name the phone uses, `owner` the Tailscale login that may
 * use it. `hooks`: talk(audio, type, about), pressed(), here(press), released(press), wipe(), text(words), answer(id, yes), stop(), lock(),
 * screen(fresh) giving a picture, live(seen) giving the picture of now, view(number) going to
 * another screen, bypass(on), gone() when no phone has said anything for a while.
 */
export function startRemote({ port, host, owner, self = [], phones, hooks, folder = new URL('./phone/', import.meta.url), log = () => {}, goneAfter = GONE_AFTER }) {
  const state = { status: '', heard: '', reply: '', busy: false, review: null, locked: false, drawn: false, bypass: '' }
  const listeners = new Set()
  let recent = []
  /** A stop also counts for sound that is still coming in. */
  let stops = 0
  /** That a browser on this computer was refused is said once. */
  let told = false

  // Tailscale writes this header itself, over whatever the sender put there.
  const bare = (address) => address?.trim().toLowerCase().replace(/^::ffff:/, '')
  const mine = new Set(['127.0.0.1', '::1', ...self.map(bare)])
  const fromHere = (request) => {
    const from = String(request.headers['x-forwarded-for'] ?? '').split(',').map(bare).filter(Boolean)
    return !from.length || from.some((address) => mine.has(address))
  }

  const send = (listener) => listener.response.write(`data: ${JSON.stringify(state)}\n\n`)
  const update = (change) => {
    Object.assign(state, change)
    for (const listener of listeners) send(listener)
  }
  /** When each phone last said anything. A connection that is lost outside does not close here. */
  const seen = new Map()
  /** The phone that gave the last command. Another one that lies there does not stand in for it. */
  let worker = null
  const lastSeen = () => (worker ? (seen.get(worker) ?? 0) : Math.max(0, ...seen.values()))
  const connected = () => lastSeen() > 0 && Date.now() - lastSeen() <= goneAfter
  /** Numbers of commands that arrived. On a bad line the same one can come twice. */
  const arrived = []
  const again = (phone, id) => {
    if (!id || typeof id !== 'string') return false
    if (arrived.some((one) => one.phone === phone && one.id === id)) return true
    arrived.push({ phone, id: id.slice(0, 60) })
    arrived.splice(0, arrived.length - 50)
    return false
  }
  /** A phone whose time is up stops seeing anything as well. */
  const sweep = () => {
    for (const listener of listeners) {
      if (phones.list.includes(listener.phone) && phones.isUnlocked(listener.phone)) listener.response.write(': still here\n\n')
      else {
        listeners.delete(listener)
        listener.response.end('event: closed\ndata: {}\n\n')
      }
    }
    if (lastSeen() && !connected()) {
      if (worker) seen.delete(worker)
      else seen.clear()
      worker = null
      hooks.gone()
    }
  }
  const sweeping = setInterval(sweep, Math.min(5000, goneAfter))

  async function answer(request, response) {
    const reply = (status, data) => {
      response.writeHead(status, { ...HEADERS, 'content-type': 'application/json' })
      response.end(JSON.stringify(data ?? {}))
    }
    const { pathname } = new URL(request.url, 'http://local')
    // Wrong name: another website pointed at this computer. Wrong login: someone else.
    if (request.headers.host !== host || request.headers['tailscale-user-login'] !== owner) return reply(403)
    if (fromHere(request)) {
      if (!told) log(`phone: refused, because it ${request.headers['x-forwarded-for'] ? 'came from this computer itself' : 'did not say where it came from'}`)
      told = true
      return reply(403)
    }
    if (request.method === 'GET' && Object.hasOwn(PAGE, pathname)) {
      const [file, type] = PAGE[pathname]
      response.writeHead(200, { ...HEADERS, 'content-type': type })
      return response.end(readFileSync(new URL(file, folder)))
    }
    const posting = request.method === 'POST'
    if (posting && (request.headers.origin !== `https://${host}` || request.headers['x-dive'] !== '1')) return reply(403)
    if (!posting && request.method !== 'GET') return reply(405)
    if (!posting && !['same-origin', undefined].includes(request.headers['sec-fetch-site'])) return reply(403)

    const key = request.headers.cookie?.match(/(?:^|;\s*)__Host-dive=([\w-]+)/)?.[1]
    const phone = phones.find(key)
    const json = async () => {
      try {
        const data = JSON.parse((await body(request, 10_000)).toString('utf8'))
        return data && typeof data === 'object' ? data : {}
      } catch (error) {
        if (error.status) throw error
        return {}
      }
    }

    if (pathname === '/me' && !posting) return reply(200, { paired: Boolean(phone), unlocked: Boolean(phone && phones.isUnlocked(phone)) })
    if (pathname === '/pair' && posting) {
      const { code, pin } = await json()
      if (!goodPin(pin)) return reply(400, { why: 'pin' })
      const made = phones.pair(code, pin)
      log(made ? 'phone paired' : 'phone: wrong pairing code')
      if (!made) return reply(403, { why: 'code' })
      response.setHeader('set-cookie', `__Host-dive=${made}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${90 * 24 * 3600}`)
      return reply(200)
    }
    if (!phone) return reply(401, { why: 'pair' })
    if (pathname === '/unlock' && posting) {
      const result = phones.unlock(phone, (await json()).pin)
      if (result !== 'ok') log(`phone: unlock ${result}`)
      return reply(result === 'ok' ? 200 : 403, { why: result })
    }
    if (!phones.isUnlocked(phone)) return reply(401, { why: 'pin' })
    seen.set(phone, Date.now())
    // Only a sign of life: it does not keep the phone unlocked.
    if (pathname === '/here' && posting) {
      const { press } = await json()
      if (!worker || worker === phone) hooks.here(String(press ?? '').slice(0, 40))
      return reply(200)
    }

    if (pathname === '/events' && !posting) {
      response.writeHead(200, { ...HEADERS, 'content-type': 'text/event-stream', 'x-accel-buffering': 'no' })
      const listener = { response, phone }
      listeners.add(listener)
      send(listener)
      response.on('close', () => listeners.delete(listener))
      return
    }
    if (pathname === '/screen' && !posting) {
      const picture = await hooks.screen(!request.url.includes('last'))
      if (!picture) return reply(409)
      // Its age, not its time: the clock of the phone can be different.
      response.writeHead(200, { ...HEADERS, 'content-type': picture.type, 'x-age': String(Math.max(0, Math.round((Date.now() - picture.at) / 1000))) })
      return response.end(picture.data)
    }
    if (pathname === '/live' && !posting) {
      const { searchParams } = new URL(request.url, 'http://local')
      const shot = await hooks.live((searchParams.get('seen') ?? '').slice(0, 40))
      if (!shot) return reply(409)
      const about = { ...HEADERS, 'x-tag': String(shot.tag), 'x-screens': String(shot.screens), 'x-screen': String(shot.screen) }
      // Nothing changed, so nothing is sent: that saves mobile data.
      response.writeHead(shot.same ? 204 : 200, shot.same ? about : { ...about, 'content-type': shot.type })
      return response.end(shot.same ? undefined : shot.data)
    }
    if (!posting) return reply(404)

    // Stop always works, also when there were too many requests.
    if (pathname === '/stop') {
      stops++
      phones.used(phone)
      await hooks.stop()
      return reply(200)
    }
    // The button was let go, and there was nothing more to send.
    if (pathname === '/released') {
      const { press } = await json()
      hooks.released(String(press ?? '').slice(0, 40))
      return reply(200)
    }
    if (pathname === '/pressed') {
      hooks.pressed()
      return reply(200)
    }
    if (pathname === '/wipe') {
      await hooks.wipe()
      return reply(200)
    }
    recent = recent.filter((at) => at > Date.now() - MINUTE)
    if (recent.length >= 60) return reply(429)
    recent.push(Date.now())
    phones.used(phone)
    worker = phone
    if (pathname === '/talk') {
      const type = request.headers['content-type'] ?? ''
      if (!/^audio\/(?:webm|ogg|mp4|wav)/.test(type)) return reply(415)
      const before = stops
      // Looked at before the sound comes in: that can take long on a bad connection.
      const now = Date.now()
      const since = (name) => now - Math.min(120_000, Math.max(0, Number(request.headers[name]) || 0))
      const about = { said: since('x-ago'), pressed: since('x-pressed'), press: String(request.headers['x-press'] ?? '').slice(0, 40), more: request.headers['x-more'] === '1' }
      const audio = await body(request, MAX_AUDIO)
      if (audio.length < 500) return reply(400)
      reply(202)
      if (again(phone, request.headers['x-id'])) return
      if (before !== stops) return
      return hooks.talk(audio, type, about)
    }
    if (pathname === '/text') {
      const { text, id } = await json()
      if (typeof text !== 'string' || !text.trim() || text.length > 2000) return reply(400)
      reply(202)
      if (again(phone, id)) return
      return hooks.text(text.trim())
    }
    if (pathname === '/wrong') {
      reply(202)
      return hooks.wrong()
    }
    if (pathname === '/answer') {
      const { id, yes } = await json()
      // Only for the question that is on the screen of the phone right now.
      if (!state.review || id !== state.review.id || typeof yes !== 'boolean') return reply(409)
      update({ review: null })
      // It arrived. What comes of it is shown by itself, and can take a while.
      reply(200)
      return hooks.answer(id, yes)
    }
    if (pathname === '/view') {
      const { screen } = await json()
      if (!Number.isInteger(screen) || screen < 1 || screen > 16) return reply(400)
      return reply((await hooks.view(screen)) ? 200 : 409)
    }
    // What it has to become, and not "the other way round": the same press can arrive twice.
    if (pathname === '/bypass') {
      const { on } = await json()
      if (typeof on !== 'boolean') return reply(400)
      hooks.bypass(on)
      return reply(200)
    }
    if (pathname === '/lock') {
      await hooks.lock()
      return reply(200)
    }
    return reply(404)
  }

  const server = createServer((request, response) => {
    answer(request, response).catch((error) => {
      if (!response.headersSent) response.writeHead(error.status ?? 500, HEADERS)
      response.end()
      if (!error.status) log(`phone: ${error.message}`)
    })
  })
  server.requestTimeout = 30_000
  server.headersTimeout = 10_000
  return new Promise((resolve, reject) => {
    server.on('error', reject)
    server.listen(port, '127.0.0.1', () =>
      resolve({
        port: server.address().port,
        update,
        state,
        connected,
        sweep,
        close() {
          clearInterval(sweeping)
          for (const { response } of listeners) response.end()
          server.close()
          server.closeAllConnections()
        },
      }),
    )
  })
}
