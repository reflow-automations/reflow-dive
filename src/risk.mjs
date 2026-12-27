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
  buy|pay|purchase|check ?out|(?:place|complete|submit|confirm|finali[sz]e)(?: (?:your|my|the|this))? (?:order|purchase|payment)|order (?:now|nu|and pay)|donate|transfer|withdraw|top ?up|upgrade (?:now|plan|to)|start (?:my |your |the )?(?:free )?trial|(?:place|submit|confirm) (?:a |your |my )?bid|bid now|add (?:funds|credits?|to (?:credit )?balance)|get it now|go premium
  payment|send money|geld (?:sturen|overmaken)|koop|kopen|betaal|betalen|betaling|betaalverplichting|afrekenen|bestel|bestellen|bestelling (?:plaatsen|afronden|bevestigen)|(?:plaats|bevestig|voltooi) (?:de |je |uw |mijn )?(?:bestelling|aankoop|betaling)|rond (?:de |je |uw |mijn )?(?:bestelling|aankoop|betaling) af|(?:aankoop|betaling) (?:voltooien|afronden|bevestigen)|plaats (?:een |je )?bod|bod (?:plaatsen|uitbrengen)|geld (?:storten|versturen)|order plaatsen|reken (?:nu |maar )?af|start (?:de |je |mijn )?(?:gratis )?proefperiode|proefperiode starten|(?:kies|neem|start) (?:dit |een |je )?abonnement|overboeking|doneer|doneren|overmaken|overboeken|overschrijving|opwaarderen|abonneren|upgraden
`
const MONEY = words(MONEY_WORDS)
/** These say it only as the whole name of a button: "Swap languages" and "Sell sheet" are something else. */
const WHOLE_MONEY = /^(?:sell|swap|invest|deposit|bid|verkopen|beleggen|storten|bieden)(?: (?:now|nu|direct|all|alles|max))?$|^sell [a-z]{3,4}$/
/** An amount, and a button that gets something for it. The price of a product alone is no such button. */
const AMOUNT = /[€$£]\s?\d|\d\s?[€$£]|\b(?:eur|euro|usd|gbp)\s?\d|\d\s?(?:eur|euro|usd|gbp)\b/
const GETS = /^(?:start|begin|kies|neem|get|choose|select|continue|doorgaan|verder|ga door|ga verder|bevestig|activeer|activate|unlock|ontgrendel|claim|join|word lid|lid worden|probeer|try|verleng|renew)\b/
/** "Veilig afrekenen", "Nu bestellen": what comes before the verb. */
const LEAD = /^(?:(?:nu|direct|veilig|meteen|snel|securely|safely) )+/
/** Whether a button or a link with these words pays or orders. The title of an article can begin with "Kopen". */
function pays(text, kind) {
  if (kind !== 'link') return WHOLE_MONEY.test(text) || (AMOUNT.test(text) && (GETS.test(text) || MONEY.test(text)))
  const bare = text.replace(LEAD, '')
  return MONEY.exec(bare)?.index === 0 && (bare.split(' ').length <= 6 || AMOUNT.test(text) || /^\S+ (?:nu|now|direct)\b/.test(bare))
}

/** Words on a button that sends, deletes, publishes, agrees to or runs something. */
const RISKY = words(`${MONEY_WORDS.trim()}
  send|submit|post|publish|unpublish|tweet|share|forward|invite|comment|add reply|post reply|reply all|broadcast|schedule send
  delete|remove|discard|erase|overwrite|replace(?: all)?|empty (?:trash|bin|recycle bin)|clear (?:all|history|data)|don't save|move to (?:trash|bin|recycle bin)|report spam|block
  subscribe|unsubscribe|book|reserve|(?:complete|finali[sz]e) (?:booking|reservation)|renew|confirm|approve|authori[sz]e|accept|agree|i agree|allow|grant|sign|sign and send|e-?sign|finish and send|apply changes|save changes and
  install|uninstall|reset|restore|format|log ?out|sign ?out|deactivate|disable|close account|cancel (?:subscription|plan|account|order)|leave (?:channel|group|team|meeting)|revoke|make public
  clear (?:this |the )?(?:chat|chats|messages|conversation)|exit (?:group|community)|leave (?:community|server|chat)|report (?:contact|group|chat|and block)|delete for everyone|chat (?:legen|leegmaken|wissen)|(?:groep|kanaal|team|community) (?:verlaten|rapporteren)|berichten wissen
  start stream(?:ing)?|go live|stream starten|ga live|live gaan|uitzending starten|end task|taak beeindigen
  merge|deploy|redeploy|promote(?: to production)?|sync changes|add extension|connect|update now|push|force push|commit(?: changes)?|release|rollback|run|run anyway|execute|start debugging|call|video call|start call|join call
  verzend(?:en)?|verstuur|versturen|stuur|sturen|doorsturen|plaats(?:en)?|publiceer|publiceren|depubliceren|deel|delen|reageren|reactie plaatsen|uitnodigen|allen beantwoorden|indienen|inzenden|insturen|aanbieden
  verwijder(?:en)?|wis|wissen|weggooien|leegmaken|prullenbak legen|naar (?:de )?prullenbak|verwerpen|overschrijven|vervangen|alles vervangen|niet opslaan|blokkeren|spam melden
  boek|boeken|boek nu|reserveer|reserveren|(?:boeking|reservering) voltooien|verleng|verlengen|word (?:nu )?lid|lid worden|bevestig|bevestigen|goedkeuren|autoriseren|accepteer|accepteren|akkoord|akkoord gaan|toestaan|onderteken|ondertekenen|tekenen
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
  if (!OPENS_ONLY.has(kind) && pays(text, kind)) return true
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

