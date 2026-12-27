/**
 * Waits until a step has had its effect, and says what that effect was. With many short looks
 * and not one long one: the reader answers one question at a time, and a stop must get through.
 * Plain logic: `look`, `pause` and `now` are given to it, so it can be tested without a screen.
 */

/**
 * For each kind of step, in milliseconds: how long to wait for the first change, how long for a
 * new title, and how long until the picture is quiet.
 */
const WAITS = {
  /** A click, Enter or a shortcut. */
  press: { change: 800, title: 0, quiet: 800 },
  /** A link in a page: the old page stays there for a moment. */
  follow: { change: 800, title: 1500, quiet: 800 },
  /** An address: the page has to come from far away. */
  link: { change: 4000, title: 4000, quiet: 1000 },
  /** Another window was already waited for. */
  window: { change: 300, title: 0, quiet: 800 },
  text: { change: 300, title: 0, quiet: 300 },
  /** Nothing to see: copying, sound, a drawing that is not in the picture. */
  silent: { change: 0, title: 0, quiet: 0 },
}

const EMPTY = /^(?:new tab|nieuw tabblad|untitled|naamloos|about:blank|loading|laden)\b/i

/** What a step is, for how long to wait after it. The rest says where the step was done. */
export function kindOf(step, { item = null, browser = false, address = false, site = false } = {}) {
  if (!step) return 'silent'
  if (step.open_url || site) return 'link'
  if (step.open_app || step.open_file || step.window || step.screen || step.move_to_screen) return 'window'
  if (step.type !== undefined) return 'text'
  if (step.keys) {
    const chord = step.keys.map((key) => key.toLowerCase()).join('+')
    if (/^(?:ctrl|cmd)\+c$/.test(chord)) return 'silent'
    if (address && /^(?:return|enter)$/.test(chord)) return 'link'
    return browser && /^(?:ctrl|cmd)\+r$|^f5$/.test(chord) ? 'follow' : 'press'
  }
  if (step.click_name) return browser && item === 'link' ? 'follow' : 'press'
  if (step.click || step.scroll || step.drag || step.minimize || step.run_command || step.arrange || step.set || step.paint || step.hover) return 'press'
  return 'silent'
}

/**
 * Gives { change, line, other, titled }: whether something changed since `before`, or null when
 * that says nothing, and the words about it for Claude. `other` is the title of another window
 * that came to the front, `titled` says that the same window got another title. `patient` is for
 * a link while no browser was in front: that one can still be starting.
 */
export async function settle(kind, before, { look, pause, now = Date.now, halted = () => false, patient = false }) {
  const { change: first, title, quiet } = WAITS[kind]
  if (!first || !before) return { change: null, line: '' }
  const begun = now()
  let last = null
  let changed = false
  /** Since when a very small part looks different. A caret comes and goes, a tick stays. */
  let tiny = 0
  const other = () => Boolean(last) && (last.id !== before.id || last.title !== before.title)
  const seen = async () => {
    last = (await look()) ?? last
    changed ||= Boolean(last?.changed) || other()
    tiny = last?.part > 0 ? tiny || now() : 0
  }
  const arrived = () => other() && last.title && !EMPTY.test(last.title)
  for (;;) {
    await seen()
    const passed = now() - begun
    if (halted()) break
    if (title ? arrived() : changed) break
    // The same address again changes nothing at all.
    if (title && !changed && !patient && passed > Math.min(first, 1000)) break
    if (passed > Math.max(first, title)) break
    await pause(80)
  }
  if (changed) {
    const end = now() + quiet
    for (let still = 0; still < 2 && now() < end && !halted(); ) {
      await pause(80)
      const asked = now()
      await seen()
      // With dark screens one look takes a quarter of a second, so one of those is enough.
      still = last?.still ? still + (now() - asked > 120 ? 2 : 1) : 0
    }
  }
  if (!last || kind === 'text') return { change: null, line: '' }
  if (last.id !== before.id) return { change: true, other: last.title, line: `Changed: another window is in front, "${last.title}".` }
  if (last.title !== before.title) return { change: true, titled: true, line: `Changed: the window is now called "${last.title}".` }
  if (changed) return { change: true, line: 'Changed: the picture.' }
  if (tiny && now() - tiny >= 600) return { change: true, line: 'Changed: a very small part of the picture.' }
  return kind === 'window' ? { change: null, line: '' } : { change: false, line: 'NOTHING CHANGED on the screen.' }
}

/**
 * Whether a typed text is in the field: 'whole' when there is nothing else in it, 'part' when
 * there is, false when it is not there, and null when the field does not say.
 */
export function isInField(typed, content) {
  if (typeof content !== 'string') return null
  // Programs put in their own quotes, capitals and spaces.
  const same = (text) =>
    text.normalize('NFC').toLowerCase().replace(/[\u2018\u2019\u201a]/g, "'").replace(/[\u201c\u201d\u201e]/g, '"').replace(/\u2026/g, '...').replace(/[\u200b\ufeff]/g, '').replace(/\s+/g, ' ').trim()
  const [wanted, there] = [same(typed), same(content)]
  if (!wanted) return null
  if (there === wanted) return 'whole'
  // Some fields lose the line breaks when they are read. Then it is there, but not for certain.
  const bare = (text) => text.replace(/ /g, '')
  if (there.includes(wanted) || bare(there).includes(bare(wanted))) return 'part'
  // The reader stops after 4000 characters.
  return content.length + typed.length > 3900 ? null : false
}
