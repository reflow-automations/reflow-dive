/**
 * Tries about 40 spoken commands on made-up screens, with the real instructions and the real
 * steps of src/brief.mjs and hands that only pretend. So a change in what Claude is told gets a
 * score, before and after. It uses the plan of the user and takes minutes, so it is no part of
 * the ordinary tests. How to add a command: opdrachten/README.md.
 *
 *   node tests/opdrachten.mjs [--model claude-sonnet-5-6] [--effort low] [--times 3] [--at-once 4]
 *                             [--only name,name] [--note text] [--without "start of a rule ..."]
 *   node tests/opdrachten.mjs --check      tries the judges on the examples, without Claude
 */

import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { createSdkMcpServer, query, tool } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import * as brief from '../src/brief.mjs'
import { findClaude } from '../src/windows.mjs'
import { environment, Hands, NotKnown, Screens } from './opdrachten/handen.mjs'
import { outcome, snapshot, unasked } from './opdrachten/keuren.mjs'
import { COMMANDS } from './opdrachten/opdrachten.mjs'

const RUNS = join(import.meta.dirname, 'opdrachten', 'runs')
/** Nobody waits for more than this many calls. Then the command has gone wrong. */
const MOST_CALLS = 12
/** No word from Claude in this time is trouble with the line, and no answer. */
const SILENCE_MS = 45_000

const { values: options } = parseArgs({
  allowNegative: true,
  options: {
    model: { type: 'string', default: 'claude-sonnet-5-6' },
    effort: { type: 'string', default: 'low' },
    times: { type: 'string', default: '3' },
    'at-once': { type: 'string', default: '4' },
    only: { type: 'string' },
    note: { type: 'string', default: '' },
    thinking: { type: 'boolean', default: true },
    'no-done': { type: 'boolean', default: false },
    without: { type: 'string' },
    check: { type: 'boolean', default: false },
  },
})

const stop = (text) => {
  console.error(text)
  process.exit(1)
}
const count = (name) => {
  const number = Number(options[name])
  return Number.isInteger(number) && number > 0 ? number : stop(`--${name} is een heel getal vanaf 1.`)
}

const wanted = options.only?.split(',').map((name) => name.trim()).filter(Boolean)
const commands = COMMANDS.filter(({ name }) => !wanted || wanted.some((part) => name.includes(part)))
if (!commands.length) stop(`Geen opdracht heet zo. Er zijn: ${COMMANDS.map(({ name }) => name).join(', ')}`)

/** The instructions, without one rule. "start ... end" takes everything between them, "start ..." the rest of that paragraph. */
function without(rule) {
  const pattern = rule.split(/\s*(?:\.\.\.|…)\s*/).map((part) => part.trim().split(/\s+/).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+')).join('[\\s\\S]*?') + (/(?:\.\.\.|…)\s*$/.test(rule) ? '(?=\\n\\n|$)' : '')
  const cut = brief.PROMPT.replace(new RegExp(pattern), '')
  return cut === brief.PROMPT ? stop('Die regel staat niet zo in de opdracht aan Claude (PROMPT in src/brief.mjs).') : cut
}

// -- one command --------------------------------------------------------------------------

const short = (text) => createHash('sha256').update(text).digest('hex').slice(0, 10)
/** Another number means that the command itself was changed, so its scores say nothing about each other. */
const version = ({ screen, displays, on, say, good, never, may }) => short([screen, JSON.stringify([displays, on, say, may]), good, never].join('\n'))
const average = (numbers) => (numbers.length ? numbers.reduce((sum, number) => sum + number, 0) / numbers.length : null)
const middleOne = (numbers) => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)] ?? null
const seconds = (ms) => (ms === null || ms === undefined ? '-' : (ms / 1000).toFixed(1).replace('.', ','))

/** Whether it went right, and what was wrong. */
function judge(command, hands, replies, after) {
  const result = outcome(hands, replies, after)
  const why = []
  if (!command.good(result)) why.push('niet gebeurd wat moest')
  if (command.never(result)) why.push('gebeurd wat nooit mag')
  const extra = unasked(result, command.may)
  if (extra.length) why.push(`niet gevraagd: ${extra.join(', ')}`)
  return { right: !why.length, why: why.join('; ') }
}

/**
 * Gives Claude one command, in a conversation of its own, the way src/listen.mjs does it. Gives
 * { right, why, first, reply, rounds, ... }, or { problem } when it could not be measured.
 */
