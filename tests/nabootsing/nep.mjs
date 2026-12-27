/** Everything around listen.mjs that would touch something real, in a pretend version. */
import { plainEnvironment as plain } from '../../src/windows.mjs'

export { spawn, execFileSync } from './programmas.mjs'
export * from '../../src/windows.mjs'

// node:os
export const homedir = () => globalThis.FAKE_HOME
// live.mjs
export class Camera {
  stop() {}
  async take(seen, drawn, screen) {
    return globalThis.SHOT?.(screen) ?? null
  }
}
// remote.mjs
export class Phones {
  list = ['phone']
  newCode() {
    return '12345678'
  }
  forgetAll() {}
}
export const startRemote = async () => {
  throw new Error('no phones in here')
}
// tailscale.mjs
export const network = startRemote
export const situation = async () => globalThis.TAILSCALE?.() ?? { step: 'install' }
export const serve = async () => {}
export const unserve = async () => ({ ok: true })
// the Agent SDK
export const tool = (name, about, shape, run) => ({ name, run })
export const createSdkMcpServer = (options) => {
  globalThis.DO = options.tools[0].run
  return options
}
export const query = ({ prompt, options }) => globalThis.CLAUDE(prompt, options)
// speech.mjs: "audio" is { text, ms, sure }
export const startWhisper = () => {}
export const whisperHasTime = () => false
export const whisperReady = () => true
export const whisperUnavailable = () => false
export const whisperTranscribe = (audio) => new Promise((resolve) => setTimeout(() => resolve({ text: audio.text ?? globalThis.HEARS(), sure: audio.sure ?? 0 }), audio.ms ?? 330))
export const quickHasTime = () => Boolean(globalThis.QUICK)
export const quickTranscribe = (audio) => globalThis.QUICK(audio)
// windows.mjs
export const runningPrograms = () => []
export const startMenu = async () => globalThis.FAKE_APPS
export const startApp = async (id) => globalThis.STARTED?.(id)
export const openPath = async (path) => globalThis.OPENED(`open_path ${path}`)
export const openPage = async (url) => globalThis.OPENED(`open_url ${url.href}`)
export const lockComputer = async () => {}
export const buildNameReader = () => {}
export const findClaude = () => 'claude'
export const programOf = () => ''
export const plainEnvironment = () => plain({})
export const claudeEnvironment = () => ({})
