/**
 * Sites by their name: "open n8n in mijn browser", "zoek de workflow Zonnehof rapport", "zoek lofi op
 * YouTube". It gives an address, and never opens anything itself. Plain logic without side
 * effects, so it can be tested.
 *
 * An address is only made from the table below or from namen.txt, with words the user said himself.
 * No address here sends, deletes or changes anything: it opens a page, a search or an empty new
 * item. Never add one that signs out, such as /signout of n8n.
 */

import { resolveApp } from './apps.mjs'
import { bestName } from './sound.mjs'

const plain = (text) => (text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}+&' ]/gu, ' ').replace(/\s+/g, ' ').trim()

// -- the table -----------------------------------------------------------------

/**
 * How sure an address is, looked up on 2026-12-26:
 *   S  the site says so itself: its documentation, its source code or its OpenSearch file
 *   T  tried without signing in, and it gave the results
 *   L  in the list of DuckDuckGo (bang.js of 2026-12-21), which its users keep up to date
 *   U  in common use, not proven. These go to Claude as a tip and are never opened at once
 */
const SURE = new Set(['S', 'T', 'L'])

/**
 * One line for each site. %s is what is searched for, and `+` for spaces in a path is `%p`.
 *   also    other names and how speech writes them     titles  how its tab ends or starts
 *   find    searches: '' is the usual one               pages   parts of the site people name
 *   make    a new, empty item                           keys    opens the search box there
 *   mine    the address is a different one for everybody, so it comes from namen.txt
 *   program it is searched in the program when that is on the computer
 *   host    which address in namen.txt is this site     tip     what Claude cannot see on it
 */
