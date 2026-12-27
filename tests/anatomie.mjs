/**
 * Where the seconds of Claude go: node tests/anatomie.mjs [variant,variant]
 * The real instructions and steps on made-up screens, in one warm conversation for each variant.
 * It uses the plan of the user, so it is no part of the ordinary tests. Nothing real is touched.
 */
import { homedir } from 'node:os'
import { createSdkMcpServer, query, tool } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import * as brief from '../src/brief.mjs'
import { findClaude } from '../src/windows.mjs'
import { environment, Hands, Screens } from './opdrachten/handen.mjs'
import { COMMANDS } from './opdrachten/opdrachten.mjs'

const off = { thinking: { type: 'disabled' } }
const VARIANTS = {
  nu: { model: 'claude-sonnet-5-6' },
  'sonnet-zonder-denken': { model: 'claude-sonnet-5-6', ...off },
  'sonnet-zonder-foto': { model: 'claude-sonnet-5-6', noPicture: true },
  haiku: { model: 'claude-haiku-5-5' },
  'haiku-zonder-denken': { model: 'claude-haiku-5-5', ...off },
  'haiku-zonder-alles': { model: 'claude-haiku-5-5', ...off, noPicture: true },
}
const NAMES = ['open-berry', 'tab-facturen', 'nieuwe-tap', ...COMMANDS.map(({ name }) => name).filter((name) => /mail-garage|bericht|geluid|zoek|scroll/.test(name))].slice(0, 9)
const middle = (list) => [...list].filter(Number.isFinite).sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? null

async function measure(name, { noPicture, ...options }) {
  const screens = new Screens()
  const rows = []
  let hands = null
  let row = null
  let session = null
  let next = null
  let json = ''
  const since = () => Date.now() - row.at
  const server = createSdkMcpServer({ name: 'mac', tools: [tool('do', brief.DO, { steps: z.array(brief.STEP).max(brief.MOST_STEPS), done: brief.DONE, ...brief.JOB }, async ({ steps, done }) => {
    row.called ??= since()
    row.steps ??= steps.length
    const { content, proven } = await hands.do(steps).catch((error) => ({ content: [{ type: 'text', text: String(error.message) }], proven: false }))
    row.finished = Boolean(done && proven)
    return { content: row.finished ? [content[0]] : content }
  }, { alwaysLoad: true })] })
  async function* messages() {
    await new Promise(setImmediate)
    await session.initializationResult()
    for (const wanted of NAMES) {
      const command = COMMANDS.find((one) => one.name === wanted)
      hands = new Hands(screens, command)
      hands.turn = 0
      const said = [command.say].flat()[0]
      const screen = await hands.look()
      const text = `${said}\n\n[${hands.describe(screen, said)}]`
      const done = new Promise((resolve) => (next = resolve))
      row = { name: wanted, at: Date.now() }
      rows.push(row)
      yield { type: 'user', message: { role: 'user', content: [{ type: 'text', text }, ...(noPicture ? [] : [{ type: 'image', source: { type: 'base64', media_type: screen.image.mimeType, data: screen.image.data } }])] }, parent_tool_use_id: null }
      await done
    }
  }
  session = query({ prompt: messages(), options: { effort: 'low', ...options, systemPrompt: brief.PROMPT, cwd: homedir(), pathToClaudeCodeExecutable: findClaude(), mcpServers: { mac: server }, strictMcpConfig: true, settingSources: [], tools: [], env: { ...environment(), ENABLE_CLAUDEAI_MCP_SERVERS: 'false' }, persistSession: false, includePartialMessages: true, canUseTool: async (_, input) => ({ behavior: 'allow', updatedInput: input }), hooks: { PostToolUse: [{ matcher: 'mcp__mac__do', hooks: [async () => (row.finished ? { continue: false, stopReason: 'done' } : {})] }] } } })
  const alarm = setTimeout(() => session.close(), 90_000)
  for await (const message of session) {
    if (message.type === 'stream_event') {
      const { event } = message
      if (event.type === 'message_start') row.start ??= since()
      if (event.type === 'content_block_start') {
        row[`block_${event.content_block.type}`] ??= since()
        json = ''
      }
      if (event.type === 'content_block_delta' && event.delta.type === 'input_json_delta') {
        json += event.delta.partial_json
        // The first whole step: from here the hands could move.
        if (row.step === undefined && /"steps":\s*\[\s*\{(?:[^{}]|\{[^{}]*\})*\}/.test(json)) row.step = since()
      }
      if (event.type === 'message_delta') row.out ??= event.usage?.output_tokens
    }
    if (message.type === 'result') {
      row.reply = since()
      row.usage = message.usage
      next?.(true)
      if (rows.length === NAMES.length) break
    }
  }
  clearTimeout(alarm)
  session.close()
  screens.close()
  const warm = rows.slice(1)
  const of = (key) => String(middle(warm.map((one) => one[key])) ?? '-').padStart(6)
  return `${name.padEnd(22)} begin ${of('start')}  denkt ${of('block_thinking')}  stap 1 schrijven ${of('block_tool_use')}  stap 1 af ${of('step')}  alles af ${of('called')}  antwoord ${of('reply')}  woorden uit ${of('out')}  n ${warm.length}`
}
const chosen = process.argv[2]?.split(',') ?? Object.keys(VARIANTS)
const lines = await Promise.all(chosen.map((name) => measure(name, VARIANTS[name]).catch((error) => `${name}: ${error.message}`)))
console.log(`Middelste tijd in milliseconden na het versturen. Opdrachten: ${NAMES.join(', ')}\n${lines.join('\n')}`)
process.exit(0)
