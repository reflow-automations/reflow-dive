/**
 * The conversation with Claude.
 */

import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { createSdkMcpServer, query, tool } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import * as ahead from './ahead.mjs'
import { afterNo, review, showDraft, stoppedSince } from './asking.mjs'
import { bar } from './bar.mjs'
import { AFTER_BIG, asides, becomesBig, big, BIG_MEMORY, gear, looksBig, passed, passOn, shift } from './bigjob.mjs'
import * as brief from './brief.mjs'
import { bypassOn } from './bypass.mjs'
import { PROMPT, STEP } from './brief.mjs'
import { aboutNow, quickly } from './commands.mjs'
import * as dutch from './dutch.mjs'
import { t } from './dutch.mjs'
import { GREW, Job } from './job.mjs'
import { fail, log, say } from './log.mjs'
import { rest } from './motor.mjs'
import { startMenu } from './opening.mjs'
import { phonePicture } from './phone.mjs'
import { firstPart } from './quick.mjs'
import { askAx } from './reader.mjs'
import { currentScreen, describe, screenAhead } from './screen.mjs'
import { EFFORT } from './settings.mjs'
import { showAnswer } from './showing.mjs'
import { direct, dive, freshNews, halted, inbox, news, own, pause, refresh, story, tell, usage } from './state.mjs'
import { hands, lifted, runSteps } from './steps.mjs'
import { moreToSay } from './talking.mjs'
import * as win from './windows.mjs'
import { WINDOWS } from './windows.mjs'
import { approves, meansGo } from './words.mjs'

/** Claude Code as the user installed it. It is run as is, and signs itself in. */
function claudePath() {
  if (WINDOWS) return win.findClaude() ?? fail('Claude Code is missing. Run install.ps1 again.')
  try {
    return execFileSync('which', ['claude'], { encoding: 'utf8' }).trim()
  } catch {
    const usual = join(homedir(), '.local/bin/claude')
    return existsSync(usual) ? usual : fail('Claude Code is missing. Run install.sh again.')
  }
}

/** The reply to a job that ended with its last step, without another round of Claude. */
let finished = null

const handsServer = createSdkMcpServer({
  name: 'mac',
  tools: [
    tool(
      'do',
      brief.DO,
      { steps: z.array(STEP).max(brief.MOST_STEPS), ...(WINDOWS && brief.DONE ? { done: brief.DONE, ...brief.JOB } : {}) },
      // Its positions belong to the picture it has now. The first steps can be running: see ahead.mjs.
      async ({ steps, done, plan, part, note }) => {
        finished = null
        const call = ahead.callIsHere()
        // Begun early, and it is not certain yet that this is what he wants.
        if (!(await certain())) return { content: [{ type: 'text', text: 'Nothing was done: he said something else.' }] }
        story.mark('called')
        if (!big() && turnStops === dive.stops && (plan || story.now?.rounds >= GREW)) await becomesBig()
        const mine = big()
        const before = mine?.progress()
        mine?.report({ plan, part, note })
        if (mine && mine.progress() !== before) bar.show(mine.progress(), 60_000)
        refresh()
        const over = ahead.running(call) ? null : mine?.over()
        if (over) {
          mine.asked = true
          log(`the job has to ask: ${over}, after ${mine.calls} calls`)
          // The first time it does not work Claude says why itself. Else the program asks, at once.
          if (over === 'stuck' && !mine.told) {
            mine.told = true
            return { content: [{ type: 'text', text: 'Nothing was done: this part keeps going wrong. Stop now. Say in two short sentences what you tried and why it does not work, and ask him what to do.' }] }
          }
          finished = mine.question(over)
          return { content: [{ type: 'text', text: 'Nothing was done. The user is asked whether to go on.' }] }
        }
        const list = JSON.stringify(steps)
        if (steps.length && list === dive.inVain) {
          dive.inVain = ''
          mine?.round(steps, '0 of 1 steps done')
          return { content: [{ type: 'text', text: 'Not done again: exactly these steps changed nothing a moment ago. Take another way, or use wait_for when it only needs time.' }] }
        }
        try {
          const { content, proven, broken, change, other } = await ahead.perform(call, steps, Boolean(done?.trim()) && !mine)
          const repeats = steps.some((step) => step.scroll || step.sound || step.hold_ms || step.times || step.wait_for || step.wait_ms || step.read)
          dive.inVain = !repeats && /NOTHING CHANGED/.test(content[0].text) ? list : ''
          if (mine) {
            // What he broke off did not go wrong.
            mine.round(steps, broken ? '' : content[0].text)
            if (!halted() && !dive.talkedOn) await passOn()
            return { content }
          }
          // A small job hears him too, when it was broken off for that or takes more than a moment.
          if (!proven && !halted() && !dive.talkedOn && (broken || story.now?.rounds >= 2)) await passOn()
          // Claude says that this is all of it, and the program saw that it worked. Then there is
          // nothing left to look at, and the next command can start at once.
          if (done && proven && !halted() && !dive.talkedOn && !moreToSay()) {
            finished = done.trim().slice(0, 300)
            return { content: [content[0]] }
          }
          // The steps were done and something changed. Only Claude can say whether it is the right thing, but he
          // need not wait for that to see that it is busy with the end.
          if (done?.trim() && change === true && other === undefined && !halted() && !dive.talkedOn && !broken && !dive.otherThing) {
            const soon = 'Uitgevoerd. Ik kijk het nog even na.'
            tell({ reply: soon })
            bar.show(soon, 8000)
          }
          return { content }
        } catch (error) {
          log(`steps refused: ${error.message}`)
          mine?.round(steps, '0 of 1 steps done')
          return { content: [{ type: 'text', text: `0 of ${steps.length} steps done: ${error.message}.` }] }
        }
      },
      { alwaysLoad: true },
    ),
  ],
})