const TABLE = [
  {
    name: 'n8n', mine: true, host: /^n8n\.|\.n8n\.cloud$/, titles: ['n8n', 'n8n[BETA]'],
    also: ['n 8 n', 'n8 n', 'n 8n', 'en acht en', 'n acht n', 'en 8 en', 'n8en', 'n8m', 'n a n', 'n eight n', 'nate n', 'enn acht enn'],
    // WorkflowsView.vue, setFiltersFromQueryString, the same in 2.49.9 and 3.7.6. Every word has to be in the name.
    find: { '': ['/home/workflows?search=%s', 'S'], workflow: ['/home/workflows?search=%s', 'S'] },
    pages: { workflows: '/home/workflows', 'executions|uitvoeringen|runs': '/home/executions', credentials: '/home/credentials', 'data tables|datatabellen': '/home/datatables' },
    make: { 'workflow|flow': '/workflow/new' },
    keys: ['Ctrl', 'k'],
    tip: 'Every word has to be in the name of the workflow, so search with one or two sure words. Inside a workflow the tab Executions shows when it ran, the newest one first. "Zet hem aan" is Publish: the program asks him first. "Zet hem uit" is Unpublish: ask him first yourself. Ctrl+K opens the command bar.',
  },
  { name: 'ClickUp', url: 'https://app.clickup.com/', also: ['click up', 'klik up', 'klikup', 'clik up', 'click op', 'klik op', 'kliek up'], keys: ['Ctrl', 'k'], tip: 'It has no address for a search. In ClickUp: Ctrl+K, then type the words, and click the result by its name.' },
  {
    name: 'Supabase', url: 'https://supabase.com/dashboard', also: ['supa base', 'super base', 'superbase', 'soepabase', 'supabees'],
    // _ instead of a project: it asks which one.
    pages: { 'sql editor|sql': 'https://supabase.com/dashboard/project/_/sql/new', 'table editor|tabellen|tables': 'https://supabase.com/dashboard/project/_/editor', logs: 'https://supabase.com/dashboard/project/_/logs' },
    keys: ['Ctrl', 'k'], tip: 'Ctrl+K opens its command menu, also to go to another project or table. Click the result by its name.',
  },
  { name: 'Vercel', url: 'https://vercel.com/', also: ['versel', 'verzel', 'ver cell', 'vercell', 'versell', 'vercelle'], make: { project: 'https://vercel.com/new' }, keys: ['Ctrl', 'k'], tip: 'Ctrl+K opens its command menu: type the name of a project, and click it.' },
  {
    name: 'GitHub', url: 'https://github.com/', also: ['git hub', 'githup', 'git up', 'github com', 'get hub'],
    find: {
      '': ['https://github.com/search?q=%s&type=repositories', 'T'], 'repository|repositories|repo|repos': ['https://github.com/search?q=%s&type=repositories', 'T'],
      code: ['https://github.com/search?q=%s&type=code', 'T'], 'issue|issues': ['https://github.com/search?q=%s&type=issues', 'T'],
      'pull request|pull requests': ['https://github.com/search?q=%s&type=pullrequests', 'T'], 'gebruiker|gebruikers|user|users': ['https://github.com/search?q=%s&type=users', 'T'],
    },
    pages: { 'meldingen|notificaties|notifications': 'https://github.com/notifications', 'pull requests': 'https://github.com/pulls', issues: 'https://github.com/issues' },
    make: { 'repository|repo': 'https://github.com/new' }, tip: 'In a repository the letter T opens the file finder.',
  },
  {
    name: 'Gmail', url: 'https://mail.google.com/mail/u/0/', also: ['g mail', 'google mail', 'dzjiemeel', 'gmeel', 'djie mail'],
    find: { '': ['https://mail.google.com/mail/u/0/#search/%s', 'L'] },
    pages: { 'inbox|postvak in': 'https://mail.google.com/mail/u/0/#inbox', 'verzonden|verzonden mails|sent': 'https://mail.google.com/mail/u/0/#sent', 'concepten|drafts': 'https://mail.google.com/mail/u/0/#drafts', spam: 'https://mail.google.com/mail/u/0/#spam', prullenbak: 'https://mail.google.com/mail/u/0/#trash' },
    make: { 'mail|mailtje|e-mail|bericht': 'https://mail.google.com/mail/u/0/?view=cm&fs=1&tf=cm' },
  },
  {
    name: 'Google Agenda', url: 'https://calendar.google.com/calendar/u/0/r', also: ['google calendar', 'google kalender', 'agenda', 'google agenda'], titles: ['Google Calendar', 'Google Agenda'],
    find: { '': ['https://calendar.google.com/calendar/u/0/r/search?q=%s', 'L'] },
    pages: { 'vandaag|dag': 'https://calendar.google.com/calendar/u/0/r/day', 'deze week|week': 'https://calendar.google.com/calendar/u/0/r/week', 'deze maand|maand': 'https://calendar.google.com/calendar/u/0/r/month' },
    make: { 'afspraak|item|agenda item|afspraakje': 'https://calendar.google.com/calendar/u/0/r/eventedit' },
  },
  {
    name: 'Google Drive', url: 'https://drive.google.com/drive/my-drive', also: ['drive', 'google draaiv'],
    find: { '': ['https://drive.google.com/drive/search?q=%s', 'L'] },
    pages: { 'recent|recente bestanden': 'https://drive.google.com/drive/recent', 'gedeeld met mij|gedeelde bestanden': 'https://drive.google.com/drive/shared-with-me' },
  },
  { name: 'Google Docs', url: 'https://docs.google.com/document/u/0/', also: ['google documenten', 'docs'], find: { '': ['https://docs.google.com/document/u/0/?q=%s', 'L'] }, make: { 'document|doc|google doc|google document|google docs document': 'https://docs.google.com/document/u/0/create' } },
  { name: 'Google Sheets', url: 'https://docs.google.com/spreadsheets/u/0/', also: ['google spreadsheets', 'google sheet', 'sheets', 'google spreadsheet', 'google sjiets'], titles: ['Google Sheets', 'Google Spreadsheets'], find: { '': ['https://docs.google.com/spreadsheets/u/0/?q=%s', 'L'] }, make: { 'spreadsheet|sheet|google sheet|google spreadsheet': 'https://docs.google.com/spreadsheets/u/0/create' } },
  { name: 'Google Slides', url: 'https://docs.google.com/presentation/u/0/', also: ['google presentaties', 'google slide'], titles: ['Google Slides', 'Google Presentaties'], make: { 'presentatie|google presentatie|google slide': 'https://docs.google.com/presentation/u/0/create' } },
  // With his own administration in namen.txt it opens that one. Signed out, moneybird.com is an advertisement.
  { name: 'Moneybird', url: 'https://moneybird.com/login', host: /(?:^|\.)moneybird\.com$/, also: ['money bird', 'monibird', 'monnie burt', 'moneyburt', 'manibird'], keys: ['/'], tip: 'The key / opens the search, and ? shows every shortcut of the page.' },
  {
    name: 'LinkedIn', url: 'https://www.linkedin.com/feed/', also: ['linked in', 'linkt in', 'link in', 'linktin', 'linkdin'],
    find: {
      '': ['https://www.linkedin.com/search/results/all/?keywords=%s', 'L'], 'mensen|personen|persoon|profiel|profielen|iemand|contact|contacten': ['https://www.linkedin.com/search/results/people/?keywords=%s', 'T'],
      'bedrijf|bedrijven': ['https://www.linkedin.com/search/results/companies/?keywords=%s', 'L'], 'post|posts': ['https://www.linkedin.com/search/results/content/?keywords=%s', 'U'], 'vacature|vacatures': ['https://www.linkedin.com/jobs/search/?keywords=%s', 'T'],
    },
    pages: { 'berichten|messages': 'https://www.linkedin.com/messaging/', 'meldingen|notificaties': 'https://www.linkedin.com/notifications/', 'netwerk|uitnodigingen': 'https://www.linkedin.com/mynetwork/', vacatures: 'https://www.linkedin.com/jobs/' },
  },
  {
    name: 'YouTube', url: 'https://www.youtube.com/', also: ['you tube', 'joetube', 'joe tube', 'joetjoep', 'youtoebe', 'jutube'],
    find: { '': ['https://www.youtube.com/results?search_query=%s', 'S'], "video|video's|videos|filmpje|filmpjes": ['https://www.youtube.com/results?search_query=%s', 'S'] },
    pages: { 'abonnementen|subscriptions': 'https://www.youtube.com/feed/subscriptions', 'geschiedenis|kijkgeschiedenis': 'https://www.youtube.com/feed/history', 'later bekijken|kijk later': 'https://www.youtube.com/playlist?list=WL' },
  },
  { name: 'YouTube Studio', url: 'https://studio.youtube.com/', also: ['you tube studio'] },
  { name: 'YouTube Music', url: 'https://music.youtube.com/', also: ['you tube music'], find: { '': ['https://music.youtube.com/search?q=%s', 'L'] } },
  { name: 'Notion', url: 'https://app.notion.com/', also: ['notie on', 'nootion', 'nosjun'], make: { 'pagina|page|notitie': 'https://www.notion.so/new' }, keys: ['Ctrl', 'k'], tip: 'Ctrl+K, or Ctrl+P while the cursor is in a text, opens the search.' },
  { name: 'Linear', url: 'https://linear.app/', make: { 'issue|taak': 'https://linear.app/new' }, keys: ['/'], tip: 'The key / opens the search, and Ctrl+K the command menu.' },
  { name: 'Slack', url: 'https://app.slack.com/client', also: ['slek'], keys: ['Ctrl', 'k'] },
  {
    name: 'Google', url: 'https://www.google.com/', also: ['googel', 'internet', 'het internet', 'web', 'het web', 'google com'],
    find: { '': ['https://www.google.com/search?q=%s', 'S'], "afbeelding|afbeeldingen|plaatje|plaatjes|foto|foto's|fotos": ['https://www.google.com/search?udm=2&q=%s', 'U'], nieuws: ['https://www.google.com/search?tbm=nws&q=%s', 'U'] },
  },
  { name: 'Google Maps', url: 'https://www.google.com/maps', also: ['maps', 'google meps'], find: { '': ['https://www.google.com/maps/search/?api=1&query=%s', 'S'], route: ['https://www.google.com/maps/dir/?api=1&destination=%s', 'S'] } },
  { name: 'Google Contacten', url: 'https://contacts.google.com/', also: ['google contacts'], find: { '': ['https://contacts.google.com/search/%s', 'L'] } },
  { name: "Google Foto's", url: 'https://photos.google.com/', also: ['google fotos', 'google photos'], find: { '': ['https://photos.google.com/search/%s', 'L'] } },
  { name: 'Google Keep', url: 'https://keep.google.com/', find: { '': ['https://keep.google.com/#search/text=%s', 'L'] } },
  { name: 'Google Meet', url: 'https://meet.google.com/' },
  { name: 'Google Translate', url: 'https://translate.google.com/', also: ['google vertalen', 'google vertaler'] },
  { name: 'Google Analytics', url: 'https://analytics.google.com/' },
  { name: 'Google Search Console', url: 'https://search.google.com/search-console', also: ['search console'] },
  { name: 'Google Tag Manager', url: 'https://tagmanager.google.com/', also: ['tag manager'] },
  { name: 'Google Cloud', url: 'https://console.cloud.google.com/', also: ['google cloud console'] },
  { name: 'Google AI Studio', url: 'https://aistudio.google.com/', also: ['ai studio'] },
  { name: 'Gemini', url: 'https://gemini.google.com/app' },
  { name: 'NotebookLM', url: 'https://notebooklm.google.com/', also: ['notebook lm', 'notebook el em'] },
  { name: 'ChatGPT', url: 'https://chatgpt.com/', also: ['chat gpt', 'chat gbt'] },
  { name: 'Claude', url: 'https://claude.ai/', also: ['claude ai'] },
  { name: 'Perplexity', url: 'https://www.perplexity.ai/', find: { '': ['https://www.perplexity.ai/search?q=%s', 'L'] } },
  { name: 'OpenRouter', url: 'https://openrouter.ai/', also: ['open router'] },
  { name: 'Hugging Face', url: 'https://huggingface.co/', also: ['huggingface'], find: { '': ['https://huggingface.co/models?search=%s', 'T'] } },
  { name: 'ElevenLabs', url: 'https://elevenlabs.io/app', also: ['eleven labs'] },
  { name: 'Retell', url: 'https://dashboard.retellai.com/', also: ['retell ai', 'ritel', 'ri tell'] },
  { name: 'Twilio', url: 'https://console.twilio.com/', also: ['twillio'] },
  { name: 'Healthchecks', url: 'https://healthchecks.io/', also: ['health checks'] },
  { name: 'Hostinger', url: 'https://hpanel.hostinger.com/' },
  { name: 'Cloudflare', url: 'https://dash.cloudflare.com/', also: ['cloud flare'] },
  { name: 'Apify', url: 'https://console.apify.com/', also: ['appify'], find: { '': ['https://apify.com/store/categories?search=%s', 'T'] } },
  { name: 'Fathom', url: 'https://fathom.video/home' },
  { name: 'Canva', url: 'https://www.canva.com/' },
  { name: 'Figma', url: 'https://www.figma.com/' },
  { name: 'Trello', url: 'https://trello.com/', find: { '': ['https://trello.com/search?q=%s', 'L'] } },
  { name: 'Airtable', url: 'https://airtable.com/' },
  { name: 'Zapier', url: 'https://zapier.com/app/home' },
  { name: 'Calendly', url: 'https://calendly.com/' },
  { name: 'DeepL', url: 'https://www.deepl.com/translator', also: ['diepl', 'deep l'] },
  { name: 'WhatsApp', url: 'https://web.whatsapp.com/', also: ['whatsapp web', 'whats app'] },
  { name: 'Teams', url: 'https://teams.microsoft.com/', also: ['microsoft teams'] },
  { name: 'Outlook', url: 'https://outlook.live.com/mail/', also: ['outlook web'] },
  { name: 'Discord', url: 'https://discord.com/app' },
  { name: 'Wikipedia', url: 'https://nl.wikipedia.org/', also: ['wiki pedia', 'wikipedia nl'], find: { '': ['https://nl.wikipedia.org/w/index.php?search=%s', 'S'] } },
  { name: 'Stack Overflow', url: 'https://stackoverflow.com/', also: ['stackoverflow'], find: { '': ['https://stackoverflow.com/search?q=%s', 'S'] } },
  { name: 'npm', url: 'https://www.npmjs.com/', find: { '': ['https://www.npmjs.com/search?q=%s', 'L'] } },
  { name: 'DuckDuckGo', url: 'https://duckduckgo.com/', also: ['duck duck go'], find: { '': ['https://duckduckgo.com/?q=%s', 'T'] } },
  { name: 'Reddit', url: 'https://www.reddit.com/', find: { '': ['https://www.reddit.com/search/?q=%s', 'L'] } },
  { name: 'X', url: 'https://x.com/', also: ['twitter'], find: { '': ['https://x.com/search?q=%s', 'L'] } },
  { name: 'Facebook', url: 'https://www.facebook.com/', also: ['face book'], find: { '': ['https://www.facebook.com/search/top/?q=%s', 'U'] } },
  { name: 'Instagram', url: 'https://www.instagram.com/', also: ['insta'] },
  { name: 'TikTok', url: 'https://www.tiktok.com/', also: ['tik tok'], find: { '': ['https://www.tiktok.com/search?q=%s', 'L'] } },
  { name: 'Pinterest', url: 'https://www.pinterest.com/', find: { '': ['https://www.pinterest.com/search/pins/?q=%s', 'T'] } },
  { name: 'Spotify', program: true, url: 'https://open.spotify.com/', find: { '': ['https://open.spotify.com/search/%s', 'L'] } },
  { name: 'Netflix', url: 'https://www.netflix.com/browse', find: { '': ['https://www.netflix.com/search?q=%s', 'L'] } },
  { name: 'Twitch', url: 'https://www.twitch.tv/', find: { '': ['https://www.twitch.tv/search?term=%s', 'L'] } },
  { name: 'Bol', url: 'https://www.bol.com/', also: ['bol com', 'bol punt com'], find: { '': ['https://www.bol.com/nl/s/?searchtext=%s', 'L'] } },
  { name: 'Marktplaats', url: 'https://www.marktplaats.nl/', also: ['markt plaats'], find: { '': ['https://www.marktplaats.nl/q/%p/', 'T'] } },
  { name: 'Amazon', url: 'https://www.amazon.nl/', find: { '': ['https://www.amazon.nl/s?k=%s', 'T'] } },
  { name: 'Coolblue', url: 'https://www.coolblue.nl/', also: ['cool blue'], find: { '': ['https://www.coolblue.nl/zoeken?query=%s', 'T'] } },
  { name: 'Tweakers', url: 'https://tweakers.net/' },
  { name: 'NU.nl', url: 'https://www.nu.nl/', also: ['nu nl', 'nu punt nl'] },
  { name: 'NOS', url: 'https://nos.nl/' },
  { name: 'Buienradar', url: 'https://www.buienradar.nl/', also: ['buien radar'] },
  { name: 'Funda', url: 'https://www.funda.nl/' },
  { name: 'KVK', url: 'https://www.kvk.nl/', also: ['kamer van koophandel'], find: { '': ['https://www.kvk.nl/zoeken/?q=%s', 'T'] } },
]

