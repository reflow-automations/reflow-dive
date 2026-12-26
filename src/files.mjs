/**
 * Finds a file or a folder by what somebody says: "de offerte van Krans", "het filmpje van
 * gisteren". The index of Windows only knows the C drive, so this keeps a list of names of its
 * own, in memory. It runs in a thread of its own, because half a million names take a second.
 *
 * Only names are read here, never what is in a file. A file is opened by its number in the last
 * answer, so Claude can never open a path that it made up or read somewhere.
 */

import { existsSync, statSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, extname, join } from 'node:path'
import { isMainThread, parentPort, Worker } from 'node:worker_threads'
import { bySound } from './sound.mjs'

/** Folders that hold programs and what programs make. Nobody looks for a file of his own there. */
const SKIP =
  /^(?:node_modules|bower_components|__pycache__|dist|build|target|venv|site-packages|vendor|cache|AppData|\$Recycle\.Bin|System Volume Information|Windows|Windows\.old|Program Files.*|ProgramData|Recovery|PerfLogs|MSOCache|SteamLibrary|steamapps|XboxGames|WindowsApps|\..*)$/i

/** Files that hold a key. What is on the screen goes to Claude, so these are not even named. */
const KEY = /\.(?:pem|key|pfx|p12|ppk|kdbx|jks|ovpn|rdp)$|^id_(?:rsa|dsa|ecdsa|ed25519)/i