export let wake = null
/** What this turn was begun early for. See guess.mjs. */
let early = null
/** Whether something of this turn may be done or said. Waits while that is not certain yet. */
export const certain = async () => (early ? early.verdict : true)
/** Claude is working on a command, or it is being prepared with its picture. */
export let turn = false
/** Claude really has it, so a stop has to cut Claude off. */
export let handed = false
/** The number of the turn that Claude has. It never comes back, so an old alarm cannot hit a new turn. */
export let turnNumber = 0
/** Counts the commands that Claude was given. */
export let given = 0
/** The count of stops when that command was given. */
export let turnStops = 0

/** How many tokens Claude had to read for its last answer. */
let memory = 0

/**
 * One conversation runs all day, and every old screen in it is read again with each command.
 * So at a quiet moment it starts afresh. The last commands stay, in words.
 */
const LARGE = 60_000
const TOO_LARGE = 100_000
const QUIET = 60_000
let forgetting = false
let idleSince = Date.now()

function mayForget() {
  if (!WINDOWS || turn || dive.quick || inbox.length || review !== null || dive.draft || dive.stoppedJob || dive.lastReply.endsWith('?')) return false
  const quiet = Date.now() - idleSince
  // The last thing was a big job.
  const after = dive.bigEnded === idleSince ? AFTER_BIG - 100 : 0
  return (memory > TOO_LARGE && quiet >= after) || (memory > LARGE && quiet >= Math.max(QUIET - 100, after))
}

/**
 * One sentence can come in as several pieces, with a breath in between. What is waiting behind a
 * piece and belongs to it goes along, so it is one command and one round for Claude.
 */
const TOGETHER = 4000
function joined(next) {
  const follows = (piece) => piece && !piece.whole && !next.whole && piece.from === next.from && piece.stops === next.stops && (next.press ? piece.press === next.press : next.spoken && piece.spoken && piece.saidAt - next.ended < TOGETHER)
  while (follows(inbox[0])) {
    const piece = inbox.shift()
    Object.assign(next, { text: `${next.text} ${piece.text}`, ended: piece.ended, badly: next.badly || piece.badly })
    if (next.entry) next.entry.said = next.text
  }
  return next
}

/**
 * Hands Claude one command at a time, each with the screen as it is by then. The next one
 * waits for the result of this one, so a stop can still take it back, and the rules for the
 * phone stay with the right command.
 */
