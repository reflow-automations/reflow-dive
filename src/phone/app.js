const $ = (id) => document.getElementById(id)
const show = (id) => { for (const name of ['pair', 'unlock', 'remote']) $(name).hidden = name !== id; turn() }

const post = (path, data, type = 'application/json', more = {}) =>
  // Outside, a request can hang for minutes without failing.
  fetch(path, { signal: AbortSignal.timeout(path === '/talk' ? 20_000 : 5000), method: 'POST', headers: { 'content-type': type, 'x-dive': '1', ...more }, body: type === 'application/json' ? JSON.stringify(data ?? {}) : data })

/** Sends something and says so when it did not arrive. Gives true when it did. */
async function deliver(path, data, type, more) {
  const reply = await post(path, data, type, more).catch(() => null)
  if (reply?.ok) return true
  if (reply?.status === 401) start()
  else note(reply?.status === 429 ? 'Te veel achter elkaar. Wacht een minuutje.' : reply ? 'Niet gelukt, probeer het nog eens' : 'Slechte verbinding. Ik weet niet of het is aangekomen.')
  return false
}
/** A message about the phone itself, which stays until the computer says something new. */
function note(text) {
  $('status').textContent = text
  flash('status')
}
/** What the picture is. Held sideways only a picture that is not live says so. */
function caption(text) {
  $('screenNote').textContent = text
  if (text === 'Live beeld') delete document.querySelector('figure').dataset.note
  else document.querySelector('figure').dataset.note = text
}

/** Which of the three screens belongs here now. */
async function start() {
  try {
    const me = await (await fetch('/me', { signal: AbortSignal.timeout(5000) })).json()
    show(me.unlocked ? 'remote' : me.paired ? 'unlock' : 'pair')
    if (me.unlocked) { listen(); return setLive(live) }
    // A question that is still open belongs behind the PIN.
    clearInterval(countdown)
    last = {}
    if ($('review').open) $('review').close()
  } catch {
    offline()
    setTimeout(start, 3000)
  }
}

/** What is on the page is old now, and has to say so. */
function offline() {
  $('dot').className = ''
  note('Geen verbinding, ik probeer het opnieuw')
  $('status').classList.add('stays')
  caption('Oud beeld, geen verbinding')
}

$('pairForm').addEventListener('submit', async (event) => {
  event.preventDefault()
  const answer = await post('/pair', { code: $('code').value.trim(), pin: $('newPin').value })
  if (answer.ok) return start()
  const { why } = await answer.json().catch(() => ({}))
  $('pairProblem').textContent = why === 'pin' ? 'Kies minstens 6 cijfers, en niet 123456 of 000000.' : 'Deze code klopt niet of is verlopen. Vraag op je pc een nieuwe.'
})

$('unlockForm').addEventListener('submit', async (event) => {
  event.preventDefault()
  const answer = await post('/unlock', { pin: $('pin').value })
  $('pin').value = ''
  if (answer.ok) { $('unlockProblem').textContent = ''; return start() }
  const { why } = await answer.json().catch(() => ({}))
  $('unlockProblem').textContent = why === 'wait' ? 'Te vaak fout. Wacht 15 minuten.' : why === 'wrong' ? 'Deze pincode klopt niet.' : 'Deze telefoon moet opnieuw gekoppeld worden.'
  if (why === 'gone' || why === 'pair') setTimeout(start, 2500)
})

// -- what the computer says ----------------------------------------------------

let events = null
let last = {}
let countdown = null

function listen() {
  events?.close()
  events = new EventSource('/events')
  events.onmessage = ({ data }) => draw(JSON.parse(data))
  events.addEventListener('closed', () => { events.close(); start() })
  events.onerror = () => {
    offline()
    // The browser tries again by itself, but gives up when it was refused.
    if (events.readyState === EventSource.CLOSED) setTimeout(start, 3000)
  }
}

/** The screen of the phone stays on while the computer works: a phone that is off cannot stop it. */
let light = null
let lighting = false
async function stayOn(on) {
  if (!on) {
    light?.release().catch(() => {})
    light = null
  } else if (!lighting && !document.hidden && (!light || light.released)) {
    lighting = true
    light = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null
    lighting = false
    if (!last.busy) stayOn(false)
  }
}

