/**
 * Does Claude know by itself which commands are big? Gives it 20 big and 20 small ones on a made-up
 * screen, with the real instructions, and looks only at its first call: is there a plan in it?
 * After that call the conversation is closed. It uses the plan of the user, and never the mouse.
 *
 *   node tests/grootte.mjs [--model claude-sonnet-5-6] [--effort low] [--times 3]
 *   node tests/grootte.mjs --droog      does everything apart from asking Claude
 */
import { homedir } from 'node:os'
import { parseArgs } from 'node:util'
import { createSdkMcpServer, query, tool } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import * as brief from '../src/brief.mjs'
import { looksBig } from '../src/job.mjs'
import { findClaude } from '../src/windows.mjs'
import { environment, Hands, Screens } from './opdrachten/handen.mjs'

const { values: options } = parseArgs({ options: { model: { type: 'string', default: 'claude-sonnet-5-6' }, effort: { type: 'string', default: 'low' }, times: { type: 'string', default: '3' }, droog: { type: 'boolean', default: false } } })

const BIG = [
  'Maak een plaatje in Paint van een huis met een boom', 'Maak een rode kubus met een blauwe bol ernaast in Blender', 'Vul dit formulier in met de gegevens uit die mail',
  'Zet deze tien contacten in de sheet', 'Zoek uit waarom die workflow faalt en vertel het me', 'Ruim mijn downloadmap op', 'Zet mijn hele agenda van volgende week in een tabel',
  'Zoek vijf recruitmentbureaus in Utrecht en noteer hun mailadres', 'Maak deze sheet netjes op met kleuren en randen', 'Zoek het goedkoopste hotel in Lissabon voor drie nachten',
  'Bekijk de laatste tien uitvoeringen en zeg welke fout gingen', 'Knip de achtergrond uit deze foto', 'Zet de punten uit ons gesprek in ClickUp', 'Geef de donut in Blender glazuur',
  'Check of de cijfers in de mail kloppen met de sheet', 'Bereid mijn afspraak met Sanne voor', 'Zet al mijn bonnetjes in de juiste map', 'Maak een kerstkaart voor mijn moeder',
  'Pas de kleuren van alle slides aan naar onze huisstijl', 'Beantwoord de mails van vandaag en laat ze als concept staan',
]
const SMALL = [
  'Open de laatste mail', 'Zet een kopje boven deze tekst', 'Zeg tegen Michael dat het akkoord is', 'Wat staat er in die foutmelding', 'Open n8n in mijn browser', 'Zoek een specifieke workflow',
  'Klik op bewerken en dan op opslaan', 'Zet een afspraak morgen om tien uur met Sanne', 'Ga naar de map downloads', 'Zoek op Google naar het weer in Utrecht', 'Maak een notitie dat ik melk moet kopen',
  'Kies de tweede optie', 'Stuur hem door naar Sanne', 'Vergroot het lettertype', 'Zoek de map facturen', 'Verwijder de laatste zin', 'Kopieer het adres', 'Open mijn agenda op vrijdag',
  'Teken een cirkel om de prijs', 'Wie heeft er gebeld',
]

/** The first call that Claude makes: { plan, ms, steps }, or its words when it makes none. */
async function firstCall(said, screens, claude) {
  const hands = new Hands(screens, { screen: 'bureaublad' })
  const screen = await hands.look()
  const text = [...hands.hints(said, screen), ...(looksBig(said) ? [brief.BIG_RULES] : [])].map((line) => `[${line}]\n`).join('')
  const content = [
    { type: 'text', text: `${text}${said}\n\n[${hands.describe(screen, said)}]` },
    { type: 'image', source: { type: 'base64', media_type: screen.image.mimeType, data: screen.image.data } },
  ]
  const shape = { steps: z.array(brief.STEP).max(brief.MOST_STEPS), done: brief.DONE, ...brief.JOB }
  if (options.droog) return { plan: null, ms: 0, steps: content[0].text.length }
  let [session, began, found] = [null, 0, null]
  const server = createSdkMcpServer({ name: 'mac', tools: [tool('do', brief.DO, shape, async ({ steps, plan }) => {
    found ??= { plan: plan ?? null, ms: Date.now() - began, steps: steps.length }
    session.close()
    return { content: [{ type: 'text', text: 'Stopped.' }] }
  }, { alwaysLoad: true })] })
  async function* messages() {
    await new Promise(setImmediate)
    await session.initializationResult()
    began = Date.now()
    yield { type: 'user', message: { role: 'user', content }, parent_tool_use_id: null }
  }
  session = query({ prompt: messages(), options: {
    model: options.model, effort: options.effort, systemPrompt: brief.PROMPT, cwd: homedir(), pathToClaudeCodeExecutable: claude, mcpServers: { mac: server }, strictMcpConfig: true, settingSources: [], tools: [],
    env: { ...environment(), ENABLE_CLAUDEAI_MCP_SERVERS: 'false' }, persistSession: false,
    canUseTool: async (name, input) => (name === 'mcp__mac__do' ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: 'Only `do` is available.' }),
  } })
  try {
    for await (const message of session) if (message.type === 'result') return found ?? { plan: null, ms: Date.now() - began, words: message.result }
  } catch (error) {
    if (!found) return { problem: error.message }
  }
  return found ?? { problem: 'geen antwoord' }
}

const screens = new Screens()
const claude = options.droog ? null : findClaude()
const jobs = Array.from({ length: Number(options.times) }, () => [...BIG.map((said) => [said, true]), ...SMALL.map((said) => [said, false])]).flat()
const results = []
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) results.push({ said: job[0], big: job[1], ...(await firstCall(job[0], screens, claude)) })
}))
screens.close()
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]
for (const big of [true, false]) {
  const tried = results.filter((one) => one.big === big && !one.problem)
  const planned = tried.filter(({ plan }) => plan)
  console.log(`${big ? 'GROOT' : 'KLEIN'}: ${planned.length} van ${tried.length} met een plan, eerste stap na ${middle(tried.map(({ ms }) => ms))} ms, delen per plan ${planned.length ? middle(planned.map(({ plan }) => plan.length)) : '-'}`)
  const odd = tried.filter(({ plan }) => Boolean(plan) !== big)
  for (const said of new Set(odd.map((one) => one.said))) console.log(`   ${big ? 'geen plan' : 'wel een plan'}, ${odd.filter((one) => one.said === said).length} keer: ${said}`)
}
const problems = results.filter(({ problem }) => problem)
if (problems.length) console.log(`NIET GEMETEN: ${problems.length}, ${problems[0].problem}`)