const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const words = (text) => plain(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/** What a kind of file is called, and how it ends. */
const KINDS = [
  [/^(?:map|mappen|folder)$/, 'folder'],
  [/^(?:pdf|pdfje)$/, /\.pdf$/i],
  [/^(?:foto|fotos|plaatje|plaatjes|afbeelding|afbeeldingen|screenshot|schermafbeelding|image|picture)$/, /\.(?:png|jpe?g|webp|gif|heic|bmp|tiff?|svg)$/i],
  [/^(?:video|videos|filmpje|filmpjes|film|opname)$/, /\.(?:mp4|mov|mkv|avi|webm|m4v)$/i],
  [/^(?:geluid|muziek|liedje|audio|mp3)$/, /\.(?:mp3|wav|flac|m4a|ogg)$/i],
  [/^(?:excel|sheet|spreadsheet|excelbestand)$/, /\.(?:xlsx?|ods|csv|tsv)$/i],
  [/^(?:word|worddocument|brief)$/, /\.(?:docx?|odt|rtf)$/i],
  [/^(?:powerpoint|presentatie|slides)$/, /\.(?:pptx?|odp)$/i],
  [/^(?:blenderbestand|blend)$/, /\.blend$/i],
]
/** Words around the name that say nothing about it. */
const EMPTY = new Set('de het een mijn van voor over met in op uit die dat deze dit bestand bestanden document file laatste nieuwste recente recentste of en the my a of for'.split(' '))
const NEWEST = /\b(?:laatste|nieuwste|recentste?|recente|vandaag|gisteren|net|zojuist|latest|newest)\b/

/**
 * Every file and folder under these roots. As whole paths a million files take a gigabyte, so a
 * folder is kept once, with the names in it as one text. Going through it gives whole paths, with
 * a slash at the end of a folder.
 */
export class Names {
  folders = []
  names = []
  count = 0

  add(folder, names) {
    if (!names.length) return
    this.folders.push(folder.endsWith('/') || folder.endsWith('\\') ? folder : `${folder}\\`)
    // Through a buffer, or the text keeps every small piece it was made of.
    this.names.push(Buffer.from(names.join('\n')).toString())
    this.count += names.length
  }

  *[Symbol.iterator]() {
    for (const [i, folder] of this.folders.entries()) for (const name of this.names[i].split('\n')) yield folder + name
  }
}

/** Lists everything under these roots. `most` keeps a strange disk within limits. */
export async function listFiles(roots, most = 3_000_000) {
  const all = new Names()
  let level = roots.filter((root) => existsSync(root))
  while (level.length && all.count < most) {
    const next = []
    for (let i = 0; i < level.length; i += 64) {
      await Promise.all(
        level.slice(i, i + 64).map(async (folder) => {
          const names = []
          for (const entry of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
            if (SKIP.test(entry.name)) continue
            if (entry.isDirectory()) {
              next.push(join(folder, entry.name))
              names.push(`${entry.name}/`)
            } else if (entry.isFile() && !/^(?:desktop\.ini|thumbs\.db|~\$)/i.test(entry.name) && !KEY.test(entry.name)) names.push(entry.name)
          }
          all.add(folder, names)
        }),
      )
    }
    level = next
  }
  return all
}

/**
 * The best fits for what was said, best first: { path, folder }. Every word has to be in the
 * name or in one of the folders above it, as it is written or, for one of them, as it sounds.
 * For the newest one everything that fits has to be looked at.
 */
export function pick(paths, said, most = NEWEST.test(plain(said)) ? 4000 : 60) {
  const all = words(said)
  const kinds = all.map((word) => KINDS.find(([name]) => name.test(word))?.[1]).filter(Boolean)
  const wanted = all.filter((word) => !EMPTY.has(word) && !KINDS.some(([name]) => name.test(word)))
  const sounds = wanted.map((word) => (word.length > 3 ? bySound(word) : null))
  if (!wanted.length && !kinds.length) return []
  const best = []
  for (const path of paths) {
    const folder = path.endsWith('/')
    const clean = folder ? path.slice(0, -1) : path
    if (kinds.length && !kinds.some((kind) => (kind === 'folder' ? folder : !folder && kind.test(clean)))) continue
    const low = plain(clean)
    // Cheap first: nearly every path falls out here.
    const missing = wanted.filter((word) => !low.includes(word)).length
    if (missing > 1 || (missing && !sounds.some(Boolean))) continue
    const name = low.slice(Math.max(low.lastIndexOf('\\'), low.lastIndexOf('/')) + 1)
    const parts = missing ? words(low) : []
    let score = 0
    let fits = true
    for (const [i, word] of wanted.entries()) {
      const at = name.indexOf(word)
      if (at >= 0) score += 10 + (at === 0 || !/[\p{L}\p{N}]/u.test(name[at - 1]) ? 4 : 0) + (word.length / name.length) * 6
      else if (low.includes(word)) score += 4
      else if (sounds[i] && parts.some((part) => part.length > 3 && bySound(part) === sounds[i])) score += 6
      else fits = false
    }
    if (!fits) continue
    // A folder deep in a project is less likely meant than something near the top.
    score -= Math.min(5, (low.match(/[\\/]/g)?.length ?? 0) * 0.35)
    if (folder && !kinds.includes('folder')) score -= 2
    best.push({ path: clean, folder, score })
  }
  return best.sort((a, b) => b.score - a.score).slice(0, most)
}

/** The first eight, with when they were changed. The newest goes first when he asks for that. */
export function details(found, said, most = 8) {
  const newest = NEWEST.test(plain(said))
  // With "de laatste offerte" a folder of that name says less than a file of that name.
  const good = newest && found.length ? found.filter(({ score }) => score > found[0].score - 8) : found
  return good
    .flatMap((one) => {
      try {
        const { mtimeMs, size } = statSync(one.path)
        const days = (Date.now() - mtimeMs) / 864e5
        return [{ ...one, size, changed: mtimeMs, score: newest ? mtimeMs : one.score + Math.max(0, 3 - days / 30) }]
      } catch {
        // Gone since the list was made.
        return []
      }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, most)
}

/** Whether the first one is meant without a doubt. */
export const isClear = (found, said) => found.length === 1 || (found.length > 1 && (NEWEST.test(plain(said)) || found[0].score - found[1].score >= 5))

/** A program with exactly this name that is not in the Start menu, such as one out of a zip. */
export function pickProgram(paths, name) {
  const wanted = plain(name).replace(/[^\p{L}\p{N}]/gu, '')
  if (wanted.length < 3) return []
  const fits = []
  for (const path of paths) if (/\.exe$/i.test(path) && plain(basename(path).slice(0, -4)).replace(/[^\p{L}\p{N}]/gu, '') === wanted) fits.push(path)
  return fits.map((path) => ({ path, folder: false, score: -path.length }))
}

const sizeOf = (bytes) => (bytes > 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} kB`)
/** One line for Claude: the number, the name, the folder, when and how large. */
export const lineOf = ({ path, folder, changed, size }, i) =>
  `${i + 1}. ${folder ? 'folder ' : ''}"${basename(path)}" in ${dirname(path)}, ${new Date(changed).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' })}${folder ? '' : `, ${sizeOf(size)}`}`

/** What is only shown when it is opened. Anything else can do something, so that needs a yes. */
const SHOWN =
  /^\.(?:pdf|txt|md|csv|tsv|json|log|xml|srt|vtt|png|jpe?g|webp|gif|heic|bmp|tiff?|svg|ico|mp4|mov|mkv|avi|webm|m4v|mp3|wav|flac|m4a|ogg|aac|docx?|odt|rtf|xlsx?|ods|pptx?|odp|epub|zip|7z|rar|blend|psd|xcf|kra|drawio|excalidraw|fig|ics|vcf|eml|stl|obj|fbx|glb|gltf|3mf|step|schematic|litematic)$/i
export const startsSomething = (path) => !SHOWN.test(extname(path))

/** His own folders, and every folder on his other disks. */
export const usualRoots = () => [
  ...['Desktop', 'Documents', 'Downloads', 'Pictures', 'Videos', 'Music', 'OneDrive', 'Tools'].map((name) => join(homedir(), name)),
  ...[...'DEFGHIJ'].map((letter) => `${letter}:/`),
]

/** The list, in a thread of its own. It is made at the first question, and again when it is old. */
export class Files {
  #thread = null
  #waiting = new Map()
  #count = 0
  /** The answer to the last question. A file is opened by its number in here. */
  last = []

  #start() {
    const thread = new Worker(new URL(import.meta.url))
    thread.unref()
    thread.on('message', ({ id, found }) => {
      this.#waiting.get(id)?.(found)
      this.#waiting.delete(id)
    })
    const gone = () => {
      if (this.#thread !== thread) return
      this.#thread = null
      for (const answer of this.#waiting.values()) answer(null)
      this.#waiting.clear()
    }
    thread.on('error', gone)
    thread.on('exit', gone)
    this.#thread = thread
  }

  async #ask(question) {
    if (!this.#thread) this.#start()
    const id = ++this.#count
    const found = await new Promise((resolve) => {
      this.#waiting.set(id, resolve)
      this.#thread.postMessage({ id, ...question })
      setTimeout(() => resolve(null), 20_000).unref()
    })
    this.#waiting.delete(id)
    return found
  }

  /** Makes the list, so that the first question does not have to wait for it. */
  warm() {
    return this.#ask({ warm: true })
  }

  /** The best fits for what was said, or null when the list could not be made. */
  async find(said) {
    const found = await this.#ask({ said })
    this.last = found ?? []
    return found
  }

  /** Where the program with this name is, the shortest path first. */
  program(name) {
    return this.#ask({ program: name })
  }
}

if (!isMainThread && parentPort) {
  const FRESH = 60_000
  let paths = new Names()
  let made = 0
  let making = null
  const make = async () => {
    paths = await listFiles(usualRoots())
    made = Date.now()
    making = null
  }
  parentPort.on('message', async ({ id, said, program, warm }) => {
    const search = () => (warm ? [] : program ? details(pickProgram(paths, program), '') : details(pick(paths, said), said))
    // An old list answers at once when it has what he wants. A new file is not in it.
    const old = Date.now() - made > FRESH
    if (old && (!made || warm || NEWEST.test(plain(said ?? '')))) await (making ??= make())
    let found = search()
    if (old && !found.length && !warm) {
      await (making ??= make())
      found = search()
    } else if (old) void (making ??= made ? make() : null)
    parentPort.postMessage({ id, found })
  })
}