function draw(state) {
  $('dot').className = state.locked ? '' : state.busy ? 'busy' : 'on'
  const doing = state.locked ? 'Je pc is vergrendeld' : state.status || (state.busy ? 'Bezig' : 'Klaar om te luisteren')
  if (doing !== $('status').textContent) note(doing)
  $('status').classList.toggle('stays', Boolean(state.busy || state.locked))
  $('heard').hidden = !state.heard
  $('heard').textContent = state.heard ? `Gehoord: ${state.heard}` : ''
  $('reply').textContent = state.reply
  if (state.heard !== last.heard || state.reply !== last.reply) flash('words')
  // Only about something that was done.
  $('wrong').hidden = !state.heard || state.busy || Boolean(state.review) || state.locked
  if (state.reply && state.reply !== last.reply && last.reply !== undefined) speak(state.reply)
  $('wipe').hidden = !state.drawn
  // An older program on the computer does not know this yet.
  $('bypass').hidden = state.bypass === undefined
  $('menu').classList.toggle('bypass', Boolean(state.bypass))
  $('bypass').setAttribute('aria-pressed', String(Boolean(state.bypass)))
  $('bypass').textContent = state.bypass ? `Bypass aan tot ${state.bypass}` : 'Bypass: uit'
  if (state.review?.id !== last.review?.id) ask(state.review)
  if (state.locked) caption('Geen beeld, je pc is vergrendeld')
  // A picture that was taken anyway while it works, or a new one when it has finished.
  // Only the live picture has the drawings in it.
  if (!state.locked && !state.review && !live && (state.picture !== last.picture || (last.busy && !state.busy) || state.drawn !== last.drawn)) once()
  last = state
  stayOn(state.busy && !state.locked)
}

// -- the words -------------------------------------------------------------------

/** What he heard goes into the box, to put right and send again. */
let filled = ''
$('heard').addEventListener('click', () => {
  // What he was typing himself is not thrown away for it.
  if ($('text').value.trim() && $('text').value !== filled) note('Er staat al iets in het vak. Maak het eerst leeg.')
  else $('text').value = filled = last.heard ?? ''
  if (sideways.matches) menu(true)
  $('text').focus()
})
$('wrong').addEventListener('click', async () => {
  $('wrong').hidden = true
  await deliver('/wrong', {})
})

/** An answer that came while the button was held. It is said when the button is let go. */
let later = ''
/** Reading the answers aloud. Off until the user wants it: others can hear it too. */
let aloud = localStorage.getItem('aloud') === 'on' && 'speechSynthesis' in window
function showAloud() {
  $('aloud').hidden = !('speechSynthesis' in window)
  $('aloud').setAttribute('aria-pressed', String(aloud))
  $('aloud').textContent = `Lees voor: ${aloud ? 'aan' : 'uit'}`
}
function speak(text) {
  if (!('speechSynthesis' in window)) return
  speechSynthesis.cancel()
  later = ''
  if (!aloud || !text || document.hidden) return
  if (held) return void (later = text)
  const words = new SpeechSynthesisUtterance(text)
  words.lang = 'nl-NL'
  speechSynthesis.speak(words)
}
$('aloud').addEventListener('click', () => {
  aloud = !aloud
  localStorage.setItem('aloud', aloud ? 'on' : 'off')
  showAloud()
  // A phone only lets a page speak after a touch, so it says something at once.
  if (aloud) speak('Ik lees de antwoorden voor.')
  else speechSynthesis.cancel()
})
showAloud()

async function picture(into = $('screen'), from = '/screen') {
  const answer = await fetch(from).catch(() => null)
  if (!answer?.ok) { if (into === $('screen')) caption('Geen beeld op dit moment'); return }
  const old = into.src
  into.src = URL.createObjectURL(await answer.blob())
  if (old.startsWith('blob:')) URL.revokeObjectURL(old)
  if (into === $('screen')) still(Number(answer.headers.get('x-age')))
}
/** The time says how old it is, also when somebody looks again much later. */
function still(age = 0) {
  caption(`Stil beeld van ${new Date(Date.now() - age * 1000).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`)
}

// -- live ------------------------------------------------------------------------

/** On unless the user stopped it. A picture that did not change is not sent again. */
let live = localStorage.getItem('live') !== 'off'
let tag = ''
let filming = 0