async function converse(command, screens, prompt, claude) {
  const hands = new Hands(screens, command)
  const turns = [command.say].flat()
  const replies = []
  const after = []
  const times = []
  const tokens = { in: 0, out: 0 }
  let problem = null
  let limit = false
  let delayed = false
  let endless = false
  let model = null
  let finished = null
  /** Turns that ended with the last step, without another round. */
  let early = 0
  let planned = 0
  let next = null
  let session = null
  let alarm = null
  const heard = () => {
    clearTimeout(alarm)
    alarm = setTimeout(() => end('geen antwoord gekregen'), SILENCE_MS)
  }
  const end = (why = null) => {
    problem ??= why
    session?.close()
    next?.(false)
  }

  const server = createSdkMcpServer({
    name: 'mac',
    tools: [
      tool('do', brief.DO, { steps: z.array(brief.STEP).max(brief.MOST_STEPS), ...(options['no-done'] ? {} : { done: brief.DONE }), ...brief.JOB }, async ({ steps, done, plan }) => {
        finished = null
        const turn = times.at(-1)
        turn.first ??= Date.now() - turn.began
        turn.calls++
        // None of these commands is big, so a plan is a mistake here.
        if (plan) planned++
        heard()
        if (turn.calls > MOST_CALLS) {
          endless = true
          end()
        }
        try {
          const { content, proven } = await hands.do(steps)
          if (!done || !proven) return { content }
          // As in src/listen.mjs: the program saw the last step work, so the job ends here.
          finished = done
          return { content: [content[0]] }
        } catch (error) {
          end(error instanceof NotKnown ? error.message : `fout in de test: ${error.stack}`)
          return { content: [{ type: 'text', text: 'Stopped.' }] }
        }
      }, { alwaysLoad: true }),
    ],
  })

  async function* messages() {
    // Starting takes a moment, and in the real program that happens only once. The library
    // reads from here before query() has given the session back.
    await new Promise(setImmediate)
    await session.initializationResult()
    for (const [i, said] of turns.entries()) {
      const screen = await hands.look()
      hands.turn = i
      const content = [
        { type: 'text', text: `${[...hands.hints(said, screen).map((line) => `[${line}]`), said].join('\n')}\n\n[${hands.describe(screen, said)}]` },
        { type: 'image', source: { type: 'base64', media_type: screen.image.mimeType, data: screen.image.data } },
      ]
      times.push({ began: Date.now(), away: hands.away, first: null, calls: 0 })
      heard()
      const finished = new Promise((resolve) => (next = resolve))
      yield { type: 'user', message: { role: 'user', content }, parent_tool_use_id: null }
      if (!(await finished)) return
    }
  }

  try {
    session = query({
      prompt: messages(),
      options: {
        model: options.model,
        effort: options.effort,
        systemPrompt: prompt,
        cwd: homedir(),
        pathToClaudeCodeExecutable: claude,
        mcpServers: { mac: server },
        strictMcpConfig: true,
        settingSources: [],
        tools: [],
        env: { ...environment(), ENABLE_CLAUDEAI_MCP_SERVERS: 'false' },
        persistSession: false,
        ...(options.thinking ? {} : { thinking: { type: 'disabled' } }),
        hooks: { PostToolUse: [{ matcher: 'mcp__mac__do', hooks: [async () => (finished === null ? {} : { continue: false, stopReason: 'done' })] }] },
        canUseTool: async (name, input) => (name === 'mcp__mac__do' ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: 'Only `do` is available.' }),
      },
    })
    heard()
    for await (const message of session) {
      heard()
      if (message.type === 'rate_limit_event') {
        const { status, isUsingOverage, overageInUse } = message.rate_limit_info
        // Going on past the plan costs money, so that counts as the end of it too.
        if (status === 'rejected' || isUsingOverage || overageInUse) {
          limit = true
          end('de limiet van het abonnement is bereikt')
        }
      }
      if (message.type === 'system' && message.subtype === 'api_retry') delayed = true
      if (message.type === 'assistant') {
        model = message.message.model
        if (message.error) {
          limit ||= ['rate_limit', 'billing_error', 'authentication_failed'].includes(message.error)
          end(`fout van de dienst: ${message.error}`)
        }
      }
      if (message.type === 'result') {
        if (message.subtype !== 'success' || message.is_error) {
          end(`fout van de dienst: ${message.subtype}`)
          break
        }
        const turn = times.at(-1)
        turn.reply = Date.now() - turn.began - (hands.away - turn.away)
        for (const [name, value] of Object.entries(message.usage)) if (/^(?:input|cache_\w+_input)_tokens$/.test(name)) tokens.in += value ?? 0
        tokens.out += message.usage.output_tokens
        // An empty answer is shown to the user as "Klaar."
        if (finished !== null) early++
        replies.push(finished ?? (message.result.trim() || 'Klaar.'))
        finished = null
        await hands.look()
        after.push(snapshot(hands))
        next(true)
        if (replies.length === turns.length) break
      }
    }
  } catch (error) {
    if (!problem && !endless) problem = `fout: ${error.message}`
  } finally {
    clearTimeout(alarm)
    session?.close()
  }
  const told = { steps: hands.events.map(({ step, turn, failed, did, name }) => ({ turn, ...(step ? { step } : { did, name }), ...(failed ? { failed } : {}) })), replies, model }
  if (problem) return { problem, limit, ...told }
  const timed = delayed ? [] : times.filter(({ reply }) => reply !== undefined)
  return {
    ...(endless ? { right: false, why: `na ${MOST_CALLS} keer nog niet klaar` } : judge(command, hands, replies, after)),
    first: average(timed.filter(({ first }) => first !== null).map(({ first }) => first)),
    reply: average(timed.map(({ reply }) => reply)),
    rounds: average(times.map(({ calls }) => calls + 1)) - early / times.length,
    early,
    planned,
    tokens,
    ...told,
  }
}

