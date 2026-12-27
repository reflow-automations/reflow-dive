/** Puts the phone page on the user's own Tailscale network, and takes it off again. */

import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const HTTPS_PORT = 8443
const program = () => {
  const usual = join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Tailscale', 'tailscale.exe')
  return existsSync(usual) ? usual : 'tailscale'
}

/** Where Tailscale asks the owner to allow something. */
const CONSENT = /https:\/\/login\.tailscale\.com\/\S+/

/** Gives what it wrote, also when it failed or had to be cut off: that is where it says why. */
const run = (args, timeout = 15_000) =>
  new Promise((resolve) => {
    const child = execFile(program(), args, { timeout, windowsHide: true, encoding: 'utf8' }, (error, out, err) => resolve({ ok: !error, missing: error?.code === 'ENOENT', out, text: `${out}${err}` }))
    // It keeps waiting for the owner after giving the link, so that is cut short.
    let seen = ''
    for (const stream of [child.stdout, child.stderr]) {
      stream?.on('data', (part) => {
        seen += part
        if (/login\.tailscale\.com\/\S+\s/.test(seen)) child.kill()
      })
    }
  })

/** The name of this computer on the network and the login that owns it. */
export async function network() {
  const { ok, out } = await run(['status', '--json'])
  if (!ok) throw new Error('Tailscale draait niet op deze pc')
  const status = JSON.parse(out)
  if (status.BackendState !== 'Running') throw new Error('Tailscale staat uit of is uitgelogd')
  const owner = status.User?.[status.Self.UserID]?.LoginName
  const name = status.Self.DNSName?.replace(/\.$/, '')
  if (!owner || !name) throw new Error('Tailscale geeft geen naam of eigenaar')
  return { owner, host: `${name}:${HTTPS_PORT}`, https: Boolean(status.CertDomains?.length), self: status.Self.TailscaleIPs ?? [] }
}

/**
 * What still has to be done before a phone can come in: 'install', 'start' or 'phone', or 'ready'. Looks
 * only, and changes nothing. `off`: it is signed in and switched off. `away`: no phone is connected now.
 */
export function whatIsMissing({ ok, missing, out }) {
  if (missing) return { step: 'install' }
  let status = null
  try {
    status = JSON.parse(out)
  } catch {
    /* the service does not run */
  }
  if (!ok || !status || status.BackendState !== 'Running') return { step: 'start', off: status?.BackendState === 'Stopped', link: CONSENT.exec(`${status?.AuthURL ?? ''} `)?.[0] ?? null }
  const mine = Object.values(status.Peer ?? {}).filter((peer) => peer.UserID === status.Self?.UserID && /^(?:android|ios)$/i.test(peer.OS ?? ''))
  return { step: mine.length ? 'ready' : 'phone', away: !mine.some((peer) => peer.Online) }
}
export const situation = async () => whatIsMissing(await run(['status', '--json']))

/** Waits until Tailscale is connected, or until it takes too long. */
export async function ready(longest) {
  for (const giveUp = Date.now() + longest; Date.now() < giveUp; await new Promise((resolve) => setTimeout(resolve, 5000))) {
    if (await network().then(() => true, () => false)) return true
  }
  return false
}

export async function serve(port, host) {
  const { ok, text } = await run(['serve', '--bg', `--https=${HTTPS_PORT}`, `http://127.0.0.1:${port}`], 20_000)
  if (!ok) {
    const link = text.match(CONSENT)?.[0]
    throw Object.assign(new Error(link ? `Tailscale wil eerst jouw toestemming. Open deze link, klik op Enable en typ daarna weer: telefoon aan\n  ${link}` : `Tailscale weigerde: ${text.trim().split('\n')[0]}`), { link })
  }
  // Funnel would put it on the open internet. That must never be the case.
  const { out: config } = await run(['serve', 'status', '--json'])
  if (JSON.parse(config).AllowFunnel?.[host]) {
    await unserve()
    throw new Error('Funnel staat aan voor dit adres. Dan is het openbaar, dus ik zet het niet aan')
  }
}

/** Switching off what is not there counts as done. */
export async function unserve() {
  const { ok, text } = await run(['serve', `--https=${HTTPS_PORT}`, 'off'])
  return { ok: ok || /handler does not exist/i.test(text) }
}
