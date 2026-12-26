/**
 * What may never happen without the user's own yes. Checked in code, before every click and
 * key, whatever Claude was told or read on the screen. Plain logic, so it can be tested.
 *
 * It works on names, so it cannot know everything. It leans towards asking when something
 * sends, deletes, pays, agrees, runs or sends data out, and stays quiet for the rest,
 * because someone who is asked all day says yes without looking.
 */

const plain = (text) => (text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’`]/g, "'").replace(/&(?=\w)/g, '').replace(/\s+/g, ' ').trim()
const list = (text) => text.trim().split(/\s*\n\s*/).join('|')
const words = (text) => new RegExp(`(?:^|[^a-z0-9])(?:${list(text)})(?![a-z0-9])`)

/** Money. From a phone this is refused, also after a yes. */
const MONEY_WORDS = `
  buy|pay|purchase|check ?out|(?:place|complete|submit|confirm) order|order (?:now|and pay)|donate|transfer|withdraw|top ?up|upgrade (?:now|plan|to)|start trial
  payment|send money|geld (?:sturen|overmaken)|koop|kopen|betaal|betalen|betaling|betaalverplichting|afrekenen|bestel|bestellen|bestelling (?:plaatsen|afronden|bevestigen)|(?:plaats|bevestig) (?:de |je |uw |mijn )?bestelling|overboeking|doneer|doneren|overmaken|overboeken|overschrijving|opwaarderen|abonneren|upgraden
`
const MONEY = words(MONEY_WORDS)

/** Words on a button that sends, deletes, publishes, agrees to or runs something. */
const RISKY = words(`${MONEY_WORDS.trim()}
  send|submit|post|publish|unpublish|tweet|share|forward|invite|comment|add reply|post reply|reply all|broadcast|schedule send
  delete|remove|discard|erase|overwrite|replace(?: all)?|empty (?:trash|bin|recycle bin)|clear (?:all|history|data)|don't save|move to (?:trash|bin|recycle bin)|report spam|block
  subscribe|unsubscribe|book|reserve|confirm|approve|authori[sz]e|accept|agree|i agree|allow|grant|sign|sign and send|e-?sign|finish and send|apply changes|save changes and
  install|uninstall|reset|restore|format|log ?out|sign ?out|deactivate|disable|close account|cancel (?:subscription|plan|account|order)|leave (?:channel|group|team|meeting)|revoke|make public
  clear (?:this |the )?(?:chat|chats|messages|conversation)|exit (?:group|community)|leave (?:community|server|chat)|report (?:contact|group|chat|and block)|delete for everyone|chat (?:legen|leegmaken|wissen)|(?:groep|kanaal|team|community) (?:verlaten|rapporteren)|berichten wissen
  start stream(?:ing)?|go live|stream starten|ga live|live gaan|uitzending starten|end task|taak beeindigen
  merge|deploy|redeploy|promote(?: to production)?|sync changes|add extension|connect|update now|push|force push|commit(?: changes)?|release|rollback|run|run anyway|execute|start debugging|call|video call|start call|join call
  verzend(?:en)?|verstuur|versturen|stuur|sturen|doorsturen|plaats(?:en)?|publiceer|publiceren|depubliceren|deel|delen|reageren|reactie plaatsen|uitnodigen|allen beantwoorden|indienen|inzenden|insturen|aanbieden
  verwijder(?:en)?|wis|wissen|weggooien|leegmaken|prullenbak legen|naar (?:de )?prullenbak|verwerpen|overschrijven|vervangen|alles vervangen|niet opslaan|blokkeren|spam melden
  boeken|boek nu|reserveren|bevestig|bevestigen|goedkeuren|autoriseren|accepteer|accepteren|akkoord|akkoord gaan|toestaan|onderteken|ondertekenen|tekenen
  installeer|installeren|resetten|herstellen naar|formatteren|uitloggen|afmelden|uitschrijven|opzeggen|uitschakelen|samenvoegen|uitvoeren|toch uitvoeren|wijzigingen synchroniseren|extensie toevoegen|verbinden|nu bijwerken|dien in|afronden|abonnement annuleren|bel|bellen|videogesprek|openbaar maken|(?:groep|kanaal|team) verlaten
`)

/** The answer to a question that a program asks. What it says yes to is not in the name. */
const JUST_YES = /^(?:report|rapporteren|rapporteer|unsend|leave|verlaten|(?:spraak|video|audio)[ -]?oproep|(?:audio|spraak)gesprek|update|upgrade|bijwerken|intrekken|connectie maken|ja|yes|ok|oke|okay|doorgaan|continue|proceed|voltooien|voltooi|finish|done and send|begrepen en doorgaan|yes, .*|ja, .*)$/

/** A name with one of these only looks at things, whatever else is in it. */
const HARMLESS = /^(?:sign in|sign up|signed|log ?in|inloggen|aanmelden|blocked|format(?:ting)? (?:painter|bar|options)|run history|call(?:s| history| log)|share price|code ?block|block ?quote|(?:remove|clear) formatting|opmaak (?:wissen|verwijderen)|release notes|reply all|allen beantwoorden|format$)\b/

/**
 * These whole names ask nothing. They go on to the next page, close a notice about cookies, or open
 * a message that still has to be sent. A yes for each of them only teaches somebody to say yes.
 */
const FREE = /^(?:continue|doorgaan|proceed|forward|doorsturen|(?:alles|alle|alle cookies|cookies|accept|accept all|allow all)(?: (?:accepteren|toestaan|cookies|all cookies))?|(?:accept|allow) all cookies)$/
const NOT_FREE = /^(?:alles|alle|accept|cookies)$/

/** A click on one of these normally only opens or picks it. */
const OPENS_ONLY = new Set(['row', 'item', 'tab', 'field', 'header', 'slider', 'option'])

/** Files that start a program or script when they are opened. */
// Not .com, .js or .py: "jan@klant.com" and "app.js" are names all day long. In a folder the
// reader looks at the real file and does catch them.
const RUNS = /\.(?:exe|msi|msix|appx|bat|cmd|ps1|psm1|vbs|vbe|jse|wsf|wsh|hta|scr|pif|reg|jar|lnk|url|cpl|msc|inf|appref-ms|pyw)$/

/**
 * After one of these the computer can no longer be reached from the phone. On the whole name
 * only: "Restart plan" and "Sleep Token" are names like any other.
 */
const ENDS_PC = new RegExp(`^(?:${list(`
  shut ?down|shut down now|restart|restart now|reboot|sleep|hibernate|update and (?:restart|shut ?down)|disconnect|log ?off|sign ?out|turn off|power off
  afsluiten|nu afsluiten|uitzetten|opnieuw opstarten|opnieuw starten|nu opnieuw (?:op)?starten|herstarten|slaapstand|sluimerstand|bijwerken en (?:afsluiten|opnieuw (?:op)?starten)|verbinding verbreken|loskoppelen|afmelden
`)})$`)
/** Locking is harmless at the computer. From far away nobody can unlock it again. */
const LOCKS_PC = /^(?:lock|lock (?:screen|computer|pc)|vergrendel|vergrendelen|scherm vergrendelen|pc vergrendelen|switch user|andere gebruiker|gebruiker wisselen)$/
export const endsPc = (name, kind = '') => ['', 'button', 'menu item', 'link'].includes(kind) && ENDS_PC.test(plain(name))

/** Whether pressing something with this name needs a yes. */
export function risky(name, kind = '') {
  const text = plain(name)
  if (!text) return false
  if (endsPc(text, kind)) return true
  if (FREE.test(text) && !NOT_FREE.test(text)) return false
  if (RUNS.test(text) && !['tab', 'link', 'field', 'header'].includes(kind)) return true
  if (HARMLESS.test(text) && !MONEY.test(text)) return false
  if (kind === 'field' || kind === 'tab' || kind === 'header') return false
  // A mail or file in a list has a title that can say anything. A command in a list, such as
  // the ones in a command palette, is short and starts with what it does.
  // In Dutch the verb of a command is at the end: "chat wissen".
  if (OPENS_ONLY.has(kind) && /^\S+(?: \S+)? (?:verwijderen|wissen|legen|leegmaken|verlaten|blokkeren)$/.test(text)) return true
  if (OPENS_ONLY.has(kind)) return text.split(' ').length <= 5 && (RISKY.exec(text)?.index === 0 || /^[a-z ]{2,20}: /.test(text)) && RISKY.test(text)
  if (JUST_YES.test(text)) return true
  const parts = text.split(' ')
  // The title of an article can say anything. A short link can be a button in disguise.
  if (kind === 'link') return parts.length <= 3 ? RISKY.test(text) : parts.length <= 6 && RISKY.exec(text)?.index === 0
  // A long name is a card or a paragraph. Then its first words say what it does, or the last
  // one: Dutch puts the verb there.
  return text.length > 60 ? RISKY.test(parts.slice(0, 4).join(' ')) || RISKY.test(parts.at(-1)) : RISKY.test(text)
}

/** Whether this button only says yes to whatever its window asks. */
export const saysYes = (name) => JUST_YES.test(plain(name)) && !endsPc(name)
/** Whether the words of a question window are about nothing that needs a yes. The buttons are in it too. */
export const plainQuestion = (text) => {
  const lines = (text ?? '').split('\n').map(plain).filter((line) => line && !JUST_YES.test(line))
  return lines.join(' ').length > 12 && !lines.some((line) => RISKY.test(line) || RUNS.test(line) || ENDS_PC.test(line) || /\b(?:permanent|definitief|kwijt|lost|cannot be undone|niet ongedaan|afsluiten|shut ?down|restart|opnieuw opstarten|licen[cs]\w*|voorwaarden|terms|administrator|wachtwoord|password|beveiliging\w*|security|vertrouw\w*|trust\w*)\b|\.(?:exe|msi|bat|cmd|ps1|vbs|js|reg|lnk|jar)\b/.test(line))
}

export const costsMoney = (name, kind = '') => !OPENS_ONLY.has(kind) && MONEY.test(plain(name).slice(0, 80))

const CHAT = /^(?:slack|discord|teams|ms-teams|whatsapp(?:\.root)?|telegram|signal|messenger|claude|chatgpt|skype|zoom|element|mattermost|beeper|rocketchat|viber|line)$/i
export const BROWSER = /^(?:chrome|msedge|firefox|brave|opera|opera_gx|vivaldi|arc|zen|thorium|chromium|msedgewebview2)$/i
const EDITOR_OF_CODE = /^(?:code|code - insiders|cursor|windsurf|antigravity(?: ide)?|vscodium|kiro|trae|void|positron|zed|devenv)$/i
const SEARCHES = /^(?:search|zoek(?:en)?|find|vinden|jump to|spring naar|ga naar|go to|quick switch|filter|address and search|adres-? en zoek|adresbalk|address bar|url)\b/
const SEARCH_AT_END = /\b(?:search|zoeken|zoekveld|zoekbalk)$/
const ADDRESS = /^(?:address and search|adres-? en zoek|adresbalk|address bar|search or enter address|zoeken of voer adres|search with .* or enter address)/
/** A line break in the body of a mail is only a line break. */
const MAIL_BODY = /^(?:berichttekst|message body|e-?mail body|body|tekst van bericht)\b/
/** A box for messages in an app that is not on the list of chats. */
const WRITES = /\b(?:message|bericht|reply|antwoord|reactie|comment|opmerking|chat)\b|^(?:write|send|schrijf|stuur) (?:to|aan|naar) /
/** Enter here only makes one more line in a list of tasks. */
const NEW_TASK = /^(?:task name|taaknaam|naam van (?:de )?taak)\b/
const PRESSABLE = /button|splitbutton|menuitem|hyperlink|checkbox|radiobutton|listitem|tabitem|treeitem|dataitem/i
/** Programs to draw and make things in. A spot in them has no name, and a wrong line can be undone. */
export const MAKES = /^(?:mspaint|blender|gimp(?:-[\d.]+)?|krita|inkscape)$/i
/** A sheet, where Enter only goes to the next cell. */
export const inSheet = (front) => /^(?:soffice(?:\.bin)?|excel)$/i.test(front?.process ?? '') ? /calc|excel/i.test(front.window ?? '') : BROWSER.test(front?.process ?? '') && / - google (?:sheets|spreadsheets|spreadsheet)(?: - |$)/i.test(front.window ?? '')
/** Text for a cell that asks another computer for something, so it can carry data out. */
export const cellCarries = (text) => /^\s*[=+@-].*\b(?:webservice|import(?:xml|html|data|range|feed)|image|hyperlink|dde|filterxml)\s*\(|^\s*[=+@-].*(?:\||https?:|\\\\)/i.test(text)
/** A page chooses its own title. So in a browser the reader has to have seen the real address as well. */
const inOwnSheet = (front) => inSheet(front) && (front.sheet === true || !BROWSER.test(front.process ?? ''))
const isText = (front) => front.role === 'AXTextArea'

/**
 * What a bare Enter or Space would do here. Gives the words to show to the user, or null
 * when it does no harm. `front` is what has the keyboard, null when nobody can tell.
 */
export function enterDoes(front, key = 'Enter') {
  if (!front) return `${key} in een onbekend venster`
  const label = plain(front.label)
  const app = front.app || front.process || '?'
  if (PRESSABLE.test(front.role ?? '')) {
    if (!label && inOwnSheet(front)) return null
    if (!label) return `${key} op een knop zonder naam in ${app}`
    const kind = /listitem|tabitem|treeitem|dataitem|radiobutton/i.test(front.role) ? 'item' : 'button'
    return risky(front.label, kind) ? `${key} op ${front.label}` : null
  }
  // Space in a text is only a space.
  if (key !== 'Enter') return null
  if (ADDRESS.test(label)) return linkNeeds(front.value)
  // Saving is only a file here. Opening one in a browser gives it to the page.
  if (front.class === '#32770' && /^(?:file name|bestandsnaam)/.test(label)) return BROWSER.test(front.process ?? '') && !/opslaan|save/i.test(front.window ?? '') ? `Bestand naar de webpagina: ${front.value || '?'}` : null
  // A cell of a sheet. The name box and the share window have a name of their own.
  if (inOwnSheet(front) && (!label || /^[a-z]{1,3}\d{1,7}$/.test(label))) return null
  if (CHAT.test(front.process ?? '')) return /^(?:search|zoek)/.test(label) ? null : `Enter in ${app}${label ? ` (${front.label.slice(0, 50)})` : ''}`
  // It did not say in time what has the keyboard.
  // Not in Blender: Enter in its Python window runs code, and it does not say which window it is.
  if (!front.role) return MAKES.test(front.process ?? '') && !/^blender$/i.test(front.process) ? null : `Enter in ${app}`
  if (MAIL_BODY.test(label) || NEW_TASK.test(label)) return null
  if (SEARCHES.test(label) || (SEARCH_AT_END.test(label) && !WRITES.test(label))) return null
  // Enter in a field of a web page sends the form it is in.
  if (BROWSER.test(front.process ?? '')) return `Enter in ${label ? `"${front.label.slice(0, 50)}"` : 'een webpagina'}`
  if (WRITES.test(label)) return `Enter in ${app} (${front.label.slice(0, 50)})`
  if (front.class === '#32770' && !/^(?:file name|bestandsnaam)/.test(label)) return `Enter in het venster "${front.window ?? app}"`
  return null
}

/** Whether typing this text sends something by itself, because it has a line break in it. */
export const breaksSend = (front) => {
  if (!front || !isText(front)) return true
  // Wherever Enter needs a yes, a line break in a text does the same as Enter.
  return CHAT.test(front.process ?? '') || enterDoes(front) !== null
}

/** The bar with the address in a browser. Enter there loads a page. */
export const isAddressBar = (front) => BROWSER.test(front?.process ?? '') && ADDRESS.test(plain(front?.label))

/** The search field of a chat: a line break there opens the first hit, and the rest lands in that chat. */
export const isChatSearch = (front) => CHAT.test(front?.process ?? '') && /^(?:search|zoek)/.test(plain(front?.label))

/**
 * Other shortcuts that send, delete or run. Backspace and Delete are fine while writing,
 * where they can be undone, and not in a list of files or mails.
 */
export function chordDoes(chord, front) {
  const key = chord.at(-1)
  const joined = chord.join('+')
  const process = front?.process ?? ''
  const app = front?.app || process || '?'
  const writing = front && isText(front)
  if (chord.some((part) => ['delete', 'del', 'backspace'].includes(part))) return (writing && !joined.includes('shift+del')) || MAKES.test(process.replace(/\.exe$/i, '')) || inOwnSheet(front) ? null : `Toets ${joined} in ${app}`
  if (['enter', 'return'].includes(key)) {
    if (chord.length === 1) return enterDoes(front)
    // Shift+Enter is a new line in a chat. With Ctrl or Alt it sends.
    return joined.startsWith('shift+') && chord.length === 2 && writing && !EDITOR_OF_CODE.test(process) ? null : `Toets ${joined} in ${app}`
  }
  if (joined === 'space') return enterDoes(front, 'Spatie')
  if (joined === 'alt+s' || joined === 'ctrl+shift+s' && /^outlook|^olk/i.test(process)) return `Toets ${joined} in ${app}`
  if (joined === 'ctrl+d' && /^(?:explorer|outlook|olk|thunderbird)$/i.test(process)) return `Verwijderen in ${app}`
  // In a folder this takes back the last thing done with a file, also what the user did himself.
  if (['ctrl+z', 'ctrl+y'].includes(joined) && /^explorer$/i.test(process) && !writing) return `${joined === 'ctrl+z' ? 'Ongedaan maken' : 'Opnieuw doen'} in een map (${joined})`
  // The letter of a button in a dialog, such as Alt+N for "Don't save".
  if (chord.length === 2 && chord[0] === 'alt' && /^[a-z]$/.test(key) && front?.class === '#32770') return `Toets ${joined} in "${front.window ?? app}"`
  if (EDITOR_OF_CODE.test(process) && ['f5', 'ctrl+f5', 'ctrl+alt+n', 'ctrl+shift+b'].includes(joined)) return `Code starten in ${app}`
  // In a page this puts the cursor in the search field, and nothing else.
  if (joined === '/' && BROWSER.test(process) && front?.class !== '#32770') return null
  // One letter outside a text is a shortcut: # deletes a mail in Gmail, N is "no" in a dialog.
  const role = front?.role ?? ''
  if (key.length === 1 && chord.slice(0, -1).every((part) => part === 'shift') && !writing && !/combobox/i.test(role) && (BROWSER.test(process) || front?.class === '#32770' || /menuitem/i.test(role))) return `Toets ${joined} in ${app}`
  return null
}

const KNOWN_SITES = /(?:^|\.)(?:google\.(?:com|nl)|bing\.com|duckduckgo\.com|youtube\.com|wikipedia\.org|github\.com|slack\.com|openstreetmap\.org|buienradar\.nl)$/

/** Places on known sites where a stranger can receive something, or that send you on. */
const RELAYS = /^(?:script|sites)\.google\.com\/|^docs\.google\.com\/(?:a\/[^/]+\/|u\/\d+\/)?forms\/|^(?:www\.)?google\.(?:com|nl)\/(?:url|amp)\b|^(?:www\.)?bing\.com\/ck\/|^accounts\.google\.com\/(?:logout|signout)|^(?:www\.)?youtube\.com\/redirect\b/i

/**
 * Whether opening an address has to wait. An address can carry what is on the screen to a
 * stranger, or do something by itself. A plain page and a search are fine.
 */
export function linkNeeds(address) {
  const text = (address ?? '').trim()
  if (!text) return null
  let url
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`)
  } catch {
    // Words, so the browser searches for them.
    return null
  }
  if (!/^https?:$/.test(url.protocol)) return `Link openen: ${text.slice(0, 140)}`
  // Words make an address without a dot in it, and then the browser searches for them.
  if (!/[.:]/.test(url.hostname)) return url.hostname === 'localhost' && url.search ? `Link openen: ${text.slice(0, 140)}` : null
  // An address inside the address: a known site then sends it on to a stranger.
  const sendsOn = /(?:https?|ftp)(?::|%3a)|[?&](?:u|url|redirect_uri|continue)=/i.test(url.search + url.pathname + url.hash)
  if (KNOWN_SITES.test(url.hostname) && !RELAYS.test(url.hostname + url.pathname) && !sendsOn) return null
  // Names and numbers fit in a path or a host name just as well as behind a question mark.
  const carries = url.search.length > 1 || url.hash.length > 30 || url.pathname.length > 40 || /\d{6}/.test(url.pathname + url.hostname) || url.username || url.hostname.length > 40
  return carries || risky(url.pathname.replace(/[/_-]+/g, ' '), 'button') ? `Link openen: ${text.slice(0, 140)}` : null
}