/** One picture after another, each asked for when the last one has arrived. */
async function film() {
  const mine = ++filming
  while (mine === filming && live && !document.hidden && !$('remote').hidden) {
    // Slower when nothing moves, and on mobile data.
    let wait = ['cellular'].includes(navigator.connection?.type) || navigator.connection?.saveData ? 900 : 300
    // The question shows a picture of its own, and behind the lock there is nothing to see.
    if (!last.locked && !$('review').open) {
      const reply = await fetch(`/live?seen=${encodeURIComponent(tag)}`, { signal: AbortSignal.timeout(10_000) }).catch(() => null)
      if (mine !== filming) return
      if (reply?.status === 401) return start()
      if (reply?.status === 204) wait = Math.max(wait, 700)
      const arrived = reply?.status === 204 || (reply?.status === 200 && (await put(reply)))
      if (mine !== filming) return
      if (arrived) {
        caption('Live beeld')
        chooser(Number(reply.headers.get('x-screens')), Number(reply.headers.get('x-screen')))
      } else {
        caption(reply?.status === 409 ? 'Geen beeld op dit moment' : 'Oud beeld, slechte verbinding')
        wait = 2500
      }
    }
    await new Promise((resolve) => setTimeout(resolve, wait))
  }
}
/** Shows a live picture. False when it did not arrive in one piece. */
async function put(reply) {
  const fresh = await reply.blob().catch(() => null)
  if (!fresh?.size) return false
  const old = $('screen').src
  $('screen').src = URL.createObjectURL(fresh)
  if (old.startsWith('blob:')) URL.revokeObjectURL(old)
  tag = reply.headers.get('x-tag') ?? ''
  return true
}
/** One picture while the live one is off, so the page never shows something else than is said. */
let looks = 0
async function once() {
  const mine = ++looks
  const reply = await fetch('/live?seen=', { signal: AbortSignal.timeout(10_000) }).catch(() => null)
  if (live || mine !== looks) return
  if (reply?.status !== 200 || !(await put(reply))) return caption('Geen beeld op dit moment')
  chooser(Number(reply.headers.get('x-screens')), Number(reply.headers.get('x-screen')))
  still()
}
function setLive(on) {
  // Another picture may have been shown in between.
  tag = ''
  live = on
  localStorage.setItem('live', on ? 'on' : 'off')
  $('live').textContent = on ? 'Zet beeld stil' : 'Zet live aan'
  $('live').setAttribute('aria-pressed', on)
  if (on) return film()
  filming++
  once()
}
$('live').addEventListener('click', () => setLive(!live))
$('wipe').addEventListener('click', () => { menu(false); deliver('/wipe') })
$('enlarge').addEventListener('click', () => {
  if (!sideways.matches) return $('enlarge').classList.toggle('big')
  // Sideways it is as large as it can be. A touch brings the last message back, or takes it away.
  if ($('more').classList.contains('open')) return menu(false)
  if ($('words').classList.contains('fresh')) return $('words').classList.remove('fresh')
  flash('words')
  flash('status')
})

// -- held sideways ----------------------------------------------------------------

/** Wide enough that the keyboard of a phone held upright is not taken for this. */
const sideways = matchMedia('(orientation: landscape) and (min-width: 500px) and (max-height: 560px)')
/** The bars of the phone go away, unless the user brought them back himself. */
let full = true
function turn() {
  const [root, on] = [document.documentElement, sideways.matches && !$('remote').hidden]
  if (on === root.classList.contains('game')) return
  root.classList.toggle('game', on)
  $('enlarge').classList.remove('big')
  $('enlarge').setAttribute('aria-label', on ? 'Laatste bericht tonen of verbergen' : 'Beeld groot of klein maken')
  menu(false)
  full = true
  if (on) { flash('words'); flash('status') } else if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
}
sideways.addEventListener('change', turn)
// A phone only allows this right after a touch.
document.addEventListener('pointerup', () => {
  if (full && !document.fullscreenElement && document.documentElement.classList.contains('game')) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {})
})
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && !document.hidden && document.documentElement.classList.contains('game')) full = false
})

function menu(open) {
  $('more').classList.toggle('open', open)
  $('menu').setAttribute('aria-expanded', String(open))
}
$('menu').addEventListener('click', () => menu(!$('more').classList.contains('open')))