const pick = (parts, word) => Object.entries(parts ?? {}).find(([names]) => names.split('|').includes(word))?.[1]
const BY_NAME = new Map(TABLE.flatMap((entry) => [entry.name, ...(entry.also ?? [])].map((name) => [plain(name), entry])))
/** Names that are looked for by sound. Not a short or ordinary word, and "canvas" is not Canva. */
const BY_SOUND = TABLE.map(({ name }) => name).filter((name) => plain(name).length >= 5 && !/^(?:claude|slack|whatsapp|discord|teams|outlook|canva)$/i.test(name))
const short = (hostname) => hostname.replace(/^www\./, '')
const HOSTS = new Map(TABLE.filter(({ url }) => url).map((entry) => [short(new URL(entry.url).hostname), entry]))

/** Which site of the table an address in namen.txt is. docs.google.com is three, told apart by the path. */
function entryAt(address) {
  const { hostname, pathname } = new URL(address)
  if (hostname === 'docs.google.com') return TABLE.find(({ url }) => url?.startsWith(`https://docs.google.com/${pathname.split('/')[1]}/`)) ?? null
  if (hostname === 'www.google.com') return BY_NAME.get(pathname.startsWith('/maps') ? 'google maps' : 'google')
  return TABLE.find(({ host }) => host?.test(hostname)) ?? HOSTS.get(short(hostname)) ?? null
}