export const costsMoney = (name, kind = '') => !OPENS_ONLY.has(kind) && (MONEY.test(plain(name).slice(0, 80)) || (Boolean(kind) && pays(plain(name), kind)))

/**
 * With the bypass on, these are still asked. Money first of all: a name with money in it, an amount, or
 * any button on a page where somebody pays, because "Bevestigen" does not say what it is for. Then
 * commands in a terminal, and what can paste in one or close one: that can do anything at all.
 */
const COSTS = words(`${MONEY_WORDS.trim()}
  book|booking|book now|reserve|subscribe|subscription|start (?:my |your )?(?:free )?trial|bid|place bid|deposit|invest|sell|swap|trade|renew|go premium|upgrade|checkout|paypal|apple pay|google pay|ideal
  boek|boeken|boek nu|boeking|reserveer|reserveren|reservering|abonnement|abonneer|bieden|bod|storten|beleggen|verkoop|verkopen|proefperiode(?: starten)?|verlengen|incasso|overschrijven|tikkie|uitbetalen|terugbetalen|refund
`)
const PAY_PLACE = /\b(?:betaal\w*|betalen|betaling\w*|afrekenen|kassa|checkout|check out|payments?|pay|bestell(?:en|ing)|bestel|order(?: review| summary)?|winkel(?:wagen|mand)|cart|basket|overboek\w*|overschrijv\w*|bankieren|banking|bank|ing|rabobank|abn ?amro|bunq|knab|asn|sns|regiobank|triodos|n26|revolut|wise|paypal|stripe|mollie|adyen|klarna|tikkie|ideal|wero|coinbase|bitvavo|kraken|degiro|binance|etoro|robinhood|trade republic|trading|abonnement(?:en)?|abonneren|subscriptions?|subscribe|billing|facturering|premium|proefperiode|trial|rabo|boeking(?:en)?|booking(?!\.com)|purchases?|aankoop|donatie|donate)\b/
const PAY_BUTTON = /^(?:(?:nu |veilig )?(?:betaal|betalen|afrekenen|kopen)\b|koop nu|(?:plaats|bevestig) (?:je |de |uw )?bestelling|bestelling (?:plaatsen|bevestigen)|pay\b|buy now|(?:place|complete|finali[sz]e|confirm)(?: (?:your|my|the))? (?:order|purchase|payment)|confirm and pay)/
/** What can start something that nobody can look through, or end the program itself. */
const COMMAND = /^(?:Commando uitvoeren|Code starten|Stoppen wat er draait) in |^Starten: |\(kan een programma starten\)|opdrachtvenster|die ik niet kon controleren|^Rechtsklik\b/