/** Shows a message over the picture, as long as it takes to read it. */
const fading = {}
function flash(id) {
  const box = $(id)
  const { length } = box.textContent.trim()
  clearTimeout(fading[id])
  box.classList.toggle('fresh', length > 0)
  fading[id] = setTimeout(() => box.classList.remove('fresh'), Math.min(20_000, 4000 + length * 60))
}
// Whoever scrolls through a long answer is still reading.
$('words').addEventListener('scroll', () => $('words').classList.contains('fresh') && flash('words'))

/** Only there when the computer has more than one screen. */
function chooser(count, now) {
  const box = $('screens')
  box.hidden = !(count > 1)
  if (box.hidden) return
  if (box.children.length !== count) {
    box.replaceChildren(...Array.from({ length: count }, (_, i) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = `Scherm ${i + 1}`
      button.addEventListener('click', async () => {
        menu(false)
        const reply = await post('/view', { screen: i + 1 }).catch(() => null)
        if (!reply) note('Geen verbinding, niet aangekomen')
        else if (reply.status === 409 && last.busy) note('Wacht tot hij klaar is, of druk op STOP')
        else if (reply.ok && !live) once()
      })
      return button
    }))
  }
  ;[...box.children].forEach((button, i) => button.setAttribute('aria-pressed', i + 1 === now))
}

// -- yes or no -------------------------------------------------------------------

function ask(review) {
  clearInterval(countdown)
  if (!review) return $('review').open && $('review').close()
  $('what').textContent = review.title ?? review.what
  $('why').textContent = review.why ?? ''
  for (const [id, label, words] of [['asked', 'Jij vroeg', review.asked], ['typed', review.label ?? (review.certain ? 'In het veld staat' : 'Ik typte'), review.typed]]) {
    $(id).hidden = !words
    $(id).textContent = words ? `${label}: "${words}"` : ''
  }
  if ($('reviewScreen').src.startsWith('blob:')) URL.revokeObjectURL($('reviewScreen').src)
  $('reviewScreen').removeAttribute('src')
  picture($('reviewScreen'), '/screen?last')
  $('spot').hidden = !review.where
  if (review.where) {
    $('spot').style.left = `${review.where.x * 100}%`
    $('spot').style.top = `${review.where.y * 100}%`
  }
  const until = Date.now() + review.seconds * 1000
  const tick = () => {
    const seconds = Math.max(0, Math.round((until - Date.now()) / 1000))
    $('left').textContent = seconds ? `Vervalt over ${seconds} seconden` : 'Vervallen. Er is niets gedaan.'
    if (!seconds) $('yes').disabled = true
  }
  tick()
  countdown = setInterval(tick, 1000)
  // A thumb that was about to press something else must not hit Yes.
  $('yes').disabled = true
  setTimeout(() => ($('yes').disabled = Date.now() >= until), 700)
  if (!$('review').open) $('review').showModal()
  navigator.vibrate?.(200)
}
async function answer(yes) {
  const review = last.review
  $('review').close()
  if (!review) return
  // Still open there and not arrived: ask again, so it is clear that nothing was answered.
  if (!(await deliver('/answer', { id: review.id, yes })) && last.review?.id === review.id) $('review').showModal()
}
$('yes').addEventListener('click', () => answer(true))
$('no').addEventListener('click', () => answer(false))
$('review').addEventListener('cancel', (event) => { event.preventDefault(); answer(false) })