async function* commands() {
  for (;;) {
    while (turn || dive.quick || !inbox.length) {
      // `sent` runs when Claude Code asks for the next one, so when it has this one.
      for (let one; (one = asides.shift()); one.sent()) yield one.message
      if (mayForget()) {
        forgetting = turn = true
        yield { type: 'user', message: { role: 'user', content: '/clear' }, parent_tool_use_id: null }
        continue
      }
      // Looked at again when it has been quiet for a while.
      const later = memory > LARGE ? setTimeout(() => wake?.(), QUIET) : null
      await new Promise((resolve) => (wake = resolve))
      clearTimeout(later)
    }
    const next = joined(inbox.shift())
    // What came in while something else ran can be one of the commands that need no Claude.
    const stale = () => next.guess?.dead || next.stops !== dive.stops || (next.from === 'phone' && !dive.remote?.connected())
    if (!next.whole && !next.tried && !stale() && (await quickly(next, true))) continue
    // "Ga door", an answer to its question and a correction belong to the big job.
    const since = Date.now() - idleSince
    const answers = dive.job?.asked && dive.job.number === given && since < 600_000
    const again = Boolean(dive.job) && !next.whole && !(answers && dutch.meansNo(next.text)) && ((dive.job.broken && since < 120_000) || answers || (meansGo(next.text) && (dive.job.number === given || !dive.stoppedJob)))
    if (again && memory > BIG_MEMORY) {
      inbox.unshift(next)
      forgetting = turn = true
      yield { type: 'user', message: { role: 'user', content: '/clear' }, parent_tool_use_id: null }
      continue
    }
    turn = true
    early = next.guess ?? null
    const leave = () => {
      turn = false
      early = null
      if (next.entry?.dropped) story.now = null
      if (big()) dive.job.runs = false
      refresh()
    }
    const mended = dive.job?.broken
    if (again) dive.job.goOn(meansGo(next.text) || approves(next.text) ? '' : next.text)
    else if (next.whole) dive.job && !dive.job.ended && (dive.job.runs = dive.job.number === given)
    else {
      if (dive.job) Object.assign(dive.job, { runs: false, asked: false, broken: false })
      if (answers) dive.job = null
      const why = WINDOWS && looksBig(next.text)
      if (why) dive.job = new Job(next.text, { why })
    }
    if (big()) dive.job.number = given + 1
    dive.stoppedJob = false
    dive.lastQuick = null
    turnStops = next.stops
    story.begin(next.entry)
    if (story.now) story.now.big = Boolean(big())
    dive.source = next.from
    await shift(Boolean(big()))
    if (stale()) {
      leave()
      continue
    }
    dive.working = next.whole ?? next.text
    dive.workingPress = next.press
    // The same command goes on, so what was typed for it is still in the field.
    if (!next.whole) dive.typed = ''
    refresh()
    await phonePicture?.catch(() => {})
    // A text that was approved can still be on its way to its own window.
    await hands
    // Moving the mouse between two commands pauses DeskDive, and then it takes no picture.
    await lifted().catch(() => {})
    // "Open WhatsApp en stuur ...": that opens while Claude did not even begin. Opening is harmless, so it
    // does not wait for the end of the sentence.
    const first = WINDOWS && !next.whole && !again && !next.started?.length && !next.badly ? firstPart(next.text, aboutNow()) : null
    if (first && !stale()) {
      dive.ahead = null
      const { content } = await runSteps({ steps: [first], quiet: true, harmless: true }, turnStops)
      if (content[0].text.startsWith('1 of 1 steps done')) next.started = [first]
      // Until Claude has its steps the mouse is his own.
      await rest()
    }
    const screen = (await screenAhead()) ?? (await currentScreen().catch(() => null))
    story.mark('screen')
    if (stale()) {
      leave()
      continue
    }
    if (dive.draft) dive.draft.asked = false
    const goesOn = !next.whole
      ? []
      : [
          `This belongs to the command before it, which is not finished: the user went on talking. ${next.session ? `The text is in the box of "${next.session}" already, not sent. If it has to change, click that session, press Ctrl+U and type the whole new text.` : 'If it changes what you were doing, work it in first: to change a text you typed, click that field, press Ctrl+A and type the whole new text.'}${next.left === '[]' ? '' : ` Then do the steps that were waiting: ${next.left}.`} If it is a next command, first do what was waiting, and then this`,
        ]
    const hints = WINDOWS ? brief.hintsFor(next.text, { items: screen?.names?.items, apps: startMenu.map(({ name }) => name), own: own.read().lines }) : []
    const started = next.started?.length ? [`Of this command these steps are done already, so do only the rest: ${JSON.stringify(next.started)}`] : []
    const badly = next.badly ? ['These words were heard badly, so some can be wrong. When they make no sense with this screen, ask him to say it again'] : []
    const mouse = next.from === 'phone' ? [] : await whereHePoints(next, screen)
    // It can have been stopped or broken off while the mouse was looked at. From here nothing waits.
    if (stale()) {
      leave()
      continue
    }
    if (next.guess) next.guess.took = { news: [...news], direct: [...direct] }
    const before = direct.length ? [`Already done directly, before you: ${direct.splice(0).join(', ')}`] : []
    const about = !dive.job || dive.job.ended
      ? []
      : again
        ? [`${mended ? 'He broke off this big job to put something right. Do that first, and then go on with the job' : 'Go on with this big job. Look in the picture what is there already, and do not do it again'}. ${dive.job.card()}`, brief.BIG_RULES]
        : big()
          ? next.whole ? [] : [brief.BIG_RULES]
          : [`A big job is not finished. Only go on with it when he asks. ${dive.job.card()}`]
    dive.inVain = ''
    const free = bypassOn() ? ['He switched the questions off for now. So do not ask him either whether you may send or delete something. Do only what he said, and once'] : []
    const said = [...before, ...free, ...mouse, ...freshNews(), ...about, ...goesOn, ...started, ...badly, ...hints].map((line) => `[${line}]`).concat(next.text).join('\n')
    const content = [{ type: 'text', text: screen ? `${said}\n\n[${describe(screen, next.text)}]` : said }]
    if (screen) content.push({ type: 'image', source: { type: 'base64', media_type: screen.image.mimeType, data: screen.image.data } })
    handed = true
    finished = null
    turnNumber++
    given++
    yield { type: 'user', message: { role: 'user', content }, parent_tool_use_id: null }
  }
}