// -- which site is meant -------------------------------------------------------

const ENDINGS = 'nl|com|net|org|eu|io|be|de|app|dev|ai|co|tv|info'
/** "nu.nl", "nu punt nl", "www.nos.nl". Only a host: a path cannot be said well. */
const HOST = new RegExp(`^(?:https?://)?((?:[a-z0-9-]+(?:\\.| punt | dot ))+(?:${ENDINGS}))/?$`, 'i')
const bare = (name) => plain(name).replace(/^(?:de |het |mijn |onze |the |my )+/, '').replace(/^(?:site|website|webapp|pagina) (?:van )?/, '').replace(/ (?:site|website|webapp|pagina)$/, '')

/** "Open de bol" is about a thing on the screen. "De agenda" and "de website van Bol" are not. */
const THE = /^(?:de|het|een|the) (?!.*\b(?:agenda|kalender|calendar|drive|google|internet|web|site|website|webapp|pagina|maps)\b)/

/** { name, url, from, entry }. The table entry says how to search there. */
const made = (name, url, from, entry = null, heard = false) => ({ name, url, from, entry, ...(heard ? { heard } : {}) })

/**
 * The site with this name, or null when there is none.
 *
 *   own     the lines of namen.txt, as parseNames gives them. They go first
 *   sound   false: only names that are written right
 *   spoken  false: no address such as "nu punt nl". For open_app, because the name there can come
 *           from Claude, and a host name can hold what is on the screen
 *
 * { name, url, from, entry }: `from` is 'own' (he wrote the address down), 'table' or 'said' (he
 * said the address itself). `url` is null, and `ask` says what to ask, for a site with another
 * address for everybody that is not in namen.txt.
 */
export function siteFor(name, own = [], { sound = true, spoken = true } = {}) {
  const wanted = bare(name)
  if (!wanted) return null
  const lines = own.filter(({ url }) => url)
  const line = lines.find(({ said }) => bare(said) === wanted)
  if (line) return made(line.said, line.url, 'own', entryAt(line.url) ?? BY_NAME.get(wanted) ?? null)
  if (THE.test(plain(name))) return null
  const entry = BY_NAME.get(wanted)
  if (entry) return fromTable(entry, lines)
  const host = spoken && name.trim().match(HOST)
  if (host) {
    const url = `https://${host[1].toLowerCase().replace(/ (?:punt|dot) /g, '.')}/`
    const known = entryAt(url)
    return known?.url ? fromTable(known, lines) : made(new URL(url).hostname, url, 'said')
  }
  if (!sound || wanted.length < 4) return null
  const best = bestName(wanted, [...new Set([...lines.map(({ said }) => said), ...BY_SOUND])])
  return best?.whole ? { ...siteFor(best.name, own, { sound: false }), heard: true } : null
}

function fromTable(entry, lines) {
  // "github" also is his own GitHub when namen.txt has just one address there.
  const his = lines.filter(({ url }) => entryAt(url) === entry)
  if (his.length === 1) return made(entry.name, his[0].url, 'own', entry)
  if (!entry.mine) return made(entry.name, entry.url, 'table', entry)
  return { ...made(entry.name, null, 'table', entry), ask: his.length ? `Welke bedoel je: ${his.map(({ said }) => said).join(' of ')}?` : `Ik ken het adres van jouw ${entry.name} niet. Zet het in namen.txt: ${entry.name} = https://...` }
}

// -- the addresses -------------------------------------------------------------