/** Keeps trying until it arrives, unless the user has gone on to something else. */
let stopping = 0
/** False while a stop has not arrived yet. */
let stopSent = true
async function stopNow(mine) {
  note('STOP versturen...')
  stopSent = false
  const reply = await post('/stop').catch(() => null)
  if (mine !== stopping) { stopSent = true; return }
  stopSent = Boolean(reply)
  if (reply?.ok) {
    navigator.vibrate?.(80)
    return note('Gestopt')
  }
  if (reply?.status === 401) return start()
  note('STOP is nog niet aangekomen, ik probeer het opnieuw')
  setTimeout(() => (mine === stopping ? stopNow(mine) : (stopSent = true)), 1000)
}
/** Something new is said before STOP has arrived. The stop still goes first. */
async function stopFirst() {
  if (stopSent) return void stopping++
  const mine = ++stopping
  for (let tries = 0; tries < 20 && mine === stopping; tries++) {
    if (await post('/stop').then((reply) => reply.ok || reply.status === 401, () => false)) break
    note('STOP is nog niet aangekomen, ik probeer het opnieuw')
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  stopSent = true
}
$('stop').addEventListener('click', () => {
  cancelled++
  release()
  stopNow(++stopping)
})
// A sign of life. Without it the computer stops what this phone had asked for.
let away = false
setInterval(async () => {
  if (document.hidden || $('remote').hidden) return
  const reply = await post('/here', { press: held }).catch(() => null)
  if (reply?.status === 401) return start()
  // The open connection does not always notice that it is gone.
  if (!reply?.ok) {
    away = true
    // While a stop is on its way, that is what the page has to say.
    return stopSent ? offline() : undefined
  }
  // The old connection can stay silent, and what it said last is old.
  if (away) { away = false; listen() }
}, 6000)

// While it is on, nothing is asked before sending and deleting. The computer says until when.
$('bypass').addEventListener('click', () => deliver('/bypass', { on: !last.bypass }))
$('lock').addEventListener('click', () => {
  if (confirm('Je pc vergrendelen? Daarna kun je hem niet meer op afstand besturen.')) deliver('/lock').then((done) => done && note('Je pc is vergrendeld'))
})
$('textForm').addEventListener('submit', async (event) => {
  event.preventDefault()
  await stopFirst()
  const text = $('text').value.trim()
  if (!text) return
  // The same words get the same number, so the computer does them once, also when it answered
  // and the answer got lost.
  if (text !== lastText.text) lastText = { text, id: newId() }
  if (!(await deliver('/text', lastText))) return
  lastText = {}
  if ($('text').value.trim() === text) $('text').value = ''
  menu(false)
})
let lastText = {}
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

// -- talking: only while the button is held -----------------------------------------

let stream = null
let opening = null
let meter = null
let ears = null
let letGo = null

async function microphone() {
  clearTimeout(letGo)
  if (stream?.active) return stream
  // Pressing twice while it opens must not open it twice.
  return (opening ??= openMicrophone().finally(() => (opening = null)))
}
async function openMicrophone() {
  stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } })
  const context = new AudioContext()
  meter = context.createAnalyser()
  meter.fftSize = 256
  // A longer look, long enough to tell a voice from a tick.
  ears = context.createAnalyser()
  ears.fftSize = 2048
  const source = context.createMediaStreamSource(stream)
  source.connect(meter)
  source.connect(ears)
  return stream
}
function closeMicrophone() {
  for (const track of stream?.getTracks() ?? []) track.stop()
  meter?.context.close()
  stream = meter = ears = null
}

/** Pieces go one after another, so they are heard in the order they were said. */
let sending = Promise.resolve()
/** Ends the recording that runs now. */
let finish = null

/** A pause this long ends a piece. The computer then starts on it while the user talks on. */
const PAUSE = 800
/** How loud it is right now, from 0 to 1. */
function loudness(data) {
  ears.getFloatTimeDomainData(data)
  let sum = 0
  for (const value of data) sum += value * value
  return Math.sqrt(sum / data.length)
}