/**
 * "Klik hier", "wat is dit": his mouse says what he means. Only when he moved it himself, because a job
 * leaves the mouse where it clicked last.
 */
async function whereHePoints({ text }, screen) {
  if (!WINDOWS || !screen || !/\b(?:hier|dit|deze|dat|die|daar|here|this|that)\b/i.test(text)) return []
  const at = await dive.pointed
  if (!at || at.x === undefined || (dive.leftAt && Math.hypot(at.x - dive.leftAt.x, at.y - dive.leftAt.y) < 6)) return []
  const { bounds, width, height } = screen.info
  const [x, y] = [(at.x - bounds.x) / bounds.width, (at.y - bounds.y) / bounds.height]
  if (x < 0 || y < 0 || x > 1 || y > 1) return []
  return [`His mouse is at ${Math.round(x * width)},${Math.round(y * height)}${at.name ? `, on "${at.name.slice(0, 80)}"` : ''}. Use that only when his words point at something`]
}

/** Claude is only still being broken off from something that was begun early. For him nothing runs. */
export const onlyDropped = () => Boolean(early?.dead)

/** Claude has finished its command, or was cut off. `counts`: false when it was begun early for nothing. */
async function endTurn(counts = true) {
  await afterNo()
  await rest()
  // A text that is in the box, and that the user was never asked about.
  if (dive.draft && !dive.draft.id && !stoppedSince(dive.draft)) showDraft()
  turn = false
  handed = false
  early = null
  // For him no command ended here, so the clock and the place of the mouse stay what they were.
  if (!counts) return
  idleSince = Date.now()
  void askAx('pointer').then((at) => (dive.leftAt = at))
}

