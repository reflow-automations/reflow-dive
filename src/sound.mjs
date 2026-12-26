/**
 * Finds the name that somebody meant when the speech recognition wrote it wrong: "gronbrouser"
 * is Chrome browser, "Barry" is Berry Visser. It compares how things sound to a Dutch ear, not
 * how they are spelled. Plain logic without side effects.
 */

/** Capitals, accents and punctuation do not count. "Notepad++" is not "Notepad". */
const plain = (text) =>
  (text ?? '').normalize('NFD').replace(/\p{M}|['’]/gu, '').toLowerCase().replace(/\+/g, ' plus ').replace(/&/g, ' en ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

// -- sound ---------------------------------------------------------------------

const DIGITS = ['nul', 'een', 'twee', 'drie', 'vier', 'vijf', 'zes', 'zeven', 'acht', 'negen']

/** From letters to sounds, in this order. Dutch and English spellings of one sound come out the same. */
const RULES = [
  [/\d/g, (digit) => DIGITS[digit]],
  [/\bone(?=dr|no|pl|\b)/g, 'wan'],
  [/[st]i(?=on)/g, 's'],
  [/igh/g, 'y'],
  [/ij/g, 'y'],
  [/tsj|tch/g, 'ts'],
  [/\by(?=[aeiou])|d[sz]?j|dg(?=[ei])|zj/g, 'j'],
  [/s[hj]/g, 's'],
  [/tj/g, 't'],
  [/ph/g, 'f'],
  [/qu/g, 'kw'],
  [/x/g, 'ks'],
  [/c(?=[eiy])/g, 's'],
  [/ch|[cgq]/g, 'k'],
  [/(?<=\S)h/g, ''],
  [/oe|eu|u[iy]/g, 'u'],
  [/[ao]uw?|ow|aw(?![aeiouy])/g, 'o'],
  [/a?a[ijy]|e[iy]/g, 'y'],
  [/ie|ea/g, 'i'],
  [/(.)\1+/g, '$1'],
  [/(?<=[^aeiouy\s])le\b/g, 'el'],
  // The last e of "Chrome" and "code" is silent.
  [/(?<=[aeiouy][^aeiouy\s]+)e\b/g, ''],
  // At the end of a word Dutch makes these hard: "hond" ends in a t.
  [/d\b/g, 't'],
  [/b\b/g, 'p'],
  [/v\b/g, 'f'],
  [/z\b/g, 's'],
  [/[^a-z]/g, ''],
  [/(.)\1+/g, '$1'],
]

/** Keeps answers for next time. Names on the screen keep changing, so it may not grow for ever. */
function remembering(make) {
  const answers = new Map()
  return (key) => {
    if (answers.has(key)) return answers.get(key)
    if (answers.size > 5000) answers.clear()
    const answer = make(key)
    answers.set(key, answer)
    return answer
  }
}

const soundOf = remembering((word) => RULES.reduce((sound, [from, to]) => sound.replace(from, to), word))

/** The text as it sounds. The spaces between words stay. */
export const bySound = (text) => plain(text).split(' ').map(soundOf).filter(Boolean).join(' ')

// -- how far two sounds are apart ----------------------------------------------

const VOWELS = 'aeiouy'
const isVowel = (sound) => VOWELS.includes(sound)
/** What a sound weighs. Vowels are heard wrong the most, and r, h and j are often swallowed. */
const WEIGHT = { h: 0.4, r: 0.6, j: 0.8 }
const weightOf = (sound) => WEIGHT[sound] ?? (isVowel(sound) ? 0.4 : 1)
/** Sounds that are taken for each other, and how much that counts. */
const NEAR = {
  sz: 0.15, fv: 0.15, vw: 0.3, fw: 0.4, dt: 0.3, bp: 0.3, mn: 0.35, js: 0.4, jz: 0.4, jk: 0.5, hk: 0.5, dj: 0.6, jt: 0.6, bv: 0.6, bw: 0.6, lr: 0.8,
  ae: 0.12, ei: 0.12, iy: 0.12, ey: 0.15, ou: 0.12, ao: 0.2, ay: 0.2, ij: 0.2, jy: 0.2,
}
/** A wrong first sound is rare, so it counts more: "mail" is not Gmail. */
const FIRST = 1.5
const SIZE = 27
const code = (sound) => sound.charCodeAt(0) - 96
const LETTERS = [...'abcdefghijklmnopqrstuvwxyz']
const DROP = new Float64Array(SIZE)
const SWAP = new Float64Array(SIZE * SIZE)
for (const a of LETTERS) {
  DROP[code(a)] = weightOf(a)
  for (const b of LETTERS)
    SWAP[code(a) * SIZE + code(b)] = a === b ? 0 : (NEAR[a + b] ?? NEAR[b + a] ?? (isVowel(a) && isVowel(b) ? 0.3 : Math.max(weightOf(a), weightOf(b), isVowel(a) !== isVowel(b) ? 1.2 : 0)))
}

/** Sounds that cannot be taken for each other, as bits. A quick look that saves most of the work. */
const KINDS = ['fvwbp', 'dt', 'mn', 'sz', 'k', 'l']
const kindOf = (sound) => KINDS.findIndex((kind) => kind.includes(sound))
const BITS = Uint8Array.from({ length: 1 << KINDS.length }, (_, n) => n.toString(2).replaceAll('0', '').length)

/** One plain text, ready to compare. Joined, because "wat sep" and "WhatsApp" are cut differently. */
function shape(text) {
  const sounds = text.split(' ').map(soundOf).join('').replace(/(?!^)h/g, '').replace(/(.)\1+/g, '$1')
  const codes = Uint8Array.from(sounds, code)
  const consonants = [...sounds].filter((sound) => !isVowel(sound))
  return {
    codes,
    weight: codes.reduce((sum, one) => sum + DROP[one], 0),
    kinds: consonants.reduce((bits, sound) => (kindOf(sound) < 0 ? bits : bits | (1 << kindOf(sound))), 0),
    // An h or a j can stand in for sounds of several kinds. Then the quick look is no use.
    odd: /[hj]/.test(sounds),
    consonants: consonants.length,
  }
}

const row = new Float64Array(400)

/** 0 to 1. Below `floor` it stops early and gives 0. */
function alike(a, b, floor = 0) {
  if (!a.codes.length || !b.codes.length || b.codes.length >= row.length) return 0
  const size = Math.max(a.weight, b.weight)
  const room = size * (1 - floor)
  if (Math.abs(a.weight - b.weight) > room) return 0
  if (!a.odd && !b.odd && 0.8 * Math.max(BITS[a.kinds & ~b.kinds], BITS[b.kinds & ~a.kinds]) > room) return 0
  const cost = distance(a.codes, b.codes, room)
  return cost > room ? 0 : Math.max(0, 1 - cost / size)
}

/** The least it takes to turn one row of sounds into the other. */
function distance(a, b, room) {
  row[0] = 0
  for (let j = 1; j <= b.length; j++) row[j] = row[j - 1] + DROP[b[j - 1]] * (j === 1 ? FIRST : 1)
  for (let i = 1; i <= a.length; i++) {
    let corner = row[0]
    let least = (row[0] += DROP[a[i - 1]] * (i === 1 ? FIRST : 1))
    for (let j = 1; j <= b.length; j++) {
      const edge = i === 1 && j === 1 ? FIRST : 1
      const best = Math.min(corner + SWAP[a[i - 1] * SIZE + b[j - 1]] * edge, row[j] + DROP[a[i - 1]], row[j - 1] + DROP[b[j - 1]])
      corner = row[j]
      row[j] = best
      if (best < least) least = best
    }
    if (least > room) return Infinity
  }
  return row[b.length]
}

// -- names ---------------------------------------------------------------------

/** People leave the maker out: "Teams", "Chrome", "Photoshop". */
const MAKERS = new Set('google microsoft ms adobe mozilla apple libreoffice windows autodesk jetbrains the de het mijn my'.split(' '))
/** A part of a name is a little less sure than the whole name. */
const PART = 0.95
/** Chaos, Chantal, Chat: nothing in the letters tells how this ch sounds. */
const CH = /ch(?=[aeiou])/
/** Spelled right is always better than sounding right: 1 for the whole name, and nearly 1 for a part. */
const SPELLED_PART = 0.99
const MOST_BY_SOUND = 0.98

const heardAs = (text) => ({ text, joined: text.replaceAll(' ', ''), ...shape(text) })

/** A name with all its forms: the whole of it, and the pieces of it that people use alone. */
const known = remembering((name) => {
  const text = plain(name)
  const words = text.split(' ')
  const short = MAKERS.has(words[0]) ? words.slice(1) : []
  const pieces = [words, words.slice(0, 1), words.slice(0, 2), short, short.slice(0, 1), short.slice(0, 2)].map((piece) => piece.join(' '))
  const forms = [...new Set(pieces)].filter(Boolean).flatMap((piece) => {
    const form = { ...heardAs(piece), whole: piece === text, common: piece !== text && COMMON.has(piece) }
    return CH.test(piece) ? [form, ...['sj', 'tsj'].map((sound) => ({ ...form, ...shape(piece.replace(CH, sound)) }))] : [form]
  })
  return { text, forms }
})

/** How well a name fits, and in which way: by its whole name or a part, and spelled right or not. */
function fit(said, name, floor = 0, wholeOnly = false) {
  let best = { score: 0 }
  for (const form of name.forms) {
    if (wholeOnly && !form.whole) continue
    const exact = form.text === said.text || (form.whole && form.joined === said.joined)
    // "Open in a new tab" starts with a word that sounds like many others, so only spelled right it counts.
    const sound = exact || form.common ? 0 : alike(said, form, floor)
    const score = exact ? (form.whole ? 1 : SPELLED_PART) : Math.min(sound, MOST_BY_SOUND) * (form.whole ? 1 : PART)
    if (score > best.score) best = { score, exact, whole: form.whole, same: sound > 0.999 }
  }
  return best
}

/** How much what was heard sounds like this name or its first word: 0 to 1. */
export const likeness = (heard, name) => fit(heardAs(plain(heard)), known(name)).score

// -- the winner ----------------------------------------------------------------

/** The best name has to score this high, and be this far ahead of the next different name. */
const SURE = 0.78
const AHEAD = 0.12
/** When it sounds exactly the same, a name that is only near it is no danger. */
const SAME_AHEAD = 0.03
/** In a whole sentence most words are no name at all, so there it has to fit better. */
const SURE_IN_SENTENCE = 0.83
/** Also with an ordinary word in it, as in "wat sep". */
const SURE_WHEN_MIXED = 0.9
/** A short word looks like many others. Counted in consonants. */
const SURE_WHEN_SHORT = [Infinity, Infinity, 0.9, 0.87]

/** The clear winner among `list`, or null. */
function winner(said, list, sure, floor = 0) {
  let first = { score: 0 }
  for (const name of list) {
    const one = fit(said, name, floor)
    // The shortest of "Berry Visser" and "Berry Visser, last seen today" is the name itself.
    if (one.score > first.score || (one.score && one.score === first.score && name.text.length < first.name.text.length)) first = { ...one, name }
  }
  if (!first.score || (!first.exact && first.score < Math.max(sure, SURE_WHEN_SHORT[said.consonants] ?? 0))) return null
  let next = { score: 0 }
  for (const name of list) {
    if (name.text === first.name.text) continue
    // Who says "Claude" does not mean "Claude Code": the longer name only counts as a whole.
    const one = fit(said, name, floor, name.text.startsWith(`${first.name.text} `))
    if (one.score > next.score) next = one
  }
  const ahead = first.score - next.score
  const clear = first.exact ? first.whole || !next.exact : ahead >= (first.same ? SAME_AHEAD : AHEAD)
  return clear ? { name: first.name, score: first.score, ahead, whole: first.whole } : null
}

/**
 * The one name that was meant, as { name, score, ahead, whole }, or null when that is not clear.
 * `whole` is false when only a part of the name fits: "video" is a part of Video-editor. An
 * ordinary word is never a misheard name: "mail" only gives a name that is spelled "Mail".
 */
export function bestName(heard, names) {
  const said = heardAs(plain(heard))
  if (!said.text) return null
  const ordinary = said.text.split(' ').every(isCommon)
  const best = winner(said, names.map((name) => ({ ...known(name), name })), ordinary ? Infinity : SURE)
  return best && { name: best.name.name, score: best.score, ahead: best.ahead, whole: Boolean(best.whole) }
}

// -- a whole sentence ----------------------------------------------------------

/** A long dictated text is not searched to the end: that takes time, and commands come first. */
const MOST_WORDS = 100

/** Pieces of one, two and three words. A name does not go on after a comma or a full stop. */
function piecesOf(sentence) {
  const words = [...sentence.matchAll(/[\p{L}\p{N}]+(?:['’]\p{L}+)*/gu)].slice(0, MOST_WORDS).map((found) => ({ text: plain(found[0]), start: found.index, end: found.index + found[0].length }))
  const pieces = []
  for (let from = 0; from < words.length; from++)
    for (let to = from; to < Math.min(words.length, from + 3); to++) {
      if (to > from && /[.,!?;:]\s/.test(sentence.slice(words[to - 1].end, words[to].start))) break
      const part = words.slice(from, to + 1).map(({ text }) => text)
      pieces.push({ from, to, text: part.join(' '), heard: sentence.slice(words[from].start, words[to].end), rare: part.filter((text) => !isCommon(text)).length, length: part.length })
    }
  return pieces
}

/**
 * The words in a sentence that are not spelled as a name in the list, but sound like exactly one
 * of them: [{ heard, name, score }], in the order of the sentence. At most `most`, the surest ones.
 */
export function misheard(sentence, names, most = 3) {
  const list = [...new Set(names)].map((name) => ({ ...known(name), name })).filter(({ text }) => text)
  const spelled = new Set(list.flatMap(({ forms }) => forms.filter(({ common }) => !common).map(({ text }) => text)))
  const taken = new Set()
  const places = ({ from, length }) => Array.from({ length }, (_, i) => from + i)
  const free = (piece) => !places(piece).some((place) => taken.has(place))
  const take = (piece) => places(piece).forEach((place) => taken.add(place))
  // At least half of the words have to be out of the ordinary: "wat sep", but not "zet in x".
  const pieces = piecesOf(sentence ?? '').filter(({ rare, length }) => rare >= length / 2)
  // Words that spell a name are that name, and not a part of another one.
  pieces.filter(({ text }) => spelled.has(text)).forEach(take)
  const hints = pieces.filter(free).flatMap((piece) => {
    const best = winner(heardAs(piece.text), list, piece.rare < piece.length ? SURE_WHEN_MIXED : SURE_IN_SENTENCE, SURE_IN_SENTENCE - AHEAD)
    return best ? [{ ...piece, name: best.name.name, score: best.score }] : []
  })
  // "cloud code" is more than "cloud", so it goes first.
  const worth = ({ score, rare, length }) => score + 0.1 * (rare - 1) + 0.01 * length
  const chosen = new Map()
  for (const hint of hints.sort((a, b) => worth(b) - worth(a))) {
    if (!free(hint)) continue
    take(hint)
    if (!chosen.has(`${hint.text}=${hint.name}`)) chosen.set(`${hint.text}=${hint.name}`, hint)
  }
  return [...chosen.values()].slice(0, most).sort((a, b) => a.from - b.from).map(({ heard, name, score }) => ({ heard, name, score }))
}

// -- ordinary words ------------------------------------------------------------

/**
 * Words people use all the time, in Dutch and English, and in commands for a computer. They are
 * never a misheard name. Endings such as -en, -er, -t and -je need not be written here. Not on it
 * on purpose: "cloud", which is nearly always Claude, and "up", because "click up" is ClickUp.
 */
const COMMON = new Set(
  `aan aantal achter adres af afbeelding afsluiten afspraak agenda akkoord al alinea allebei alleen allemaal alles als altijd anders annuleer antwoord app auto automatisch avond bank
  bed bedankt bedoel bedrag bedrijf begin begrijp bekijk bel beneden berg bericht beschikbaar bestaan bestaat bestand bestel betaal betaald betekent beter bewaar bezig bij bijlage
  bijna binnen blad blauw blijf boek boodschap boven bovenste breed breng brief broer buiten bureau camera cijfer cirkel commando computer contact controle daar daarna dag dan dank
  dat de deel denk derde deur deze dezelfde dicht die dik ding dinsdag dit document doe donderdag donker door draai drie druk dubbel duizend dun dus duur dwars echt een eerder eerst
  eet eigenlijk eind elf elk en er erbij erg ergens erin erop eten euro even factuur feest fiets film foto fout foutmelding ga gauw gebeld gebeurt gebruik geef geel geen gegeven geld
  geleden gelijk geluid gemaakt genoeg gereed geschreven gesprek getal gevonden geweest gewoon gezegd gisteren goed goedkoop graag graden gratis groen groep groet groot grootste ha
  haal haar had half hallo hand hard heb heeft heel helemaal helft hem hen herhaal herinner herstel het hetzelfde hier hij hoe hoeveel hoewel hoi hond honderd hoofd hoofdstuk hoog
  hoor hotel houd huidig huis hulp hun idee ieder iemand iets ik in ineens informatie inhoud instelling is ja jaar jammer je jij jou jouw juist jullie kaart kalender kamer kan kanaal
  kast kat keer ken keuken keuze kies kijk kilo kind klaar klant klein kleur klik klok kloppen klopt knip knop koffie kolom kom komma kon koop kop kopie kort kost koud krant krijg
  kun kwart kwijt laat laatst lach lager lamp land lang langzaam leeg lees leg lekker lelijk lener les leuk licht lief ligt lijkt lijn lijst link loop los lucht luister maak maal
  maan maand maandag maar maat mag mail makkelijk man map markeer me meer meest meeting melding men menu met meteen middag midden mij min minder minstens minuut misschien mocht
  moeder moeilijk moest moet mogelijk mogen moment mond mooi morgen muis muziek na naam naar naast nacht nadat nee neem negen net niemand niet nieuw nodig noem nog nooit noord
  notitie nou nu nul nummer och ochtend of om omcirkel omdat omhoog omlaag onder onderaan onderdeel onderste onderstreep onderwerp ongeveer ons ontbijt ontwerp ooit ook op open
  opgeslagen opname opnieuw opslaan oranje orde oud over overal overmorgen paar pagina pak papier pas pauze pen per persoon pijl plaat plak plan plek post praat precies prijs prima
  probeer probleem product programma project publiceer punt raam rapport recht regel registreer reken rekening rest rij rijd roep rond rood ruim rustig samen samenvatting schakel
  scherm schijf school schoon schrijf schuif scroll seizoen selecteer sinds site sla slaap slecht sleep slot sluit smal snap snel soms soort sorry sorteer spaar speel spel sport
  spring staan staat stad stap start steeds stem sterk stil stoel stond stop straat straks strand streep stuk stuur systeem taak taal tab tabblad tabel tafel tap te tegen teken
  tekening tekst tel telefoon terug terwijl test thuis tien tijd tijdens titel toch toe toets tot totaal trap trein trek tussen twaalf twee tweede twijfel twintig typ u uit uitleg
  uur vader vak vakantie van vanaf vanavond vandaag vanmiddag vanmorgen vannacht vast veel veld venster ver verander verbinding verder vergadering vergeet vergelijk verhaal verkeerd
  verschil versie verslag verstuur vertel vertrekt verwijder verzend vet via video vier vijf vijftig vind vlak vlucht voeg voer vol volg volgens volume voor vooral voorbeeld voorbij
  voorstel vorig vraag vriend vriendelijk vrij vrijdag vrouw vul waar waarde waarom waarschuwing wacht wachtwoord wakker wanneer want warm was wat week weekend weer weg weinig wel
  welk wens werd wereld werk wie wij wijd wijzig wil winkel wis wissel wit woensdag woon woord word zacht zakelijk zal zat zaterdag ze zeer zeg zeker zelf zes zet zeven zich
  zichtbaar zie zij zin zit zo zoals zodat zoek zomer zon zondag zonder zou zoveel zullen zus zwaar zwarte
  a about account activate add address after again almost also always an and another any are around as ask at away back bad be because before below best better between big black blue
  board book both bottom box bring but button buy by call can cancel change check choose clear click close code color come copy could create cut day default delete desktop did
  different do done down drag draw each early edit email empty end enter error every everything explain far fast few file fill find first folder follow for from full game get give go
  going gone good got great green has have he hello help her hey hide high him his hold home how hundred i if image important instead internet into it item its just keep key know
  large last learn least leave left let like line list little loading login long look lot low made many may maybe mean message might mode month more morning most mouse move much
  music must my near need never new next nice night no not nothing now number offline okay old on once one online only options or order other our out own page paste pause people
  phone photo picture place play please point press print problem put question quick read ready really red remove rename reply report right run said same save saw say screen search
  second see select send sent server service set settings share she short should show side size skip slow so some someone something sound speak status stay step stream such support
  switch talk task team text than thank that the their them there these they thing think this those three through time to today together tomorrow top try turn two under undo until
  update upload us use user very view visit voice wait watch way we web website went what when where which while white who why wide window with without work world would write wrong
  year yes yesterday yet you your`.split(/\s+/),
)
const ENDING = /(?<=...)(?:tjes?|jes?|ere?|en|[estn])$/
/** Also "praten" for "praat", "knoppen" for "knop" and "brieven" for "brief". */
function isCommon(word) {
  if (COMMON.has(word)) return true
  const stem = word.replace(ENDING, '').replace(/v$/, 'f').replace(/z$/, 's')
  return COMMON.has(stem) || COMMON.has(stem.replace(/(.)\1$/, '$1')) || COMMON.has(stem.replace(/([aeou])([^aeiouy])$/, '$1$1$2'))
}