/** Goes up at every STOP: what was said before it is not sent any more. */
let cancelled = 0
/** The press that goes on now. */
let held = ''
/** Says that the button was let go, until it arrives: the computer waits for it. */
async function letGoOf(press) {
  for (let tries = 0; tries < 20 && held !== press; tries++) {
    if (await post('/released', { press }).then((reply) => reply.ok || reply.status === 401, () => false)) return
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
}

/**
 * Records while the button is held, and sends a piece at every pause. When it cannot tell
 * speech from the room, everything goes in one piece when the button is let go.
 */
function listenIn(sound, mine) {
  const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((kind) => MediaRecorder.isTypeSupported(kind))
  const kind = type.split(';')[0]
  const data = new Float32Array(ears.fftSize)
  const opened = Date.now()
  const press = `${opened}-${mine}`
  held = press
  const [track] = sound.getAudioTracks()
  let [floor, sent, spoke, failed] = [0.01, 0, 0, false]
  let piece = null

  function begin() {
    const tape = new MediaRecorder(sound, { mimeType: type, audioBitsPerSecond: 32_000 })
    const made = { tape, begun: Date.now(), first: 0, voiced: 0, quiet: 0, parts: [], asked: cancelled }
    tape.ondataavailable = (event) => made.parts.push(event.data)
    tape.start()
    return (piece = made)
  }
  /** Sends a piece after the ones before it, or says that the user has finished. */
  function pass({ parts, begun, first, asked }, last) {
    const [said, clip] = [first || begun, new Blob(parts, { type: kind })]
    sending = sending.then(async () => {
      if (asked !== cancelled) return
      if (failed) return void (last && letGoOf(press))
      const ago = (at) => String(Date.now() - at)
      // With a number, so it can be sent again without being done again.
      const id = newId()
      const send = () => deliver('/talk', clip, kind, { 'x-ago': ago(said), 'x-pressed': ago(opened), 'x-press': press, 'x-more': last ? '0' : '1', 'x-id': id })
      if ((await send()) || (asked === cancelled && (await send()))) return
      // The rest of a story without its beginning does something else than was meant.
      failed = true
      letGoOf(press)
      if (sent > 1) note('Niet alles is aangekomen. Zeg het nog eens.')
    })
  }
  function end(last, done = piece) {
    const finished = () => {
      if (done.asked !== cancelled) return
      if (last && !sent && Date.now() - opened < 350) return note('Houd de knop vast terwijl je praat')
      // After the last pause there is often only silence. Even one short word is sent, though.
      if (sent && done.voiced < 100) {
        if (last) sending = sending.then(() => void letGoOf(press))
        return
      }
      sent++
      pass(done, last)
    }
    if (done.tape.state === 'inactive') return finished()
    done.tape.onstop = finished
    done.tape.stop()
  }
  /** The next one runs before this one stops, so no sound falls in between. */
  function next(send) {
    const done = piece
    begin()
    if (send) return end(false, done)
    done.tape.onstop = null
    done.tape.stop()
  }

  begin()
  const lost = () => {
    note('De microfoon viel weg. Zeg het laatste nog eens.')
    release()
  }
  track.addEventListener('ended', lost)
  let then = Date.now()
  const clock = setInterval(() => {
    const now = Date.now()
    const passed = Math.min(200, now - then)
    then = now
    const level = loudness(data)
    const loud = level > Math.max(floor * 3, 0.012)
    // Only silence says how loud the room is, so not while there is speech in this piece.
    floor = level < floor ? floor * 0.8 + level * 0.2 : piece.voiced ? floor : floor * 0.99 + level * 0.01
    if (loud) {
      piece.voiced += passed
      piece.quiet = 0
      piece.first ||= now
      spoke = now
    } else {
      piece.quiet += passed
      // One tick is not speech.
      if (piece.voiced < 100 && piece.quiet > 400) piece.first = piece.voiced = 0
    }
    const age = now - (piece.first || piece.begun)
    if (piece.voiced >= 100 && piece.quiet >= PAUSE) next(true)
    // A long story without a pause: at the first breath, or else before it gets too long.
    else if (piece.voiced && ((age > 20_000 && piece.quiet >= 150) || age > 28_000)) next(true)
    // Silence in front of a command is not kept.
    else if (!piece.voiced && now - piece.begun > 5000 && (sent || spoke)) next(false)
    // A stuck button must not turn into an open microphone.
    if (now - opened > 180_000 || (spoke && now - spoke > 30_000)) {
      release()
      navigator.vibrate?.(200)
      note('De microfoon is weer dicht. Laat los en houd de knop opnieuw vast.')
    }
  }, 50)
  finish = () => {
    clearInterval(clock)
    if (held === press) held = ''
    if (later) speak(later)
    track.removeEventListener('ended', lost)
    end(true)
  }
}

let holding = false
let holds = 0
async function hold(event) {
  // Its own voice must not end up in the recording.
  if ('speechSynthesis' in window) speechSynthesis.cancel()
  event.preventDefault()
  if (holding) return
  holding = true
  stopping++
  const mine = ++holds
  const pressed = Date.now()
  if (event.pointerId !== undefined) $('talk').setPointerCapture(event.pointerId)
  try {
    const sound = await microphone()
    if (!holding || mine !== holds) {
      // Let go before it was open, which happens the first time, when Android asks permission.
      if (mine === holds) {
        note(Date.now() - pressed > 900 ? 'De microfoon is nu klaar. Houd de knop vast en praat.' : 'Houd de knop vast terwijl je praat')
        closeSoon()
      }
      return
    }
    listenIn(sound, mine)
    post('/pressed').catch(() => {})
    navigator.vibrate?.(30)
    $('talk').classList.add('live')
    $('talkLabel').textContent = 'Ik luister. Bij een pauze begin ik al.'
    waves()
  } catch {
    note('Geef deze pagina toegang tot de microfoon, in de instellingen van je browser')
    release()
  }
}
function release() {
  if (!holding) return
  holding = false
  finish?.()
  finish = null
  $('talk').classList.remove('live')
  $('talkLabel').textContent = 'Houd vast en praat'
  closeSoon()
}
/** Kept open for a moment, so the next press starts at once. */
function closeSoon() {
  clearTimeout(letGo)
  letGo = setTimeout(closeMicrophone, 20_000)
}
$('talk').addEventListener('pointerdown', hold)
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) $('talk').addEventListener(name, release)
$('talk').addEventListener('keydown', (event) => { if (event.key === ' ' && !event.repeat) hold(event) })
$('talk').addEventListener('keyup', (event) => { if (event.key === ' ') release() })
$('talk').addEventListener('contextmenu', (event) => event.preventDefault())
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { release(); closeMicrophone() } else if (!$('remote').hidden) {
    caption('Oud beeld')
    start()
  }
})