export let session = null
export function startClaude() {
  Object.assign(gear, { model: usage.model, effort: EFFORT })
  session = query({
    prompt: commands(),
    options: {
      ...gear,
      systemPrompt: PROMPT,
      cwd: homedir(),
      pathToClaudeCodeExecutable: process.env.CLAUDE_DIVE_CLAUDE_PATH ?? claudePath(),
      // Screen control and nothing else: no built-in tools, no settings files, and
      // no account connectors (Gmail, QuickBooks and so on) behind an open mic.
      mcpServers: { mac: handsServer },
      strictMcpConfig: true,
      settingSources: [],
      tools: [],
      // On Windows it uses what Claude Code is signed in with. An API key costs money for each
      // command, so that is only used when somebody chose it.
      env: { ...(WINDOWS ? { ...win.plainEnvironment(process.env), ...win.chosenKey(process.env) } : process.env), ENABLE_CLAUDEAI_MCP_SERVERS: 'false', CLAUDE_CODE_ENABLE_FINE_GRAINED_TOOL_STREAMING: '1' },
      // Screens can show anything, so conversations are not kept on disk.
      persistSession: false,
      // Its steps come in while it writes them, so the hands can begin.
      includePartialMessages: true,
      canUseTool: async (name, input) =>
        name === 'mcp__mac__do'
          ? { behavior: 'allow', updatedInput: input }
          : { behavior: 'deny', message: 'Only `do` is available.' },
      // Ends the turn right after the last step, when that was all of it.
      hooks: {
        PreToolUse: [{ matcher: 'mcp__mac__do', hooks: [async (input) => {
          ahead.callComes(input.tool_use_id)
          return {}
        }] }],
        PostToolUse: [{ matcher: 'mcp__mac__do', hooks: [async (input) => {
          // What Claude Code really used, to see whether another effort arrived.
          if (story.now && input?.effort?.level) story.now.effort = input.effort.level
          return finished === null ? {} : { continue: false, stopReason: 'done' }
        }] }],
        // A big job is only over when all its parts were done and looked at.
        Stop: [{ hooks: [async (input) => {
          const more = big() && !halted() && finished === null && !dive.talkedOn ? dive.job.tooEarly(input?.last_assistant_message ?? '') : null
          if (more) log(`not finished yet: ${more.slice(0, 200)}`)
          return more ? { hookSpecificOutput: { hookEventName: 'Stop', additionalContext: more } } : {}
        }] }],
      },
    },
  })
}

/** Until when the plan of the user is used up, or 0. */
let limited = 0
const limitText = () => {
  const at = new Date(limited)
  const day = at.toDateString() === new Date().toDateString() ? '' : `${at.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })} `
  return `Je limiet van Claude is op tot ${day}${at.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}. Openen, scrollen en tabbladen werken nog.${story.now?.rounds ? ' Je opdracht is halverwege gestopt.' : ''}`
}