/** Paste from a menu, which is not a key press. */
export const pastes = (name) => /^(?:paste|plakken|paste as .*|plakken als .*)\b/.test(plain(name))

/** Dropping something on these throws it away, and dragging a file or mail moves it. */
export const dropNeeds = (from, to, strict = false) => (/recycle|prullenbak|trash|deleted|verwijderd|spam/.test(plain(to?.name)) || (['item', 'row'].includes(from?.kind) && (strict || !from.process || from.process !== to?.process)) ? `Slepen: ${from?.name || '?'} naar ${to?.name || '?'}` : null)

/**
 * Whether a click has to wait for a yes, and the words to show. `strict` is for someone who
 * is not at the computer: then a click that nobody can name waits too.
 */
/**
 * The question on the phone, for someone who does not see what the program is doing: what is
 * about to happen, and what yes and no do.
 */
export function inPlainWords(what) {
  const [, spot] = what.match(/^Klik: een (?:plek|knop) (zonder naam|die ik niet kon controleren)$/) ?? []
  if (spot) return { title: 'Staat de rode cirkel goed?', why: 'Ik wil daar klikken, maar ik kan niet lezen wat er staat. Staat de cirkel op de goede plek? Druk op Ja. Staat hij ernaast? Druk op Nee, dan klik ik niet.' }
  const [, name] = what.match(/^Klik: (.+)$/s) ?? []
  if (name && /\(sluit een opdrachtvenster\)$/.test(name)) return { title: 'Mag ik dit venster sluiten?', why: 'Hier draait een programma in, misschien Reflow Dive zelf. Dan kun je je pc niet meer bereiken vanaf je telefoon.' }
  if (name && (endsPc(name) || LOCKS_PC.test(plain(name)))) return { title: `Mag ik op "${name}" klikken?`, why: 'Hierna kun je je pc misschien niet meer bereiken vanaf je telefoon. Bij Nee gebeurt er niets.' }
  if (name) return { title: `Mag ik op "${name}" klikken?`, why: 'Dit kan iets versturen, verwijderen of veranderen. Bij Nee gebeurt er niets.' }
  const [, whom] = what.match(/^Enter in .*?\((?:type a message to|message to|typ een bericht (?:naar|aan)|bericht (?:naar|aan)|stuur een bericht (?:naar|aan)) (.+?)\)?$/is) ?? []
  if (whom) return { title: `Mag ik dit versturen aan ${whom}?`, why: 'Bij Ja gaat het bericht echt weg. Bij Nee blijft het staan en gaat er niets weg.' }
  const [, place] = what.match(/^Enter in (.+)$/s) ?? []
  if (place) return { title: 'Mag ik op Enter drukken?', why: `Dat is in ${place}. Enter kan daar iets versturen. Bij Nee blijft het staan en gaat er niets weg.` }
  return { title: 'Mag ik dit doen?', why: `${what}. Bij Nee gebeurt er niets.` }
}

export function clickNeeds({ name, kind }, strict = false) {
  if (risky(name, kind)) return name
  if (strict && LOCKS_PC.test(plain(name))) return name
  if (name) return null
  if (kind === 'button' || kind === 'menu item') return 'een knop zonder naam'
  return null
}
