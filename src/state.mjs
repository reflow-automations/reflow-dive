/**
 * What more than one part has to know: which command runs, who gave it, what waits, and what
 * the user has to answer. Everything that changes is a property of `dive`, so it is easy to see
 * where it is read and where it is changed.
 */

import { homedir } from 'node:os'
import { join } from 'node:path'
import { big } from './bigjob.mjs'
import { turn } from './claude.mjs'
import { say } from './log.mjs'
import { OwnNames } from './own.mjs'
import { askAx } from './reader.mjs'
import { MODEL } from './settings.mjs'
import { Story } from './story.mjs'
import { Usage } from './usage.mjs'
import { WINDOWS } from './windows.mjs'

export const dive = {
  /** What was last heard, for the bar. */
  heard: '',
  /**
   * pc or phone. Someone at the computer sees what happens and can grab the mouse. Someone
   * with a phone cannot, so the rules in risk.mjs are stricter then.
   */
  source: 'pc',
  /** The running phone server, or null. */
  remote: null,
  /** The last picture taken for Claude and when, also shown on the phone. */
  lastImage: null,
  lastImageAt: 0,
  /**
   * Counts every stop. Whatever was asked for before a stop remembers the number of then, and
   * does nothing any more once it has changed. So a stop cannot be undone by the next command.
   */
  stops: 0,
  /** The count that belongs to the steps that run now. */
  running: 0,
  /**
   * The program that text and keys are meant for: the one in the last picture, or the one
   * opened or clicked since. Another program can jump to the front at any moment, such as a
   * reminder, and must never get what was meant for this one. Null when it may be any.
   */
  expected: null,
  /** The screen, taken while the words are still being written out. That saves the wait for it. */
  ahead: null,
  /** Text sitting unsent in a Claude Code session, and whether the user has said yes to it. */
  draft: null,
  sendApproved: false,
  /** Why a confirmed action could not be done after all. */
  confirmFailed: null,
  /** What the user asked for, and what was typed for it so far. Shown with a question on the phone. */
  working: '',
  typed: '',
  workingPress: '',
  /** Claude was told to wait for the rest of the sentence, so its "…" is not about a wrong command. */
  talkedOn: false,
  /** What kind of thing was clicked by name last. Two chats have the same message field. */
  pressed: '',
  /** The question that got its yes by voice or from the phone. */
  yesBySelf: null,
  /**
   * The close-up that Claude was last shown: which part of which display, and where its cross was.
   * From the whole picture it misjudges a spot without a name by a finger's width.
   */
  closeUp: null,
  wipeLater: false,
  /** Claude was cut off by a stop, so its next result is not a failure. */
  interrupted: false,
  /** Cut off by a correction. Then its last words are not for the user any more. */
  brokenOff: false,
  /** What Claude said last. A "nee" after a question is an answer and not a correction. */
  lastReply: '',
  /**
   * DeskDive counts every pause. Its number at the time the user last said something: only a
   * pause from before that may be lifted, never one that came after.
   */
  mayLift: -1,
  /** A step of this list was held until the user said yes. */
  askedYes: false,
  /** The last question that got no yes, and the one he gave permission for afterwards, in words. */
  lastAsk: null,
  granted: null,
  /** The window that the open question is about. */
  askPlace: null,
  /** The name of this computer for the phone, while its page is on. Nothing here may open that page. */
  ownHost: '',
  /** Until when nothing is asked, apart from money and commands. See bypass.mjs. */
  bypassUntil: 0,
  /** A list of steps that just changed nothing, as text. The same list again changes nothing either. */
  inVain: '',
  /** Where the mouse was when he began to talk, as a promise, and where the last job had left it. */
  pointed: null,
  leftAt: null,
  /** Something with another name was at the spot of a click. Then Claude has to look at what came of it. */
  otherThing: false,
  /** The big job that runs, or the last one that is not finished. */
  job: null,
  bigEnded: 0,
  /** The simple command that runs right now without Claude, as a promise. */
  quick: null,
  busy: false,
  /** The screens stay on during a big job: when they go off, Windows moves all windows to one screen. */
  kept: false,
  /** A job was stopped that "ga door" can still pick up. */
  stoppedJob: false,
  /** He asked something during a job, so the next words of Claude are the answer to that. */
  midAnswer: false,
  /** A question, or something that went wrong, that nobody saw because more was waiting. */
  missed: null,
  /** A turn that Claude Code still starts after a stop, and that such a turn has begun. */
  ghosts: 0,
  ghosted: false,
  /** What a simple command can be about. The list is the one of when he began to talk. */
  lastQuick: null,
}

/** How long each command took, and the last few of them. Words only go to disk when he says it went wrong. */
export const story = new Story({ times: join(homedir(), '.claude-dive/tijden.jsonl'), wrong: join(homedir(), '.claude-dive/fout.jsonl') })

/** What it costs, and which model he chose. */
export const usage = new Usage({ file: join(homedir(), '.claude-dive/verbruik.jsonl'), choice: join(homedir(), '.claude-dive/model.txt'), usual: MODEL })

/** The names and sites the user wrote down himself, or taught with "onthoud dat". */
export const own = new OwnNames(join(homedir(), '.claude-dive/namen.txt'), (line) => say(`  ${line}`))

export const tell = (change) => dive.remote?.update(change)

export const halted = () => dive.running !== dive.stops
export const HALTED = 'The user said stop'

export const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export const plain = (text) => text.toLowerCase().replace(/\s+/g, ' ').trim()

/** What happened without Claude, told to it with the next command. */
export const news = []
/** For the next command only when that comes soon: later it would be about something else. */
export const newsForNow = (text) => news.push({ text, until: Date.now() + 60_000 })
export const freshNews = () => news.splice(0).filter((one) => !one.until || Date.now() < one.until).map((one) => one.text ?? one)
/** The last commands that were done without Claude. */
export const direct = []

/**
 * The press of the talk button on the phone that is going on, or was last. The user can still
 * be talking while the first words are carried out already. `writing` counts the pieces that
 * are being written out. `workingPress` is the press that the running command came from.
 */
export const speech = { press: '', open: false, writing: 0, at: 0, lost: false, from: 0, until: 0 }

/**
 * Whether the microphone of the computer heard this while he talked into his phone next to it, or heard
 * the phone read an answer aloud. It would be done twice, or be a command of the program to itself.
 */
export function heardByPhone(text, begun, ended) {
  // A press that never ended, on a line that was lost, must not keep the computer deaf.
  const until = Math.min(speech.until, speech.from + 180_000)
  if (speech.from && begun < until + 400 && ended > speech.from - 400) return true
  const bare = (words) => words.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  return Boolean(dive.remote) && dive.source === 'phone' && bare(text).length > 8 && bare(dive.lastReply).includes(bare(text))
}

/** Commands for Claude that it has not started on. */
export const inbox = []

/** Works out whether anything is going on, and shows it on the phone. */
export function refresh(change = {}) {
  if (WINDOWS && dive.kept !== Boolean(big())) void askAx('awake', { on: (dive.kept = !dive.kept) })
  dive.busy = turn || inbox.length > 0 || dive.quick !== null
  tell({ busy: dive.busy, status: dive.busy ? big()?.progress() || 'Bezig' : '', ...change })
}

/** Below this the speech model was guessing. For clear speech it stays above -0.25. */
export const BADLY = -0.6