/** Shows a reply everywhere: on the phone, in the bar, and on the screen when it is long. */
export function showReply(reply, inBar = reply) {
  if (!dive.busy && dive.missed && dive.missed !== reply) {
    reply = inBar = `${reply} ${dive.missed}`
    dive.lastReply = dive.missed
  }
  if (!dive.busy) dive.missed = null
  tell({ reply })
  if (dive.busy) return
  bar.show(inBar, 5000)
  void showAnswer(reply).catch(() => {})
}
export async function readReplies() {
  let answeredBy = usage.model
  for await (const message of session) {
    if (message.type === 'stream_event') {
      ahead.hear(message.event)
      continue
    }
    if (message.type === 'system' && message.subtype === 'init' && process.env.CLAUDE_DIVE_DEBUG === '1') {
      say(`  [servers ${message.mcp_servers.map((s) => `${s.name}:${s.status}`)} · tools ${message.tools}]`)
    }
    if (message.type === 'assistant') {
      answeredBy = message.message.model
      // All that Claude read for this answer: old pictures count every time.
      const { input_tokens = 0, cache_read_input_tokens = 0, cache_creation_input_tokens = 0 } = message.message.usage ?? {}
      memory = input_tokens + cache_read_input_tokens + cache_creation_input_tokens
      if (story.now) Object.assign(story.now, { tokens: memory, cached: cache_read_input_tokens })
      const words = message.message.content.filter(({ type }) => type === 'text').map(({ text }) => text).join(' ').trim()
      if (dive.midAnswer && words && words !== '…' && !halted()) {
        dive.midAnswer = false
        say(`  ${words}`)
        bar.show(words, 8000)
        tell({ reply: words })
        void showAnswer(words, { lift: false }).catch(() => {})
      }
    }
    if (message.type === 'assistant' && process.env.CLAUDE_DIVE_DEBUG === '1') {
      for (const block of message.message.content) {
        if (block.type === 'tool_use') say(`  [${block.name.split('__').pop()} ${JSON.stringify(block.input).slice(0, 300)}]`)
      }
    }
    if (message.type === 'rate_limit_event') {
      const { status, resetsAt } = message.rate_limit_info ?? {}
      usage.limits(message.rate_limit_info ?? {})
      // In seconds since 1970, as the plan itself reports it.
      limited = status === 'rejected' ? (resetsAt ?? 0) * 1000 || Date.now() + 600_000 : 0
      continue
    }
    // An answer to half a sentence is for nobody.
    const counts = message.type !== 'result' || forgetting || (await certain())
    if (message.type === 'result') await ahead.forget()
    if (message.type === 'result') usage.add(message.total_cost_usd, { model: answeredBy, used: forgetting || message.result?.trim() !== '…' })
    if (message.type === 'result' && forgetting) {
      // That was the program itself, cleaning up between two commands.
      forgetting = false
      memory = 0
      const lines = story.lines()
      if (lines.length) news.unshift(`Your memory was cleared to stay fast. The last commands were, oldest first: ${lines.map((line, i) => `${i + 1}. ${line}`).join(' ')} Only use this when he refers to it`)
      log('memory cleared')
      turn = false
      refresh()
      wake?.()
      continue
    }
    if (message.type === 'result') {
      // He said stop while his words were still on their way. Claude Code then starts one more turn
      // by itself. Its steps are refused, and the next command waits until that turn is over too.
      if (dive.interrupted && passed.size) await pause(20)
      passed.clear()
      dive.midAnswer = false
      if (dive.ghosts) {
        dive.ghosts = 0
        dive.ghosted = true
        void session.interrupt().catch(() => {})
        continue
      }
      await endTurn(counts)
      if (!counts) {
        // Begun early for nothing. For him there was no command, and no answer.
        given--
        dive.brokenOff = dive.interrupted = dive.talkedOn = dive.stoppedJob = false
        finished = null
        story.now = null
        refresh()
        wake?.()
        continue
      }
      // He said it was wrong and is on to something else, so nothing about that job any more.
      if (dive.brokenOff && dive.interrupted) {
        dive.brokenOff = dive.interrupted = dive.talkedOn = false
        finished = null
        // Its `broken` says that the next words belong to it.
        if (big()) dive.job.runs = false
        story.end('', { model: answeredBy, ok: false, corrected: true })
        log('the broken off job has ended')
        refresh()
        wake?.()
        continue
      }
      const failed = message.subtype !== 'success' || message.is_error
      const reply = finished !== null ? finished : dive.interrupted && (failed || dive.ghosted) ? t('Paused. Say go to carry on.', 'Gepauzeerd. Zeg ga door.') : failed && limited > Date.now() ? limitText() : message.subtype === 'success' ? message.result.trim() : `Failed: ${message.subtype}`
      dive.ghosted = false
      dive.interrupted = false
      finished = null
      const mine = big()
      if (mine && !dive.talkedOn) {
        mine.runs = false
        mine.asked ||= reply.endsWith('?')
        // It waits for "ga door" when it was stopped or held, or when he has to answer.
        mine.ended = !failed && !mine.asked && !mine.held && dive.stops === turnStops
        if (story.now) story.now.big = mine.card()
        dive.bigEnded = idleSince
      }
      const skipped = reply === '…'
      if (!skipped) dive.lastReply = reply
      say(`  [${answeredBy}] ${skipped ? t('(not a command, skipped)', '(geen opdracht, overgeslagen)') : reply || t('Done.', 'Klaar.')}`)
      if (!dive.talkedOn) story.end(skipped ? '' : reply || 'Klaar.', { model: answeredBy, ok: message.subtype === 'success' })
      if (dive.talkedOn) refresh()
      else {
        refresh()
        // Another command is waiting, so its "Klaar" would take the place of this question.
        if (dive.busy && (reply.endsWith('?') || failed)) dive.missed = reply
        showReply(skipped ? 'Dat was geen opdracht.' : reply || 'Klaar.', skipped ? `${dive.heard} (${t('no command', 'geen opdracht')})` : undefined)
      }
      dive.talkedOn = false
      // Only now, so the next command cannot get in between a job and its answer.
      wake?.()
    }
  }
}