function waves() {
  const canvas = $('wave')
  const pen = canvas.getContext('2d')
  const data = new Uint8Array(128)
  const frame = () => {
    pen.clearRect(0, 0, canvas.width, canvas.height)
    if (!holding || !meter) return
    meter.getByteFrequencyData(data)
    pen.fillStyle = '#020617'
    for (let i = 0; i < 24; i++) {
      const height = Math.max(3, (data[i * 2] / 255) * canvas.height)
      pen.fillRect(i * 10 + 2, (canvas.height - height) / 2, 6, height)
    }
    requestAnimationFrame(frame)
  }
  frame()
}

// -- on the home screen ------------------------------------------------------------

/** The browser's own question, kept until the user presses the button for it. */
let offer = null
/** Opened from the home screen already, so there is nothing to add. */
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
const isApp = () => installed || localStorage.getItem('installed') === 'yes'
/** Never gone: whoever does not see an icon has to be able to find out where it is. */
function showInstall() {
  $('install').hidden = false
  $('install').textContent = isApp() ? 'Waar is de app?' : 'Zet op beginscherm'
}
addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  offer = event
  // It is only offered when the app is not there, so it was taken off again.
  localStorage.removeItem('installed')
  showInstall()
})
addEventListener('appinstalled', () => {
  offer = null
  localStorage.setItem('installed', 'yes')
  showInstall()
  note('Reflow Dive staat op je beginscherm')
})
$('install').addEventListener('click', () => {
  menu(false)
  // It can be asked once. After a no, the browser itself decides when it may be asked again.
  const now = offer
  offer = null
  if (now) return void now.prompt().catch(() => how())
  how()
})
/** When the browser does not offer it: how to do it by hand. */
function how() {
  const apple = /iPhone|iPad/.test(navigator.userAgent)
  const there = isApp()
  $('howTitle').textContent = there ? 'Dive staat al als app op je telefoon' : 'Zet Reflow Dive op je beginscherm'
  $('howFound').hidden = !there
  $('howApple').hidden = there || !apple
  $('howAndroid').hidden = there || apple
  document.documentElement.classList.toggle('swipe', !there && !apple)
  $('how').showModal()
}
$('howClose').addEventListener('click', () => $('how').close())
showInstall()

/** A page that stays open for days would never get what is new. Not while he says or types something. */
const pageNow = () => Promise.all(['/', '/app.js', '/style.css'].map(async (path) => { const reply = await fetch(path); if (!reply.ok) throw new Error(path); return reply.text() })).then((parts) => parts.join(), () => null)
const pageThen = pageNow()
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) return
  const [was, now] = await Promise.all([pageThen, pageNow()])
  if (was && now && was !== now && !holding && !last.busy && !last.review && stopSent && ![...document.querySelectorAll('main:not([hidden]) input')].some((box) => box.value)) location.reload()
})

start()
// So the app says what is wrong when the computer is off.
navigator.serviceWorker?.register('/sw.js').catch(() => {})