/** On a page to pay on "Bevestigen" can be the payment itself, and "Doorgaan" the step to it. */
const LAST_STEP = /^(?:(?:ja|yes|ok|oke|nu)[ ,]+)*(?:bevestig\w*|confirm\w*|plaats\w*|place|voltooi\w*|complete|finish|afronden|rond .* af|verzend\w*|verstuur\w*|send|submit|indienen|ok|oke|okay|ja|yes|akkoord|accepteer|accepteren|accept|agree|(?:onder)?teken(?:en)?|sign(?! (?:in|up|out)\b)|goedkeuren|approve|autoriseren|authori[sz]e|activeer|activeren|activate|bestel\w*|order(?! (?:history|details|status))|verlengen|renew)\b/
const NEXT_STEP = /^(?:doorgaan|continue|verder|volgende|next|proceed|ga (?:door|verder)|start)\b/
/** Banks and shops for money, whatever their page is called. */
const PAY_HOST = /(?:^|\.)(?:paypal\.com|ideal\.nl|wero-wallet\.eu|mollie\.com|(?:checkout|buy|billing|invoice)\.stripe\.com|adyen\.com|klarna\.com|tikkie\.me|(?:pay|payments|wallet)\.google\.com|pay\.amazon\.\w+|rabobank\.nl|ing\.nl|abnamro\.nl|bunq\.com|knab\.nl|asnbank\.nl|snsbank\.nl|regiobank\.nl|triodos\.nl|revolut\.com|wise\.com|n26\.com|bitvavo\.com|coinbase\.com|kraken\.com|binance\.com|degiro\.\w+|etoro\.com|traderepublic\.com)$/
const PAY_PATH = /(?:^|[^a-z])(?:check-?out|cart|basket|winkel(?:wagen|mand)(?:je)?|afrekenen|kassa|betaal|betalen|betaling|payments?|pay|orders?|bestell(?:en|ing)|bestel|billing|subscribe|subscriptions?|abonnement(?:en)?|boek(?:en|ing)|booking|reserveren|donat(?:e|ie)|doneer|doneren|purchase|premium|upgrade)(?![a-z])/
/** What a page here is called was written by the user or by strangers: "Re: Order 1234" is a mail. */
const NO_SHOP = /^(?:mail|docs|calendar|drive|meet|keep|chat|contacts|translate|news)\.google\.com$|^outlook\.(?:live|office|office365|cloud\.microsoft)(?:\.com)?$|^(?:www\.|m\.)?youtube\.com$|^(?:www\.)?(?:google\.(?:com|nl)|bing\.com|duckduckgo\.com|github\.com|reddit\.com|linkedin\.com)$|(?:^|\.)wikipedia\.org$|^web\.whatsapp\.com$|^app\.slack\.com$|^app\.clickup\.com$|^(?:docs|help|support|developers?)\./
const REALLY = /(?:^|[^a-z])(?:check-?out|billing|payments?|premium|paid_memberships|subscribe|purchase|upgrade|sponsors)(?![a-z])/
/** What the address says: 'pay', 'no', 'maybe' for any other page, or null when it is not to be seen. */
export function payAddress(address) {
  const [, host = '', path = ''] = (address ?? '').toLowerCase().replace(/^https?:\/\//, '').match(/^([a-z0-9.-]+\.[a-z]{2,})(?::\d+)?([/?#].*)?$/) ?? []
  if (!host) return null
  if (PAY_HOST.test(host)) return 'pay'
  const place = path.split('?')[0]
  if (NO_SHOP.test(host)) return REALLY.test(place) && !/^(?:docs|help|support|developers?)\./.test(host) ? 'pay' : 'no'
  return PAY_PATH.test(place.replace(/\/(?:q|s|search|zoeken)\/.*/, '')) || PAY_PATH.test(host) ? 'pay' : 'maybe'
}
/** Somebody pays here. By its title a page only counts when the address does not say otherwise. */
export const onPayPage = (where) => {
  if (!BROWSER.test(where?.process ?? '')) return false
  const says = payAddress(where.address)
  return says === 'pay' || (says !== 'no' && PAY_PLACE.test(plain(where.window)))
}
/** Whether it can matter on which page this button is, so whether the address is worth a look. */
export const mayPay = ({ name, kind = '' }) => !OPENS_ONLY.has(kind) && kind !== 'field' && kind !== 'header' && (LAST_STEP.test(plain(name)) || NEXT_STEP.test(plain(name)))
/** The buttons of a page that pay by themselves. "Abonneren" on YouTube is none. */
export const hasPayButton = (names, where) => payAddress(where?.address) !== 'no' && names.some(({ name, kind }) => (kind === 'button' && costsMoney(name, kind)) || (['button', 'link'].includes(kind) && PAY_BUTTON.test(plain(name))))
/** The last button of an order. Enter in a field of the same form does the same. */
export const hasLastButton = (names, where) => payAddress(where?.address) !== 'no' && names.some(({ name, kind }) => kind === 'button' && PAY_BUTTON.test(plain(name)))
/** 'last' for a button that can be the payment, 'next' for one that goes on to it, or null. `where` is its window. */
export function payStep({ name, kind = '' }, where) {
  if (OPENS_ONLY.has(kind) || kind === 'field' || kind === 'header' || !onPayPage(where)) return null
  const text = plain(name)
  if (/\bcookies?\b/.test(text) || /^(?:alles|alle) (?:accepteren|toestaan)$|^(?:accept|allow) all$/.test(text)) return null
  if (LAST_STEP.test(text) && text.length <= 80) return 'last'
  // "Volgende" is on every page with a list. So there the address has to say it, when there is one.
  return kind !== 'link' && NEXT_STEP.test(text) && text.length <= 80 && payAddress(where.address) !== 'maybe' ? 'next' : null
}

/** `parts`: everything that is at the spot of the click, and not only what the question names. */
export function asksAnyway(ask, front = null, names = [], parts = []) {
  if (COMMAND.test(ask) || (/^(?:Klik:|Enter op|Spatie op) /.test(ask) && RUNS.test(plain(ask)))) return true
  if ([ask, ...parts].map(plain).some((text) => COSTS.test(text) || AMOUNT.test(text) || WHOLE_MONEY.test(text))) return true
  // What a program of its own, such as a folder or a chat, says is no page to pay on.
  if (front && !BROWSER.test(front.process ?? '')) return false
  // Nobody knows what is in front, so nobody knows that it is no such page.
  if (!front) return true
  return onPayPage(front) || hasPayButton(names, front)
}

/** Why a command cannot be shown as it is, so that a yes to it would mean something else. Null when it can. */
export function badCommand(line) {
  if (!line) return 'there is no command'
  if (line.length > 400) return 'the command is longer than 400 characters, which he cannot look through. Do it in parts'
  // A line break runs what is before it. Invisible characters make it look like something else.
  if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}]|[^\S ]/u.test(line)) return 'the command has a line break, a tab or an invisible character in it. Give one line'
  if (/ {3,}/.test(line)) return 'the command has a row of spaces in it, which can hide the end of it'
  // Signs that take room and show nothing, or that change the one before them.
  if (/[\p{Default_Ignorable_Code_Point}\p{Cn}\u2800]/u.test(line) || /\p{M}/u.test(line.normalize('NFC'))) return 'the command has a character in it that cannot be seen. Give one line of ordinary text'
  // Nobody can judge a row of letters like that, and it does not fit on the screen.
  if (/\S{90,}/.test(line)) return 'the command has a piece of 90 characters or more without a space, which he cannot judge'
  return null
}
/** The line of a terminal that waits, with nothing on it: "PS C:\\Users\\jan>", "C:\\>", "jan@pc:~$". */
const WINDOWS_PROMPT = /^(?:\([^)]*\) ?)?(?:PS (?:[a-z]+:|\\\\|~|\/)[^>|&]*|[a-z]:\\[^>|&"]*)>$/i
/** Nothing, a folder, "bash-5.1", or somebody at a computer with a folder. "Downloading 45%" is none of those. */
const UNIX_PROMPT = /^(?:\([^)]*\) ?)?(?:|(?:~|\.{0,2}\/)[^\s$#%>|&]*|(?:ba|z|da|k)?sh-[\d.]+|\[?[\w.-]+@[\w.-]+(?:[: ] ?(?:~|\/|[a-z_])[^$#%>|&\]]*)?\]?) ?[$#%]$/i
const FANCY_PROMPT = /^[^$#%>|&"❯λ➜]{0,120}[❯λ➜]$/
export const atPrompt = (line) => !/\?|\([jy]\/n\)|^[^@]*\d%$/i.test((line ?? '').trim()) && [WINDOWS_PROMPT, UNIX_PROMPT, FANCY_PROMPT].some((one) => one.test((line ?? '').trim()))
/** Commands that wipe, stop or change something, or that run what comes from the internet. */
export const harshCommand = (line) => /\b(?:rm|rmdir|rd|del|erase|remove-\w+|clear-(?:content|disk|recyclebin)|format(?:-volume)?|diskpart|cipher|move-item|mv|ren|set-(?:content|itemproperty|executionpolicy|mppreference)|reg|regedit|sc|bcdedit|takeown|icacls|chmod|chown|dd|mkfs\S*|shutdown|restart-computer|stop-(?:computer|process|service)|taskkill|kill|net (?:user|localgroup)|schtasks|vssadmin|iex|invoke-expression|iwr|irm|invoke-(?:webrequest|restmethod)|curl|wget|certutil|bitsadmin|mshta|start-process|encodedcommand|git (?:reset|clean|push|checkout|restore)|drop|truncate|delete|uninstall|prune|sudo|runas)\b|(?:^|\s)-(?:enc|e|ec)\s|[^2&]>\s*\S|\|\s*(?:sh|bash|cmd|powershell|pwsh)\b/i.test(line)

const CHAT = /^(?:slack|discord|teams|ms-teams|whatsapp(?:\.root)?|telegram|signal|messenger|claude|chatgpt|skype|zoom|element|mattermost|beeper|rocketchat|viber|line)$/i
export const BROWSER = /^(?:chrome|msedge|firefox|brave|opera|opera_gx|vivaldi|arc|zen|thorium|chromium|msedgewebview2)$/i
const EDITOR_OF_CODE = /^(?:code|code - insiders|cursor|windsurf|antigravity(?: ide)?|vscodium|kiro|trae|void|positron|zed|devenv|sublime_text|idea64|pycharm64|webstorm64|phpstorm64|goland64|clion64|rider64|rubymine64|datagrip64|rustrover64|studio64|fleet|pythonw?|spyder|rstudio|matlab)$/i
/** A page in which cells with code run. A title is enough: it only makes the program ask. */
const NOTEBOOK = /\b(?:jupyter\w*|colab\w*|kaggle|databricks)\b/i
export const runsCode = (where) => EDITOR_OF_CODE.test(where?.process ?? '') || (BROWSER.test(where?.process ?? '') && NOTEBOOK.test(where.window ?? ''))
/** Keys that start code in one of those, or run the piece that is selected. */
const STARTS_CODE = /^(?:(?:ctrl\+)?(?:shift\+)?f5|(?:ctrl|alt|shift|ctrl\+shift|ctrl\+alt)\+(?:enter|return)|ctrl\+alt\+n|ctrl\+shift\+b|(?:ctrl\+)?shift\+f(?:9|10))$/
/** The text of a file itself, where Enter is only a new line. */
const DOCUMENT = /\beditor\b|^(?:untitled|naamloos)\b|^[^,]{1,120}\.\w{1,10}(?:,|$)/
/** The one box for files and for commands: with ">" in front it runs a command. */
const FILE_OR_COMMAND = /\bby name\b|\bop naam\b|\bappend\b|\bcommands?\b|\bopdracht/
/** What Enter does in a program for code, outside the text of a file. Null when it only goes to something. */
function enterInCode(front, label, app) {
  if (DOCUMENT.test(label) || /\b(?:file name|bestandsnaam|new name|nieuwe naam)\b/.test(label)) return null
  if (FILE_OR_COMMAND.test(label)) return front.value && !/^\s*(?:[>?]|(?:task|debug|term|ext) )/i.test(front.value) ? null : `Code starten in ${app}`
  if (/^(?:find|zoek(?:en)?|search|replace|vervangen?|filter)\b/.test(label)) return null
  return !front.role || !label || /\b(?:run|task|debug|start|execute|uitvoeren|taak|terminal)\b/.test(label) ? `Code starten in ${app}` : `Enter in ${app} (${front.label.slice(0, 50)})`
}
/** Whether pressing this in a program for code starts code. A file called run.py only opens. */
export function startsCode({ name, kind = '' }, where) {
  const text = plain(name)
  // A terminal in the list is called after what goes on in it, and a click only shows it.
  if (!runsCode(where) || /^terminal \d+ /.test(text) || ['field', 'tab', 'header'].includes(kind) || /^\S+\.\w{1,8}\b/.test(text)) return false
  // The menu with that name only opens.
  if (/^(?:run|terminal|uitvoeren)$/.test(text) && kind === 'menu item') return false
  if (/^(?:npm|yarn|pnpm|shell|gulp|grunt|make|cargo|tsc|python|gradle|docker)(?: task)?: \S/.test(text)) return true
  if (OPENS_ONLY.has(kind)) return /^(?:[a-z .]{2,24}: )?(?:(?:re)?(?:run|debug)|execute|start (?:debugging|without)|uitvoeren) \S/.test(text) || /^[a-z .]{2,24}: .*\b(?:run|debug|execute|uitvoeren)\b/.test(text) || /\S uitvoeren$/.test(text)
  return /^(?:re)?(?:run|start|launch|execute|debug|evaluate|voer|uitvoeren|starten)\b/.test(text) || /^[a-z .]{2,24}: .*\b(?:run|debug|execute|uitvoeren)\b/.test(text) || /\S (?:uitvoeren|starten)$/.test(text)
}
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
    return risky(front.label, kind) || payStep({ name: front.label, kind }, front) ? `${key} op ${front.label}` : null
  }
  // Space in a text is only a space.
  if (key !== 'Enter') return null
  if (ADDRESS.test(label)) return linkNeeds(front.value)
  // Saving is only a file here. Opening one in a browser gives it to the page.
  if (front.class === '#32770' && /^(?:file name|bestandsnaam)/.test(label)) return BROWSER.test(front.process ?? '') && !/opslaan|save/i.test(front.window ?? '') ? `Bestand naar de webpagina: ${front.value || '?'}` : null
  if (EDITOR_OF_CODE.test(front.process ?? '')) return enterInCode(front, label, app)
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
  if (runsCode(front) && (STARTS_CODE.test(joined) || (/^sublime/i.test(process) && joined === 'ctrl+b')) && !(BROWSER.test(process) && /f\d+$/.test(joined))) return `Code starten in ${app}`
  if (/^blender$/i.test(process) && joined === 'alt+p') return `Code starten in ${app}`
  if (['enter', 'return'].includes(key)) {
    if (chord.length === 1) return enterDoes(front)
    // Shift+Enter is a new line in a chat. With Ctrl or Alt it sends.
    return joined.startsWith('shift+') && chord.length === 2 && writing ? null : `Toets ${joined} in ${app}`
  }
  if (joined === 'space') return enterDoes(front, 'Spatie')
  if (joined === 'alt+s' || joined === 'ctrl+shift+s' && /^outlook|^olk/i.test(process)) return `Toets ${joined} in ${app}`
  if (joined === 'ctrl+d' && /^(?:explorer|outlook|olk|thunderbird)$/i.test(process)) return `Verwijderen in ${app}`
  // In a folder this takes back the last thing done with a file, also what the user did himself.
  if (['ctrl+z', 'ctrl+y'].includes(joined) && /^explorer$/i.test(process) && !writing) return `${joined === 'ctrl+z' ? 'Ongedaan maken' : 'Opnieuw doen'} in een map (${joined})`
  // The letter of a button in a dialog, such as Alt+N for "Don't save".
  if (chord.length === 2 && chord[0] === 'alt' && /^[a-z]$/.test(key) && front?.class === '#32770') return `Toets ${joined} in "${front.window ?? app}"`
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
  const [, command] = what.match(/^Commando uitvoeren in .*?: (.+)$/s) ?? []
  if (command) return { title: 'Mag ik dit commando uitvoeren?', label: 'Commando', why: `${harshCommand(command) ? 'Let op: dit kan iets wissen of veranderen. ' : ''}Lees het eerst. Bij Nee gebeurt er niets.` }
  if (/^Code starten in /.test(what)) return { title: 'Mag ik code starten?', why: `${what}. Dat kan van alles doen op je pc. Bij Nee gebeurt er niets.` }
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
