/**
 * Dutch: the words for yes, stop and go on, and what the bar says. The English words keep
 * working next to them, because people mix the two.
 */

import { WINDOWS } from './windows.mjs'

/** nl or en. Speech is recognised in this language. English app names in Dutch are fine. */
export const LANGUAGE = process.env.CLAUDE_DIVE_LANGUAGE ?? (WINDOWS ? 'nl' : 'en')
export const DUTCH = LANGUAGE === 'nl'

/** Picks the text for the language in use. */
export const t = (english, dutch) => (DUTCH ? dutch : english)

const words = (text) => (DUTCH ? text.split(' ') : [])

/** "Oké" and "oke" are the same word. */
export const unaccented = (text) => text.normalize('NFD').replace(/\p{M}/gu, '')

// Every word of an approval has to be on one of these lists, so "ja maar verander de datum",
// "nee", "niet doen" and "stuur het naar Bob" are not approvals.
export const APPROVING = words('ja jep jawel jazeker akkoord bevestig bevestigd bevestigen goedgekeurd verstuur versturen verzend verzenden stuur accepteer accepteren')
// Not "top": one letter away from "stop". Not "mooi", "best" or "klopt": remarks.
export const SOFT = words('oke prima goed zeker perfect tuurlijk natuurlijk graag absoluut')
export const FILLER = words('ik je jij u we kan kun mag wil wel dan nu en dus even gewoon het dat dit die de wat hem haar getypt typte zei tekst bericht voor mij me uh eh uhm nou hoor druk op is alles ziet eruit klinkt om te toestemming gang alsjeblieft precies klopt weten yes verwijder verwijderen wis wissen weggooien sluit af afsluiten klik betaal betalen ga door verder')

/**
 * "Doe maar" is a yes, but "ja, maar" is the start of an objection that was cut off. So
 * "maar" only counts right after a verb.
 */
export const withoutMaar = (text) =>
  DUTCH ? text.replace(/\b(doe|druk|accepteer|accepteren|stuur|verstuur|versturen|verzend|verzenden|bevestig|ga|verwijder|verwijderen|wis|wissen|weggooien|sluit|klik|betaal)((?: (?:het bericht|dat bericht|de tekst|die tekst|het|dat|hem|ze|die))?) maar\b(?! (?:niet|eerst|wel))/g, '$1$2') : text

export const goesAhead = (text) => DUTCH && /^(?:(?:ja|yes|oke|nou|gewoon|dan|nu|hoor|graag|prima|is goed) )*(?:doe(?: (?:het|dat|die))?|ga je gang|(?:dat )?is (?:goed|prima|oke))(?: (?:nu|even|dan))*$/.test(text)

/**
 * It begins as a yes, and one word of it is not known. Then it is no yes and no no either: the
 * question stays, and he is asked to say it again.
 */
export const nearlyYes = (text) => /^(?:ja|jawel|jep|yes|oke|prima|graag)\b/.test(calm(text)) && !/\b(?:maar|niet|geen|eerst|alleen|wacht|nee|anders|liever|behalve|want|en dan|en)\b/.test(calm(text)) && calm(text).split(' ').length <= 6

/** "Klik op OK": then OK is what he wants, and there is nothing to ask. */
export function tellsToPress(text, name) {
  const said = calm(text)
  const wanted = /^(?:ok|oke|okay)$/.test(calm(name)) ? 'ok|oke|okay' : /^(?:ja|yes)$/.test(calm(name)) ? 'ja|yes' : null
  return Boolean(wanted) && !/\b(?:niet|geen|nooit|not)\b/.test(said) && new RegExp(`\\b(?:klik|druk|tik|kies|click|press)(?: \\S+){0,3} (?:${wanted})\\b`).test(said)
}

/** "Is het goed" is a question, also when the question mark was not heard. */
export const asks = (first) => DUTCH && ['is', 'mag', 'kan', 'kun', 'zal', 'wil', 'klinkt', 'ziet', 'wat'].includes(first)