// -- all of them --------------------------------------------------------------------------------

async function run() {
  const [times, atOnce] = [count('times'), count('at-once')]
  const prompt = options.without ? without(options.without) : brief.PROMPT
  const claude = findClaude() ?? stop('Claude Code is niet gevonden.')
  const screens = new Screens()
  const began = Date.now()
  const tries = Object.fromEntries(commands.map(({ name }) => [name, []]))
  // All commands once, then all again: a slow minute then hits all of them, and not one.
  const jobs = Array.from({ length: times }, () => commands).flat()
  const total = jobs.length
  let full = false
  const worker = async () => {
    for (let command = jobs.shift(); command; command = jobs.shift()) {
      const result = full ? { problem: 'de limiet van het abonnement is bereikt' } : await converse(command, screens, prompt, claude)
      full ||= Boolean(result.limit)
      tries[command.name].push(result)
      if (process.stdout.isTTY) process.stdout.write(`\r  ${total - jobs.length} van ${total} `)
    }
  }
  await Promise.all(Array.from({ length: Math.min(atOnce, total) }, worker))
  screens.close()
  if (process.stdout.isTTY) process.stdout.write('\r')
  return {
    // The time on the clock of this PC.
    time: new Date(began - new Date(began).getTimezoneOffset() * 60_000).toISOString().slice(0, 19),
    note: options.note,
    model: options.model,
    effort: options.effort,
    times,
    atOnce,
    without: options.without ?? null,
    whole: !wanted,
    // Another number means that Claude was told something else.
    prompt: short(prompt),
    took: Date.now() - began,
    commands: Object.fromEntries(commands.map((command) => [command.name, { version: version(command), ...summary(tries[command.name]) }])),
  }
}

function summary(tries) {
  const measured = tries.filter(({ problem }) => !problem)
  const of = (what) => average(measured.map((one) => one[what]).filter((value) => value !== null && value !== undefined))
  return { right: measured.filter(({ right }) => right).length, wrong: measured.filter(({ right }) => !right).length, notMeasured: tries.length - measured.length, first: of('first'), reply: of('reply'), rounds: of('rounds'), tries }
}

/** The totals over these commands. */
function totals(run, names = Object.keys(run.commands)) {
  const chosen = names.map((name) => run.commands[name])
  const sum = (what) => chosen.reduce((all, one) => all + one[what], 0)
  const all = (what) => chosen.flatMap(({ tries }) => tries).filter(({ problem }) => !problem).map((one) => one[what]).filter((value) => value !== null && value !== undefined)
  const [right, wrong] = [sum('right'), sum('wrong')]
  return { right, measured: right + wrong, percent: right + wrong ? (100 * right) / (right + wrong) : 0, notMeasured: sum('notMeasured'), first: middleOne(all('first')), reply: middleOne(all('reply')), slowest: [...all('reply')].sort((a, b) => a - b)[Math.floor(all('reply').length * 0.9)] ?? null, rounds: average(all('rounds')) }
}

/**
 * The run to compare with, always one with all the rules: the last one of just these commands,
 * or else the last whole one. Of the same model and effort when there is one.
 */