/** A path of the table goes behind the address of his own site, and a whole address stays one. */
const at = (site, path) => (path.startsWith('/') ? (site.url ? new URL(path, site.url).href : null) : path)
const MOST = 120
/** Also the signs that encodeURIComponent leaves alone, so nothing on the way can trip over them. */
const encoded = (words) => encodeURIComponent(words).replace(/[!'()*]/g, (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`)

/**
 * The address that searches for these words on that site, as { url, sure, kind, words }. `site` is
 * the answer of siteFor, or a name. `kind` is a word such as "workflow", "code" or "mensen". When a
 * site only searches with the keyboard: { url: null, keys, words }. Null when there is no search.
 */
export function searchIn(site, words, { kind = '', own = [] } = {}) {
  const there = typeof site === 'string' ? siteFor(site, own) : site
  const looked = (words ?? '').toWellFormed().replace(/[\p{Cc}\s]+/gu, ' ').trim()
  if (!there || !looked || looked.length > MOST) return null
  const [template, proof] = pick(there.entry?.find, plain(kind)) ?? there.entry?.find?.[''] ?? []
  if (!template) return there.entry?.keys ? { url: null, keys: there.entry.keys, words: looked, sure: false } : null
  const address = at(there, template)
  if (!address) return null
  // One pass with a function: a $ or a %s in his words is only text.
  const url = address.replace(/%s|%p/, (mark) => (mark === '%s' ? encoded(looked) : looked.split(' ').map(encoded).join('+')))
  return { url, sure: SURE.has(proof), kind: plain(kind), words: looked }
}

/** A part of a site, such as the executions of n8n, or null. */
export const pageOf = (site, page) => {
  const path = pick(site?.entry?.pages, plain(page).replace(/^(?:de|het|mijn|the|my) /, ''))
  return path ? at(site, path) : null
}

/** A new and empty item on a site, or null. Nothing is saved or sent by opening it. */
export const newIn = (site, thing) => {
  const path = pick(site?.entry?.make, plain(thing))
  return path ? at(site, path) : null
}

// -- what the user says ----------------------------------------------------------

const BEFORE = /^(?:(?:ok[eé]?|hey|h[eé]|hoi|claude|nou|en|dan|nu|ja|goed|please|now|and)[ ,]+)+(?=\S)/i
const ASKS = /^(?:(?:kun|kan|wil|zou) (?:je|jij|u)|ik wil(?: graag)?|ik zou graag|can you|could you)(?: (?:ook|nu|dan|even|eens|voor mij|voor me|graag|please))* (?=\S)/i
const POLITE = /[ ,]+(?:voor mij|voor me|alsjeblieft|alstublieft|graag|please|for me)$/i
const SOFTLY = '(?:(?:even|eens|maar|nu|dan|snel|gewoon|voor mij|voor me) )*'
const LOOSE = /[ ,]+(?:even|eens|maar|nu|dan)$/i
/** Where a page has to open. "In Chrome" and "op internet" say that it is about a site. */
const PLACE = /[ ,]+(?:(in (?:een |het )?(?:nieuwe?|ander|andere|apart|aparte|new) (?:tabblad|tab|tap|venster|window))|(?:in|met|via) (?:mijn |de |een |het |my |the )?(?:(?:google )?chrome|browser|webbrowser|(?:microsoft )?edge|firefox|brave)|op (?:het )?(?:internet|web)|online)$/i
/** A second command behind the first one. Then it is no single step any more. */
const MORE = /(?:,| en| and)(?: dan| daarna| vervolgens| then)? (?:open|klik|druk|speel|stuur|zet|kopieer|lees|maak|kijk|pak|typ|type|schrijf|vertel|geef|laat|vat|download|sorteer|scroll|sluit|ga|zoek|zeg|activeer|publiceer|verwijder|deel|play|click|send|tell)(?= |$)/i
/** "Een laadkabel, maar niet te duur": somebody has to look at what is found. */
const WISH = /, ?(?:maar|behalve|liefst|het liefst|niet|zonder|onder|tot|en dan|but|not)(?= )/i
const NOT = /(?:^| )(?:niet|geen|nooit|not|don't)(?= |$)/i

const LOOK = '(?:zoek|vind|find|search)'
const IN = '(?:in|op|bij|binnen|via|on)'

/** The site at the end or the start of some words, with as many words of it as fit. */
function siteAtEnd(words, own) {
  const parts = words.split(' ')
  for (let size = Math.min(4, parts.length - 1); size > 0; size--) {
    const site = siteFor(parts.slice(-size).join(' '), own, { sound: size === 1 })
    if (site) return { site, rest: parts.slice(0, -size).join(' ') }
  }
  return null
}
function siteAtStart(words, own) {
  const parts = words.split(' ')
  for (let size = Math.min(4, parts.length); size > 0; size--) {
    const site = siteFor(parts.slice(0, size).join(' '), own, { sound: size === 1 })
    if (site) return { site, rest: parts.slice(size).join(' ') }
  }
  return null
}

/** These words belong to one site, so its name can be left out: "zoek de workflow Zonnehof rapport". */
const ONLY_THERE = { workflow: 'n8n', flow: 'n8n', workflows: 'n8n', flows: 'n8n', repository: 'GitHub', repo: 'GitHub' }
const OF_KIND = '(?: (?:met de naam|met als naam|genaamd|van|over|naar|voor|met|named|called))?'
const THE_KIND = '(?:(?:al |alle |elke )?(?:de|het|een|mijn|the|a|my) |alle |elke |all )?'
/** "De workflow die de facturen verwerkt" says what it does and not what it is called. */
const CLAUSE = /^(?:die|dat|waar\p{L}*|which|that|where) \S/iu
/** Words that point at something on the screen and are no name. */
const POINTS = /^(?:die|deze|dit|dat|hem|het|haar|ze|er|een|hier|daar|specifieke|bepaalde|andere|juiste|goede|eerste|tweede|derde|laatste|vorige|volgende|bovenste|onderste|zelfde|nieuwe|nieuw|oude|open|op|uit|aan|this|that|it|first|last|next)(?: (?:die|deze|een|workflow|flow|repo|repository|specifieke|bepaalde|andere|op|uit|aan|weer))*$/i
const ARTICLE = /^(?:(?:de|het|een|mijn|the|a|my) )+/i

/** Takes "de workflow" out of "de workflow Zonnehof rapport": { kind, words }. */
function kindIn(words, entry) {
  const kinds = Object.keys(entry?.find ?? {}).flatMap((names) => names.split('|')).filter(Boolean).concat(entry?.name === 'n8n' ? ['flow', 'flows', 'workflows'] : [])
  if (!kinds.length) return { kind: '', words }
  const list = kinds.sort((a, b) => b.length - a.length).join('|')
  const first = words.replace(/ die (.+) heet$/i, ' $1').match(new RegExp(`^${THE_KIND}(${list})${OF_KIND} (.+)$`, 'i'))
  if (first) return { kind: plain(first[1]), words: first[2] }
  // "De Zonnehof rapport workflow": the kind at the end, only for a workflow and a repository.
  const last = words.match(/^(?:(?:de|het|mijn|the|my) )?(.+) (workflow|flow|repository|repo)$/i)
  return last && kinds.includes(plain(last[2])) ? { kind: plain(last[2]), words: last[1] } : { kind: '', words }
}

/** Left of the words after "zoek": "naar", and the small words that say nothing on an own site. */
const tidy = (words, entry) => {
  const said = words.replace(/^(?:naar|op|for) /i, '').trim()
  // A search machine knows what to do with "de". The search of a program looks for every word.
  return ['Google', 'YouTube', 'Wikipedia', 'Google Maps', 'YouTube Music', 'Spotify'].includes(entry?.name) ? said : said.replace(ARTICLE, '')
}

/** "De map Zonnehof" in Drive and "de mail van Hostinger" in Gmail: the first word is not in the name. */
const OWN_FILES = new Set(['Google Drive', 'Google Docs', 'Google Sheets', 'Google Agenda', 'Gmail'])
const THING = /^(?:map|mapje|bestand|bestanden|document|documenten|mail|mailtje|mails|afspraak|afspraken|spreadsheet|sheet)(?: (?:die heet|met de naam|genaamd|van|over|met|voor|bij))? (?=\S)/i

function search(site, words, own, more = {}) {
  const { kind, words: rest } = kindIn(tidy(words, site.entry).replace(OWN_FILES.has(site.entry?.name) ? THING : /(?!)/, ''), site.entry)
  const looked = tidy(rest, site.entry).replace(/^["']|["']$/g, '')
  // "Zoek een workflow" does not say which one.
  if (!looked || POINTS.test(looked) || CLAUSE.test(looked) || NOT.test(looked.split(' ')[0]) || ONLY_THERE[looked.toLowerCase()] || pick(site.entry?.find, plain(looked))) return null
  const found = searchIn(site, looked, { kind, own })
  if (!found) return site.url === null ? { do: 'search', site, words: looked, url: null, sure: false, ...more } : null
  return { do: 'search', site, ...found, ...more }
}

/**
 * What a sentence asks from a site, or null when it is about something else:
 *   { do: 'open' | 'search' | 'page' | 'new', site, url, sure, words, kind, fresh, browser, then }
 * `fresh`: in a new tab. `browser`: he said that it is about the site and not the program. `then`:
 * it is not done with the address alone, so it is for Claude, with the address as a tip.
 */
export function siteCommand(text, { own = [] } = {}) {
  if (!text || text.length > 200 || /[\r\n]/.test(text)) return null
  const question = /\?\s*$/.test(text)
  let said = text.replace(/["“”„]/g, '').replace(/\s+/g, ' ').trim().replace(/[.!?…]+$/, '').trim().replace(BEFORE, '')
  const asked = ASKS.test(said)
  said = said.replace(ASKS, '').replace(new RegExp(`^${SOFTLY}`, 'i'), '')
  for (let before = ''; before !== said; ) {
    before = said
    said = said.replace(POLITE, '')
  }
  // Dutch puts the verb at the end: "kun je op YouTube naar lofi zoeken", "doe n8n open".
  said = said
    .replace(/^(.+?) (?:kunnen |willen )?(?:openen|opstarten|open doen)(?= |$)(.*)$/i, 'open $1$2')
    .replace(/^doe (.+) open$/i, 'open $1')
    .replace(/^zoeken (?=\S)/i, 'zoek ')
    .replace(/^(.+?) (?:kunnen |willen )?(?:op ?zoeken|zoeken|vinden)$/i, 'zoek $1')
    .replace(/^ga (?:(?:even|eens|maar|nu|dan|weer) )+naar /i, 'ga naar ')
    // "Open een nieuw tabblad en ga naar YouTube" is one thing, and leaves no empty tab behind.
    .replace(/^(?:open )?(?:een )?nieuwe? (?:tabblad|tab|tap)(?: met|,? en(?: dan)? (?:ga naar|open)) (.+)$/i, 'open $1 in een nieuw tabblad')
  const looks = new RegExp(`^(?:${LOOK}|googel|googelen|google) `, 'i').test(said)
  // "YouTube?" and "open je n8n?" are questions. "Zoek op Google hoe oud is hij?" is not.
  if (question && !asked && !looks) return null

  const both = said.match(new RegExp(`^(?:open|start|ga naar|pak) (.+?)(?:,)? (?:en|and)(?: dan| daar)? ${LOOK} ${SOFTLY}(?:(?:daar|er|there) )?(.+)$`, 'i'))
  if (both) {
    const { name, fresh } = place(both[1])
    const site = siteFor(name, own)
    return site && !MORE.test(both[2]) ? search(site, both[2], own, { fresh, browser: true }) : null
  }
  if (MORE.test(said) || WISH.test(said)) return null
  return lookFor(said, own) ?? (NOT.test(said) ? null : openIt(said, own))
}

/** The place at the end of a sentence: { name, fresh, browser }. */
function place(words) {
  let [name, fresh, browser] = [words, false, false]
  for (let found; (found = name.match(PLACE)) || LOOSE.test(name); ) {
    if (found) [fresh, browser] = [fresh || Boolean(found[1]), true]
    name = name.replace(found ? PLACE : LOOSE, '')
  }
  return { name: name.trim(), fresh, browser }
}

function lookFor(said, own) {
  const google = said.match(new RegExp(`^(?:google|googel|googelen) ${SOFTLY}(?:(?:naar|op) )?(.+)$`, 'i'))
  // "Google Chrome" and "Google Agenda" are names, and no search for "agenda".
  if (google) return siteFor(said, own, { sound: false }) || /^(?:chrome|account|home|play|earth|lens)\b/i.test(google[1]) || NOT.test(google[1]) ? null : search(siteFor('google'), google[1], own)
  const looked = said.match(new RegExp(`^${LOOK} ${SOFTLY}(.+?)(?: op)?$`, 'i'))
  if (looked) {
    const inTab = looked[1].match(PLACE)
    // "Op internet" is Google, and "in mijn browser" only says where.
    const words = inTab && !/internet|web$/i.test(inTab[0]) ? looked[1].replace(PLACE, '') : looked[1]
    const fresh = Boolean(inTab?.[1])
    const start = words.match(new RegExp(`^${IN} (?:mijn )?(.+)$`, 'i'))
    const front = start && siteAtStart(start[1], own)
    // "Zoek op n8n op YouTube": the last one is the place, and the first one is what he looks for.
    const where = front?.rest.match(new RegExp(`^${IN} (.+)$`, 'i'))
    const last = where && siteFor(where[1], own, { sound: false })
    if (last) return search(last, start[1].slice(0, -front.rest.length), own, { fresh })
    if (front?.rest) return search(front.site, front.rest, own, { fresh })
    // From the last "in" back, so "peper in de pan op YouTube" is about YouTube.
    const end = words.match(new RegExp(`^(.+) ${IN} (?:mijn )?(.+)$`, 'i'))
    const site = end && siteFor(end[2], own)
    if (site) return search(site, end[1], own, { fresh })
    const route = words.match(/^(?:de |een )?route naar (.+)$/i)
    if (route) return { do: 'search', site: siteFor('google maps'), ...searchIn('google maps', route[1], { kind: 'route' }), fresh }
    return byKind(words.replace(/^(?:naar|for) /i, ''), own, { fresh })
  }
  // "Navigeer naar het volgende tabblad" is about the screen, and a place has a capital.
  const route = said.match(/^(?:open|toon|plan|start) (?:de |een )?route naar (.+)$/i) ?? said.match(/^[Nn]avigeer naar ((?:(?:de|het) )?\p{Lu}.*)$/u)
  if (route) return { do: 'search', site: siteFor('google maps'), ...searchIn('google maps', route[1], { kind: 'route' }) }
  // "Open de workflow Zonnehof rapport": find it, and then click on it.
  const open = said.match(new RegExp(`^(?:open|pak|toon|ga naar) ${SOFTLY}(.+)$`, 'i'))
  if (!open) return null
  const { name, fresh } = place(open[1])
  const end = name.match(new RegExp(`^(.+) (?:in|van|op|bij) (.+)$`, 'i'))
  const site = end && siteFor(end[2], own, { sound: false })
  const about = byKind(site?.entry ? end[1] : name, own, { fresh, then: 'open' })
  return about && (!site?.entry || about.site.entry === site.entry) ? about : null
}

/** A sentence with a word that belongs to one site only. */
function byKind(words, own, more) {
  const kind = words.match(new RegExp(`^${THE_KIND}(workflows?|flows?|repository|repo) .+$`, 'i')) ?? words.match(/^(?:de |het |mijn )?.+ (workflow|flow|repository|repo)$/i)
  if (!kind) return null
  const site = siteFor(ONLY_THERE[kind[1].toLowerCase()], own)
  return search(site, words, own, more)
}

function openIt(said, own) {
  const fresh = said.match(new RegExp(`^(?:maak|open|begin|start|doe) ${SOFTLY}(?:(?:een|n|'n) )?((?:nieuwe?|leeg|lege|new) )?(.+?)(?: aan)?$`, 'i'))
  if (fresh) {
    const { name } = place(fresh[2])
    const end = name.match(/^(.+?) (?:in|op|met|bij) (?:mijn )?(.+)$/i)
    const site = end && siteFor(end[2], own)
    const makes = /^(?:maak|begin)/i.test(said) || Boolean(fresh[1])
    const [thing, where] = site ? [end[1], site] : [name, /^google /i.test(name) || /^(?:workflow|repository|repo)$/i.test(name) ? TABLE.filter(({ make }) => pick(make, plain(name))).map((entry) => siteFor(entry.name, own))[0] : null]
    // Without the word "nieuw" a thing is only new when it is made: "open mijn google sheet" is not.
    const url = makes && where ? newIn(where, thing) : null
    if (url) return { do: 'new', site: where, kind: plain(thing), url, sure: true }
  }
  const go = said.match(new RegExp(`^(?:open|start|launch|toon|pak|ga naar|breng(?: me naar| mij naar)?|go to|naar) ${SOFTLY}(.+?)(?: erbij| naar voren)?$`, 'i'))
  if (!go) return null
  const where = place(go[1])
  const { name } = where
  const one = siteFor(name, own)
  // "Open x" is more likely the start of a word than the site.
  if (one && plain(name).length === 1 && !where.browser) return null
  if (one) return { do: 'open', site: one, url: one.url, sure: Boolean(one.url), fresh: where.fresh, browser: where.browser || /(?:site|website|webapp|\.[a-z]{2,4}| punt [a-z]+)\b/i.test(name) }
  // "De executions van n8n", and "LinkedIn berichten".
  const end = name.match(/^(.+) (?:in|van|op|bij|on|of) (?:mijn )?(.+)$/i)
  const last = end && siteFor(end[2], own)
  const first = last ? { site: last, rest: end[1] } : siteAtStart(name, own)
  const url = first?.rest ? pageOf(first.site, first.rest) : null
  return url ? { do: 'page', site: first.site, kind: plain(first.rest), url, sure: true, fresh: where.fresh, browser: true } : null
}

// -- for quick.mjs ---------------------------------------------------------------

/**
 * The steps for a command about a site, or null when Claude has to do it: the same `about` as
 * quickSteps gets. A program in the Start menu goes before a site with that name, unless he said
 * "in mijn browser". A name that is on the screen can mean that thing.
 */
export function siteSteps(text, { apps = [], own = [], others = [], items = [] } = {}) {
  const wanted = siteCommand(text, { own })
  if (!wanted?.url || !wanted.sure || wanted.then) return null
  const { site, url } = wanted
  const program = resolveApp(site.name, apps, [])
  // An address he said himself still goes through linkNeeds.
  if (site.from === 'said') return [{ open_url: url }]
  if (wanted.do !== 'open') return site.entry?.program && program && !wanted.browser ? null : [{ open_url: url }]
  if (wanted.browser || wanted.fresh) return [program || wanted.fresh ? { open_url: url } : { open_app: site.name }]
  if (program) return null
  // A tab with that name is taken by open_app, and a button with it is nearly always a bookmark. A
  // row or a link can be what he means. What he wrote down himself always is.
  const easy = new Set(items.filter(({ kind }) => ['tab', 'button'].includes(kind)).map(({ name }) => plain(name)))
  if (site.from !== 'own' && !easy.has(plain(site.name)) && others.concat(items.map(({ name }) => name)).some((name) => plain(name) === plain(site.name))) return null
  // open_app takes the tab that is open already.
  return [{ open_app: site.name }]
}

// -- for the lock ----------------------------------------------------------------

/**
 * Whether an address may open without the question of linkNeeds in risk.mjs. Only when it is letter
 * for letter an address that this file makes, and nothing in it can come from the screen:
 *   - a home page, a part of a site or a new item: these hold no words at all
 *   - a search on his own site: the words go to himself
 *   - another search: every word was in the command he gave, `said`, or is a name he wrote down
 * Everything else still goes through linkNeeds. Never ask this about an address of somebody else.
 */
export function mayOpen(address, said = '', own = []) {
  const sites = [...own.filter(({ url }) => url).map(({ said: name }) => siteFor(name, own, { sound: false })), ...TABLE.map((entry) => fromTable(entry, own.filter(({ url }) => url)))].filter((site) => site?.url)
  const heard = new Set(plain(`${said} ${own.filter(({ said: name, app }) => app && ` ${plain(said)} `.includes(` ${plain(name)} `)).map(({ app }) => app).join(' ')}`).split(' '))
  for (const site of sites) {
    const { entry } = site
    if (address === site.url) return true
    if (!entry) continue
    if ([...Object.values(entry.pages ?? {}), ...Object.values(entry.make ?? {})].some((path) => at(site, path) === address)) return true
    for (const [kinds, [template]] of Object.entries(entry.find ?? {})) {
      const [head, tail] = (at(site, template) ?? '').split(/%s|%p/)
      if (!head || !address.startsWith(head) || !address.endsWith(tail)) continue
      let words = ''
      try {
        words = decodeURIComponent(address.slice(head.length, address.length - tail.length).replace(template.includes('%p') ? /\+/g : /(?!)/g, ' '))
      } catch {
        continue
      }
      // Made again it has to be the same, so there is nothing hidden behind the words.
      if (searchIn(site, words, { kind: kinds.split('|')[0], own })?.url !== address) continue
      if (site.from === 'own' && entry.mine) return true
      if (plain(words).split(' ').every((word) => heard.has(word))) return true
    }
  }
  return false
}

// -- tabs that are open ------------------------------------------------------------

/** "(3) Feed | LinkedIn", "Zonnehof rapport - n8n" and "GitHub". Not "Wat kost n8n" or "Slack prijzen". */
const MARKS = [' - ', ' | ', ' \u2013 ', ' \u2014 ', ' · ', ' • ', ': ']
export function isTabOf(title, site) {
  const text = (title ?? '').replace(/\s+/g, ' ').trim().replace(/^\(\d+\+?\) /, '').replace(/ [-\u2013\u2014] (?:Google Chrome|Microsoft\W* Edge|Mozilla Firefox|Brave|Opera|Vivaldi)$/i, '').toLowerCase()
  return [...new Set([site.name, ...(site.entry ? (site.entry.titles ?? [site.entry.name]) : [])])].map((name) => name.toLowerCase()).some((name) => text === name || MARKS.some((mark) => text.startsWith(name + mark) || text.endsWith(mark + name)))
}

/** The tab to go to: the one in front when it fits, or the only one. With more he may mean any. */
export function tabFor(site, tabs) {
  const fits = tabs.filter(({ name }) => isTabOf(name, site))
  return fits.find(({ state }) => state === 'selected') ?? (fits.length === 1 ? fits[0] : null)
}

// -- for Claude ----------------------------------------------------------------------

/**
 * Lines for Claude next to the picture, only for a site he names or that is in front. They hold the
 * whole address for this command when there is one, so Claude has nothing to guess. For a site that
 * is a program on this computer the address stays out, or Claude would open the wrong one.
 */
export function siteTips(said, front = '', { own = [], apps = [] } = {}) {
  const wanted = siteCommand(said, { own })
  const words = ` ${plain(said)} `
  const named = wanted ? [wanted.site] : [...own.filter(({ url }) => url).map(({ said: name }) => name), ...TABLE.map(({ name }) => name)].filter((name) => plain(name).length > 1 && !['google', 'x'].includes(plain(name)) && words.includes(` ${plain(name)} `)).map((name) => siteFor(name, own, { sound: false }))
  const seen = TABLE.filter(({ name, tip, find }) => name !== 'Google' && (tip || find) && isTabOf(front, { name, entry: BY_NAME.get(plain(name)) })).map(({ name }) => siteFor(name, own, { sound: false }))
  const sites = [...named, ...seen].filter((site, i, all) => site && all.findIndex((other) => (other?.entry ?? other?.name) === (site.entry ?? site.name)) === i).slice(0, 2)
  return sites.flatMap((site) => {
    const { name, url, entry, ask } = site
    if (!url) return `${name}: ${ask} Say this to him, and open nothing.`
    if (!wanted?.browser && site.from !== 'own' && resolveApp(name, apps, [])) return []
    const parts = [`${name}: open_url ${url}`]
    const template = entry?.find?.['']?.[0]
    if (wanted?.site === site && wanted.do === 'search' && wanted.url) parts.push(`for this command: open_url ${wanted.url}${wanted.then ? ', and then click the one he means' : ''}`)
    else if (template) parts.push(`to search: open_url ${at(site, template).replace(/%s|%p/, 'WORDS')}`)
    return `${parts.join('; ')}.${entry?.tip ? ` ${entry.tip}` : ''}`
  })
}

// -- learning an address -----------------------------------------------------------

/** "Onthoud deze site als Zonnehof dashboard": the name, or null. He never has to spell an address. */
export function siteLesson(text) {
  const said = (text ?? '').replace(/["“”„]/g, '').replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '').replace(BEFORE, '')
  const found = said.match(/^(?:onthoud|bewaar) (?:maar )?(?:deze|dit|die|dat) (?:site|website|pagina|adres|tabblad|tab) (?:maar )?als (.{2,40})$/i) ?? said.match(/^(?:deze|dit) (?:site|website|pagina|adres) (?:is|heet) (?:nu |voortaan )?(.{2,40})$/i)
  const name = found?.[1].replace(ARTICLE, '').trim()
  return name && !/[=>#]/.test(name) && name.split(' ').length <= 4 ? name : null
}

/**
 * The line for namen.txt, from the name and what is in the address bar, or null. Only the site
 * itself is kept, and for the big ones with many customers also the number of his own part. What
 * stands behind it can hold a token, and is dropped. The user has to see this line and say yes.
 */
export function siteLine(name, address) {
  let url
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(address) ? address : `https://${address}`)
  } catch {
    return null
  }
  if (!/^https?:$/.test(url.protocol) || !url.hostname.includes('.') || url.username || url.password) return null
  const part = /^(?:app\.clickup\.com|moneybird\.com)$/.test(url.hostname) ? (url.pathname.match(/^\/\d{6,20}(?=\/|$)/)?.[0] ?? '') : /^supabase\.com$/.test(url.hostname) ? (url.pathname.match(/^\/dashboard(?:\/project\/[a-z]{20})?/)?.[0] ?? '') : ''
  return `${name} = ${url.origin}${part}`
}