/** A plain no to something that is waiting. "Nou ja" is not a yes either. */
const NO = /^(?:(?:oh|o|ho|oke|ok|nou|ja)[ ,]+)*(?:nee|neen|no|nope|toch niet|liever niet|niet doen|maar niet|doe (?:het|dat|maar)? ?(?:maar )?niet|niet (?:versturen|verzenden|verwijderen|wissen|klikken|betalen)|don'?t|do not|cancel|annuleer|annuleren|laat maar)\b/
export const calm = (text) => unaccented(text).toLowerCase().replace(/[.!]/g, ' ').replace(/\s+/g, ' ').trim()
export const meansNo = (text) => NO.test(calm(text))

/** Nothing but a no. "Nee, klik op annuleren" also holds a new command. */
const POLITE = /^(?:(?:dank je(?: wel)?|dankjewel|bedankt|doen|hoor|joh|toch|maar|nu|even|dat|dit|het|niet|nog|sorry|alsjeblieft|please|thanks?|thank you|send it|do it|do that)(?:[ ,]+|$))*$/
export function onlyNo(text) {
  let rest = calm(text)
  while (NO.test(rest)) rest = rest.replace(NO, '').replace(/^[ ,]+/, '')
  return POLITE.test(rest)
}

/**
 * "Nee, die andere", "niet die", "ik bedoel Berry": what runs now is the wrong thing. Said while
 * a job runs, it breaks that job off at once. Only at the start of a sentence.
 */
const BEFORE = String.raw`(?:(?:oh|o|oke|ok|okay|sorry|nou|ja|he|hey|hee|claude|wacht|stop|ho)[ ,]+)*`
const WRONG = String.raw`(?:nee|neen|nope|no|fout|wrong|(?:die |dat |deze )?niet|niet (?:die|dat|deze|dit|zo|daar|hier)|dat (?:bedoel|bedoelde) ik niet|(?:dat|die|dit) is (?:niet goed|fout|verkeerd|de verkeerde|niet de goede)|(?:de )?verkeerde?(?: \w+)?|toch niet|not that(?: one)?)`
const MEANT = String.raw`(?:ik bedoel(?:de)?|i mean(?:t)?|niet \S+(?: \S+){0,3} maar)`
const CORRECTS = new RegExp(String.raw`^${BEFORE}(?:${WRONG}(?=$|[ ,])|${MEANT}(?= \S))`)
const OTHER_ONE = /^(?:(?:oh|o|sorry|ja|claude)[ ,]+)*(?:nee )?(?:die|dat|de|het|the) (?:andere|ander|other(?: one)?)$/
// "Stop de muziek" and "wacht tot hij klaar is" are commands. "Stop, niet versturen" is not.
const HOLD = /^(?:(?:oh|o|oke|ok|sorry|nou|claude)[ ,]+)*(?:stop|wacht|wait|ho)(?:,| (?:niet|met|nee|ik bedoel|not|no)\b)/
const ONLY_WRONG = new RegExp(String.raw`^${BEFORE}(?:${WRONG}[ ,]*)+(?:(?:hoor|joh|toch|sorry|he)[ ,]*)*$`)
export const corrects = (text) => DUTCH && !text.includes('?') && [CORRECTS, OTHER_ONE, HOLD].some((pattern) => pattern.test(calm(text)))
/** It is wrong, and nothing about what it should have been. */
export const onlyWrong = (text) => onlyNo(text) || ONLY_WRONG.test(calm(text))

/**
 * The bypass, only as a whole sentence: 'on', 'off', 'which', or null. The speech model writes the word
 * in many ways.
 */
const BYPASS = String.raw`(?:de |het |je |mijn |die )?(?:b[iy]e?[ -]?pas{1,2}|bij[ -]?pas{1,2}|bai[ -]?pas{1,2}|bye[ -]?pas{1,2})(?:[ -]?(?:modus|mode|stand|functie|permissions?))?`
const SET = String.raw`(?:(?:oke|ok|claude|hey|he|en|nou|zeg|kun je|kan je|wil je|mag je)[ ,]+)*(?:(?:zet|doe|schakel|gooi|turn)(?: (?:maar|even|nu|weer))* )?`
const SOFTLY = String.raw`(?: (?:maar|even|nu|weer|graag|alsjeblieft|zetten|doen))*`
const BYPASS_ON = new RegExp(String.raw`^(?:${SET}${BYPASS}${SOFTLY} (?:aan(?:zetten|schakelen)?|inschakelen|on)${SOFTLY}|(?:(?:oke|ok|claude|en|nou)[ ,]+)*schakel (?:maar |even |nu )*${BYPASS}${SOFTLY} in${SOFTLY}|(?:oke |ok |claude )*(?:vraag|je hoeft)(?: (?:maar|nu|even))* niet meer (?:om|voor|naar) (?:mijn )?(?:toestemming|een ja)(?: te vragen)?|(?:oke |ok |claude )*doe (?:maar )?alles zonder (?:te vragen|toestemming))$`)
const BYPASS_OFF = new RegExp(String.raw`^(?:${SET}${BYPASS}${SOFTLY} (?:uit|af|off|stoppen)(?:zetten|schakelen)?${SOFTLY}|(?:oke |ok |claude )*vraag (?:maar |nu |voortaan )*weer (?:eerst|(?:eerst )?om (?:mijn )?toestemming)(?: eerst)?)$`)
/** Off is wide, because it is always safe: any short sentence about it with a word for less in it. */
const LESS = /\b(?:uit|uitdoen|uitgezet|uitzetten|uitschakelen|af|eraf|afzetten|weg|weghalen|off|stop|stoppen|stopt|geen|niet|zonder|verwijder|beeindig|annuleer|klaar met)\b/
const NAMES_BYPASS = new RegExp(String.raw`(?:^| )(?:b[iy]e?-?pas{1,2}|bij-?pas{1,2}|(?:de|die) bij pas{1,2}|by pas{1,2}|bai[ -]?pas{1,2}|bye[ -]pas{1,2})(?:modus|en)?(?= |$)`)
/** Then the word is part of a text, or of something to look for. */
const ABOUT_BYPASS = /\b(?:typ|type|schrijf|stuur|mail|app|zoek|google|vertel|zeg (?:tegen|dat)|open|lees|operatie|waarom|hoe|wat)\b/
const BYPASS_WHICH = new RegExp(String.raw`^(?:staat )?${BYPASS}(?: (?:aan|uit|aan of uit|nog aan|nu aan))?$`)
/** "Stop, bypass uit!" ends the job as well. "Stop de bypass" is only about the bypass. */
export const stopsToo = (text) => /^(?:(?:oke|ok|nee|claude|hey|ho)[ ,]+)*(?:stop|wacht|ho)(?: ?[,!.]| (?:de )?b\S+ (?:uit|af)\b)/.test(unaccented(text).toLowerCase().trim())
export function bypassWord(text) {
  if (!DUTCH) return null
  const said = calm(text).replace(/ ?[?!,]+ ?/g, ' ').trim()
  if (BYPASS_OFF.test(said)) return 'off'
  if (/^(?:staat|is) /.test(said) && BYPASS_WHICH.test(said.replace(/^is /, 'staat '))) return 'which'
  if (NAMES_BYPASS.test(said) && LESS.test(said) && !ABOUT_BYPASS.test(said) && said.split(' ').length <= 9) return 'off'
  if (/\?\s*$/.test(text) || /^staat /.test(said) || new RegExp(`^${BYPASS}$`).test(said)) return BYPASS_WHICH.test(said) ? 'which' : null
  return BYPASS_ON.test(said) ? 'on' : null
}

/** "Telefoon aan", "koppel mijn telefoon", "telefoon uit": 'aan', 'koppel', 'uit' or null. Whole sentences only. */
const PHONE = String.raw`(?:de |mijn |een |m'n )?(?:nieuwe |andere )?telefoon(?:hulp|functie|pagina)?`
const PLEASE = String.raw`(?:(?:oke|ok|claude|hey|he|en|kun je|kan je|kan jij|kun jij|wil je|ik wil|help me|help|met)[ ,]+)*`
export function phoneWord(text) {
  if (!DUTCH) return null
  const said = calm(text).replace(/ ?[?!,]+ ?/g, ' ').trim()
  const is = (pattern) => new RegExp(`^${PLEASE}(?:${pattern})(?: (?:maar|even|nu|graag|alsjeblieft))*$`).test(said)
  if (is(`(?:zet |doe )?${PHONE} (?:maar |weer |even )*uit(?:zetten)?`)) return 'uit'
  if (is(`(?:koppel|verbind) ${PHONE}|${PHONE} (?:koppel|koppelen|verbinden|instellen|gebruiken)|telefoonhulp|(?:help |hulp )(?:me )?(?:met |bij )${PHONE}|hoe (?:werkt|gaat|doe ik) (?:het|dit|dat) (?:op|met) ${PHONE}|hoe (?:koppel|verbind|gebruik) ik ${PHONE}`)) return 'koppel'
  return is(`(?:zet |doe )?${PHONE} (?:maar |weer |even )*aan(?:zetten)?`) ? 'aan' : null
}

/** About the program itself: 'again' to start afresh, 'quit' to close it, or null. Whole sentences only. */
const ITSELF = String.raw`(?:jezelf|je zelf|reflow dive|reflow ?dive|dive|dit programma|de app)`
export function aboutItself(text) {
  if (!DUTCH) return null
  const said = calm(text).replace(/ ?[?!,]+ ?/g, ' ').trim()
  const is = (pattern) => new RegExp(`^${PLEASE}(?:${pattern})(?: (?:maar|even|nu|graag|alsjeblieft))*$`).test(said)
  if (is(`(?:start|starten) (?:jij )?${ITSELF} (?:even |maar |nu )*(?:opnieuw|weer)(?: op)?|(?:jij )?${ITSELF} (?:even |maar )*(?:opnieuw (?:op)?starten|herstarten)|herstart ${ITSELF}`)) return 'again'
  return is(`sluit (?:jij )?${ITSELF} (?:even |maar |nu )*af|(?:jij )?${ITSELF} (?:even |maar )*afsluiten`) ? 'quit' : null
}

/**
 * "Oké, stop maar met de puzzel. Ik zie al dat het lukt": a stop while something runs, with more words
 * around it. Not when a next command comes with it: that one goes to Claude, and breaks the job off too.
 */
const STOPS_IT = new RegExp(String.raw`^${BEFORE}(?:nee[ ,]+)?(?:je (?:mag|kunt|kan) )?(?:nu |maar |even )*(?:stop|stoppen|kap|hou op|houd op|ophouden)(?: (?:nu|maar|even|nou|gewoon|toch))* (?:(?:er|daar|hier)(?: (?:maar|nu|even))? ?mee|met)\b(?!.*\b(?:en|dan) (?!stop)(?:open|klik|ga|typ|doe|zet|maak|zoek|stuur|sluit|pak|neem)\b)`)
/** "Ja, stop maar, ik ben tevreden": a whole stop first, and then a remark with no command in it. */
const STOP_FIRST = /^(?:(?:ja|oke|ok|nee|nou|claude|prima|goed)[ ,.!]+)*stop(?: (?:maar|nu|even|er maar mee))*\s*[,.!]\s*(.+)$/
const HAS_COMMAND = /\b(?:open|klik|typ|zet|maak|zoek|stuur|sluit|ga|doe|pak|druk|verwijder|teken|begin|probeer|neem|geef|schrijf|kijk|niet|met|tot)\b/
/** Only a rest that says it is enough is a remark. Anything else is a correction, and that breaks off just as fast. */
const ENOUGH = /^(?:ik (?:ben|zie|heb)|(?:het|dit|dat|zo) is|dank|bedankt|mooi|prima|top|goed|laat maar)\b/
const MORE_THAN_THAT = /\b(?:ander\w*|verkeerd\w*|fout|moet|bedoel\w*|eerst|liever|volgende|maar (?!zo|even))\b/
export const stopsJob = (text) => DUTCH && !/\?\s*$/.test(text) && (STOPS_IT.test(calm(text)) || stopsWithRemark(text))
function stopsWithRemark(text) {
  const rest = unaccented(text).toLowerCase().trim().match(STOP_FIRST)?.[1]
  return Boolean(rest) && ENOUGH.test(rest) && !HAS_COMMAND.test(rest) && !MORE_THAN_THAT.test(rest)
}

/** "Oke, duidelijk", "ehm": words that ask for nothing. Every one of them has to be on the list. */
const REMARK = /^(?:(?:oke?|okay|oh|o|ah|nou|top|mooi|netjes|nice|duidelijk|begrepen|helder|snap ik|goed punt|e+h*m*|u+h+m*|h+m+)(?:[ ,]+|$))+$/
export const isRemark = (text) => DUTCH && !text.includes('?') && REMARK.test(calm(text).replace(/…/g, ''))

/** "Dat ging fout": keep the last command, to learn from it. */
export const reports = (text) => DUTCH && /^(?:(?:oh|o|oke|nou|nee|he|ja|claude)[ ,]+)*(?:(?:dat|dit|die) (?:ging|gaat|liep|deed je) (?:nu )?(?:helemaal |weer )?(?:fout|mis|verkeerd|niet goed)|meld (?:een |deze )?fout)(?: (?:hoor|joh|nu|weer))*$/.test(calm(text))

/** A command that waits for a text. What is said after it is that text, also when it is "nee". */
const NO_TEXT_YET = /^(?:(?:oke|ok|claude|en|dan|nu|even)[ ,]+)*(?:(?:typ|type|schrijf|dicteer)(?: (?:maar|even|dit|het volgende|neer|terug))*(?: (?:in|aan|naar|bij) (?!het (?:engels|nederlands|duits)\b)[^,]{1,40})?|(?:antwoord|stuur|zeg)(?: (?:maar|even|het volgende|terug))*(?: (?:in|aan|naar|bij) [^,]{1,40})?|zet(?: (?:maar|even|het volgende))* neer|zet(?: (?:even|het volgende))* in [^,]{1,40})$/
/** "Stuur Berry een berichtje", "stuur een mail aan Jan": the message itself is still to come. */
const MESSAGE = "(?:een |n |'n )?(?:berichtje|bericht|appje|app|mailtje|mail)"
const TO_SOMEBODY = new RegExp(`^(?:(?:oke|ok|claude|en|dan|nu|kun je|kan je|wil je)[ ,]+)*(?:(?:stuur|app|mail|schrijf|geef) (?!maar\\b|het\\b|dat\\b|dit\\b|die\\b|deze\\b|een\\b)\\S+(?: \\S+)? ${MESSAGE}|(?:stuur|schrijf|maak) ${MESSAGE} (?:naar|aan|voor) \\S+(?: \\S+)?|\\S+(?: \\S+)? ${MESSAGE} (?:sturen|schrijven))(?: (?:terug|even))?$`)
/** With only a name behind it, that name has to look like one: "mail openen" is a whole command. */
const NAMED = /^(?:(?:[Oo]k[eé]?|[Cc]laude|[Ee]n|[Kk]un je|[Ww]il je)[ ,]+)*(?:[Ss]tuur|[Aa]pp|[Mm]ail|[Vv]ertel|[Zz]eg tegen|[Aa]ntwoord)(?: \p{Lu}\S*){1,2}$/u
export const waitsForText = (command) => NO_TEXT_YET.test(calm(command)) || TO_SOMEBODY.test(calm(command)) || NAMED.test(command.replace(/[.!…]+\s*$/, ''))

/**
 * A sentence that is clearly not finished, so a pause in it is only a breath: "stuur Berry een
 * berichtje", "ga naar", "open Slack en". Words such as "aan" and "door" can end a whole one:
 * "zet het geluid aan".
 */
const LOOSE_END = /(?:^| )(?:en|en dan|de|(?<!nog |scherm |nummer )een|naar|met|van|of|want|omdat|als|(?<!het )om|te|mijn|om te|(?:op|in|naar|bij|aan|van|met|voor|uit|over) het|(?:klik|druk) op|and|and then|to|the|with|of)$/
const WHOLE = /^(?:\S+ ){0,2}(?:doe|wis|open|pak|sluit|klik op|bewaar|kopieer|herhaal|lees|stuur|verstuur|verwijder|wat is|wie is) (?:dat|die|dit)$/
export function halfSentence(text) {
  if (!DUTCH || /[?!]\s*$/.test(text)) return false
  const said = calm(text).replace(/,/g, '').replace(/\s*…$/, '')
  if (!said || WHOLE.test(said) || /^(?:stuur|verstuur|zeg)(?: (?:maar|even|nu|het|dat|dit|dan))*$/.test(said)) return false
  if (LOOSE_END.test(said)) return true
  // "Stuur Berry dat", but not "doe dat".
  if (/ dat$/.test(said) && said.split(' ').length > 2) return true
  return waitsForText(text)
}

export const GOING = words('door doorgaan verder hervat hervatten vervolg')
export const AROUND_GO = words('ga je kan kun mag maar met weer nu oke ja claude ik zei alsjeblieft gewoon even het dan en')

const DUTCH_STOP =
  /^(?:(?:ok|oke|okay|nee|claude|nou|even|ja|ho|he|hey|hee|oh|o)[\s,.!]+)*(?:stop|stoppen|pauze|pauzeer|pauzeren|wacht|wachten|ho|hou(?:d)?(?: er)?(?: maar)?(?: mee)? op|ophouden|annuleer|annuleren|laat maar|vergeet het|genoeg)(?:\s+(?:even|eens|maar|nu|daarmee|ermee|dat|dit|het|hier|mee|alsjeblieft|een momentje|een moment|een seconde|claude|hoor|joh|nou|meteen|direct|alles|effe|ff|zitten))*(?:[\s,.!?]+(?:stop|stoppen|pauze|pauzeer|pauzeren|wacht|wachten|ho|hou(?:d)?(?: er)?(?: maar)?(?: mee)? op|ophouden|annuleer|annuleren|laat maar|vergeet het|genoeg)(?:\s+(?:even|eens|maar|nu|daarmee|ermee|dat|dit|het|hier|mee|alsjeblieft|een momentje|een moment|een seconde|claude|hoor|joh|nou|meteen|direct|alles|effe|ff|zitten))*)*[\s,.!?]*$/i
/** "Pauze" while nothing runs is about the video. */
/** "Je hebt toestemming", "dat mag je doen": about a question that is gone already. */
export const grants = (text) => DUTCH && !/\?\s*$/.test(text) && /\b(?:je|jij) hebt (?:mijn |de |al |nu |gewoon )*toestemming\b(?! (?:niet|nodig))|\bik geef (?:je )?toestemming\b|\b(?:dat|het) mag(?: je)?(?: (?:gewoon|wel|van mij|best|doen))+\b(?! niet)/.test(calm(text))

export const onlyPause = (text) => DUTCH && /^(?:(?:oke|ok|claude|nou|even)[ ,]+)*(?:pauze|pauzeer|pauzeren|op pauze)(?: (?:even|maar|nu|dit|dat|alsjeblieft))*$/.test(calm(text))
export const isDutchStop = (text) => DUTCH && DUTCH_STOP.test(unaccented(text))

/** "Waar ben je?", "hoe ver ben je", "duurt het nog lang". Only asked while something runs. */
const PROGRESS = /^(?:(?:oke|ok|claude|he|hey|en|nou|zeg|maar)[ ,]+)*(?:waar (?:ben|zit|sta) je(?: (?:nu|al|mee bezig|gebleven|precies))*|hoe ?ver (?:ben|zit|sta) je(?: (?:nu|al|ermee|daarmee|er mee))*|wat (?:doe je|ben je aan het doen|ben je nu aan het doen)(?: (?:nu|allemaal))*|hoe (?:gaat|staat) het(?: (?:ermee|er mee|ervoor|er voor|nu))*|(?:hoe lang )?duurt het nog(?: (?:lang|even))?|hoe lang (?:nog|duurt het(?: nog)?)|ben je (?:er |al |bijna |nog )*(?:klaar|bezig|er|er nog)|is het (?:al |bijna )*(?:klaar|af)|(?:lukt|gaat) het(?: (?:een beetje|nog|al|goed))*|schiet het (?:al |een beetje )*op|where are you|how far are you|what are you doing|are you done)$/
export const asksProgress = (text) => PROGRESS.test(calm(text).replace(/ ?\?+ ?/g, ' ').trim())
/** "Daarna open je Slack", "als je klaar bent": for after the job that runs. */
export const afterwards = (text) => /^(?:(?:oke|ok|claude|en|o|oh)[ ,]+)*(?:daarna|straks|hierna|(?:als|wanneer|zodra) (?:je|dit|dat|het|hij) (?:hiermee |daarmee |ermee )?(?:klaar|af|gedaan) (?:bent|is)|after that|when you are done)\b/.test(calm(text))

/** What the speech model makes of silence, music and noise. Never a command. */
const NOISE = /^(?:ondertitel(?:d|s|ing)?|ondertiteld? (?:door|van)\b.*|ondertiteling (?:door|van|en|ingediend)\b.*|.*amara\.org.*|tv ?gelderland.*|bedankt voor het kijken.*|dank ?(?:u|je) ?wel voor het kijken.*|\W*)$/i
export const isNoise = (text) => DUTCH && NOISE.test(text.trim())