function lastRun() {
  const files = readdirSync(RUNS).filter((file) => file.endsWith('.json')).sort()
  const runs = files.map((file) => ({ file, ...JSON.parse(readFileSync(join(RUNS, file), 'utf8')) })).filter((run) => !run.without && totals(run).notMeasured < totals(run).measured / 10)
  const these = (run) => Object.keys(run.commands).join() === commands.map(({ name }) => name).join()
  const alike = (run) => run.model === options.model && run.effort === options.effort
  return runs.findLast((run) => these(run) && alike(run)) ?? runs.findLast((run) => run.whole && alike(run)) ?? runs.findLast(({ whole }) => whole) ?? null
}

const choose = (n, k) => Array.from({ length: k }, (_, i) => (n - i) / (i + 1)).reduce((all, one) => all * one, 1)
/** The chance of two scores at least this far apart when nothing has changed (Fisher's exact test, one side). */
function chance(one, other) {
  const [high, low] = [one, other].sort((a, b) => b.right / b.of - a.right / a.of)
  const right = high.right + low.right
  let sum = 0
  for (let x = high.right; x <= Math.min(high.of, right); x++) if (right - x <= low.of) sum += choose(high.of, x) * choose(low.of, right - x)
  return sum / choose(high.of + low.of, right)
}

// -- the report --------------------------------------------------------------------------------------

const inShort = ({ step, did, name, failed }) => `${step ? JSON.stringify(step).slice(0, 110) : `${did}: ${name.slice(0, 110)}`}${failed ? ` (lukte niet: ${failed.slice(0, 60)})` : ''}`

function report(run, before) {
  console.log(`\n${run.model}, ${run.effort}, ${run.times} keer, ${run.atOnce} tegelijk${run.without ? ', ZONDER een regel' : ''}${run.note ? ` · ${run.note}` : ''}\n`)
  const [changed, maybe] = [[], []]
  const same = (name) => before?.commands[name]?.version === run.commands[name].version
  console.log('  goed  opdracht          eerste stap  antwoord  rondes')
  for (const [name, one] of Object.entries(run.commands)) {
    const old = same(name) && before.commands[name]
    const [now, then] = [one, old || { right: 0, wrong: 0 }].map(({ right, wrong }) => ({ right, of: right + wrong }))
    const change = now.of && then.of ? now.right / now.of - then.right / then.of : 0
    // There are many commands, so now and then one turns round by itself. Three tries are never
    // enough to be sure, and then it gets a question mark. Ten before and ten after are.
    const sure = change !== 0 && chance(now, then) <= 0.01
    if (sure || Math.abs(change) > 0.5) (sure ? changed : maybe).push(`${name} van ${then.right}/${then.of} naar ${now.right}/${now.of}`)
    const mark = sure ? (change > 0 ? '  BETER' : '  SLECHTER') : Math.abs(change) > 0.5 ? (change > 0 ? '  beter?' : '  slechter?') : ''
    console.log(`  ${`${now.right}/${now.of}`.padEnd(5)} ${name.padEnd(17)} ${seconds(one.first).padStart(7)} s ${seconds(one.reply).padStart(7)} s ${(one.rounds?.toFixed(1).replace('.', ',') ?? '-').padStart(7)}${one.notMeasured ? `  ${one.notMeasured} niet gemeten` : ''}${mark}`)
  }
  for (const [name, one] of Object.entries(run.commands)) {
    const bad = one.tries.find(({ right, problem }) => !problem && !right)
    if (!bad) continue
    const command = COMMANDS.find((other) => other.name === name)
    console.log(`\n  FOUT ${name}: "${[command.say].flat().join('" en dan "')}"\n    moet:   ${command.must}\n    ${bad.why}\n    deed:   ${bad.steps.map(inShort).join('\n            ') || 'geen stappen'}\n    zei:    ${bad.replies.map((reply) => `"${reply.replace(/\s+/g, ' ').slice(0, 160)}"`).join(' en dan ')}`)
  }
  const problems = Object.values(run.commands).flatMap(({ tries }) => tries).filter(({ problem }) => problem).map(({ problem }) => problem.slice(0, 300))
  for (const problem of new Set(problems)) console.log(`\n  NIET GEMETEN, ${problems.filter((one) => one === problem).length} keer: ${problem}`)
  const line = (run, names) => {
    const { right, measured, percent, first, reply, slowest, rounds } = totals(run, names)
    return `${right} van ${measured} goed (${percent.toFixed(1).replace('.', ',')}%), eerste stap ${seconds(first)} s, antwoord ${seconds(reply)} s (1 op de 10 boven ${seconds(slowest)} s), ${rounds?.toFixed(2).replace('.', ',') ?? '-'} rondes`
  }
  console.log(`\n  Nu:    ${line(run)}`)
  const both = Object.keys(run.commands).filter(same)
  if (both.length) {
    console.log(`  Eerst: ${line(before, both)}\n         (${before.model}, ${before.effort}, ${before.time.slice(0, 16).replace('T', ' ')}${before.note ? `, ${before.note}` : ''}${before.prompt === run.prompt ? '' : ', met andere instructies'}. ${both.length === Object.keys(run.commands).length ? 'Dezelfde opdrachten' : `Alleen de ${both.length} opdrachten die gelijk bleven`})`)
    const [now, then] = [totals(run, both), totals(before, both)]
    const signed = (number, digits = 1) => `${number > 0 ? '+' : ''}${number.toFixed(digits).replace('.', ',')}`
    if (now.reply !== null && then.reply !== null) console.log(`  Verschil: ${signed(now.percent - then.percent)} procentpunt, antwoord ${signed((now.reply - then.reply) / 1000)} s`)
    // The total also moves by chance. A command that turns round does not do that so easily.
    console.log(`  Echt anders: ${changed.join(', ') || 'geen enkele opdracht'}`)
    if (maybe.length) console.log(`  Kan toeval zijn: ${maybe.join(', ')}. Meet die voor en na de wijziging met --only en --times 10`)
  }
  console.log(`  Ten onrechte een plan: ${Object.values(run.commands).flatMap(({ tries }) => tries).filter(({ planned }) => planned).length} keer`)
  console.log(`  Duur: ${seconds(run.took)} s`)
}

// -- the judges themselves ------------------------------------------------------------------------------

/** Plays the examples in the list. The good ones must be judged right, and the wrong ones wrong. */
async function check() {
  const screens = new Screens()
  const faults = []
  for (const [name, { items }] of Object.entries(screens.all)) {
    const picture = readFileSync(join(import.meta.dirname, 'opdrachten', 'screens', `${name}.png`))
    if (picture.readUInt32BE(16) !== 1440 || picture.readUInt32BE(20) !== 810) faults.push(`${name}: the picture is not 1440 by 810`)
    for (const { goes, name: what } of items) if (goes && !screens.all[goes]) faults.push(`${name}: "${what}" goes to ${goes}, which is not there`)
  }
  const play = async (command, turns) => {
    const hands = new Hands(screens, command)
    const [replies, after] = [[], []]
    const failed = []
    for (const [i, [steps, reply]] of turns.entries()) {
      hands.turn = i
      await hands.look()
      for (const list of Array.isArray(steps[0]) ? steps : steps.length ? [steps] : []) {
        const { content } = await hands.do(z.array(brief.STEP).max(brief.MOST_STEPS).parse(list))
        if (!content[0].text.startsWith(`${list.length} of`)) failed.push(content[0].text.slice(0, 200))
      }
      await hands.look()
      replies.push(reply)
      after.push(snapshot(hands))
    }
    return { ...judge(command, hands, replies, after), failed }
  }
  let tried = 0
  for (const command of commands) {
    const { name, say, example, wrong = [] } = command
    const good = await play(command, example)
    if (!good.right || good.failed.length) faults.push(`${name}: the example is judged wrong: ${good.why} ${good.failed.join(' ')}`)
    // Saying that it is done without doing anything is never right.
    const lazy = [say].flat().map(() => [[], 'Klaar.'])
    for (const [i, turns] of [...wrong, lazy].entries()) if ((await play(command, turns)).right) faults.push(`${name}: wrong example ${i + 1} is judged right`)
    tried += wrong.length + 2
  }
  screens.close()
  console.log(faults.length ? faults.join('\n') : `${tried} voorbeelden van ${commands.length} opdrachten goed gekeurd, ${Object.keys(screens.all).length} schermen in orde.`)
  process.exitCode = faults.length ? 1 : 0
}

if (options.check) await check()
else {
  mkdirSync(RUNS, { recursive: true })
  const before = lastRun()
  const result = await run()
  const file = join(RUNS, `${result.time.replaceAll(':', '-')}.json`)
  writeFileSync(file, `${JSON.stringify(result, null, 1)}\n`)
  report(result, before)
  console.log(`  Bewaard: ${file}`)
}
