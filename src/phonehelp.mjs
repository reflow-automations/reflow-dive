/**
 * Help with putting Reflow Dive on the phone: a page on this computer that shows one step at a time, in
 * plain words, and goes on by itself when that step is done.
 *
 * It is a file and not a server: nothing on the network can read it, and the code for the phone is in it.
 */

import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { qrSvg } from './qr.mjs'

const PAGE = join(homedir(), '.claude-dive', 'telefoonhulp.html')
const MARK = join(homedir(), '.claude-dive', 'telefoonhulp.js')
/** Knows by itself which phone it is, and sends that to the right shop. */
export const FOR_ANY_PHONE = 'https://tailscale.com/download'

const safe = (text) => String(text ?? '').replace(/[&<>"]/g, (sign) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[sign])

// -- small pictures of what he has to look for -------------------------------------------

const draw = (inside, name) => `<svg viewBox="0 0 320 190" role="img" aria-label="${name}"><g fill="none" stroke="#475569" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${inside}</g></svg>`
const box = (x, y, w, h, r = 8, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${more}/>`
const words = (x, y, text, more = '') => `<text x="${x}" y="${y}" stroke="none" fill="#e2e8f0" font-size="13" font-family="Inter,Segoe UI,sans-serif" ${more}>${text}</text>`
const middle = 'text-anchor="middle"'
const hot = (x, y, w, h, text, r = 8) => `${box(x, y, w, h, r, 'fill="#f7951d" stroke="none"')}${words(x + w / 2, y + h / 2 + 4.5, text, `${middle} style="fill:#020617;font-weight:700"`)}`
const ring = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" stroke="#f7951d" stroke-width="4"/>`
/** The nine dots that Tailscale has as its icon. */
const dots = (x, y, size = 5) => [0, 1, 2].flatMap((row) => [0, 1, 2].map((col) => `<circle cx="${x + col * size * 2.6}" cy="${y + row * size * 2.6}" r="${size}" stroke="none" fill="${row === 1 || (row === 2 && col === 1) ? '#f4f4f5' : '#64748b'}"/>`)).join('')
const phone = (inside) => `${box(110, 8, 100, 174, 16, 'fill="#0b1220"')}<path d="M148 20h24"/>${inside}`

const PICTURES = {
  install: draw(`${box(30, 12, 260, 140, 10, 'fill="#0b1220"')}<path d="M130 176h60M160 152v24"/>${words(160, 52, 'Download Tailscale', `${middle} font-weight="600"`)}${hot(95, 72, 130, 36, 'Download')}`, 'De knop Download op de site van Tailscale'),
  start: draw(`${box(30, 12, 260, 166, 10, 'fill="#0b1220"')}<path d="M30 146h260"/>${dots(214, 155, 3)}${ring(222, 163, 17)}${words(236, 167, '&#160;12:30', 'fill="#94a3b8"')}${box(150, 40, 118, 84, 8, 'fill="#1a2332"')}${hot(158, 48, 102, 30, 'Log in')}${words(166, 98, 'About')}${words(166, 116, 'Exit')}`, 'Het icoon van Tailscale rechtsonder naast de klok'),
  phone: draw(phone(`${dots(147, 44, 5)}${words(160, 100, 'Tailscale', `${middle} font-weight="600"`)}${box(136, 116, 48, 26, 13, 'fill="#13a47c" stroke="none"')}<circle cx="171" cy="129" r="10" fill="#fff" stroke="none"/>${words(160, 162, 'Connected', middle)}`), 'De schakelaar in de app van Tailscale staat aan'),
  allow: draw(`${box(30, 12, 260, 166, 10, 'fill="#0b1220"')}<path d="M30 42h260"/>${box(44, 20, 150, 14, 7, 'fill="#1a2332"')}${words(160, 76, 'Enable HTTPS / Serve', `${middle} font-weight="600"`)}${hot(105, 100, 110, 38, 'Enable')}`, 'De knop Enable op de site van Tailscale'),
  open: draw(phone(`${words(160, 54, 'Telefoon koppelen', `${middle} font-size="10"`)}${box(120, 66, 80, 24, 6, 'fill="#1a2332"')}${words(160, 82, 'code', `${middle} fill="#94a3b8"`)}${box(120, 98, 80, 24, 6, 'fill="#1a2332"')}${words(160, 114, 'pincode', `${middle} fill="#94a3b8"`)}${hot(120, 132, 80, 28, 'Koppel')}`), 'De pagina op je telefoon waar je de code invult'),
  done: draw(phone(`${hot(120, 116, 80, 50, 'Praat', 12)}${box(120, 40, 80, 50, 6, 'fill="#1a2332"')}<path d="M136 66l14 13 26-28" stroke="#13a47c" stroke-width="6"/>`), 'De knop om te praten op je telefoon'),
}

/**
 * What each step says. `say` is the short form, for the bar and the window. `now` is what was found
 * out: { link, address, code, off, away, message }.
 */
export const STEPS = {
  install: {
    title: 'Zet Tailscale op je pc',
    say: () => 'Telefoonhulp, stap 1 van 5: zet Tailscale op je pc. De knop staat op je scherm.',
    intro: 'Tailscale is een gratis programma. Het maakt een eigen lijntje tussen jouw pc en jouw telefoon. Niemand anders kan erbij.',
    lines: () => ['Klik op de knop hieronder.', 'Klik op die site op <b>Download</b> en open het bestand dat je krijgt.', 'Klik op <b>Install</b>.'],
    button: () => ['Naar Tailscale', 'https://tailscale.com/download/windows'],
  },
  start: {
    title: 'Log in bij Tailscale op je pc',
    say: ({ off }) => (off ? 'Telefoonhulp, stap 2 van 5: zet Tailscale aan op je pc.' : 'Telefoonhulp, stap 2 van 5: log in bij Tailscale op je pc.'),
    lines: ({ off }) => ['Kijk rechtsonder naast de klok. Klik op het icoon met de <b>puntjes</b>. Zie je het niet? Klik eerst op het pijltje <b>^</b>. Staat het daar ook niet? Open dan Tailscale in het Startmenu.', ...(off ? ['Klik op <b>Connect</b>. Dan gaat Tailscale aan.'] : ['Klik op <b>Log in</b>.', 'Kies Google, Microsoft of Apple. Onthoud welke, want op je telefoon neem je <b>dezelfde</b>.', 'Zie je de knop <b>Connect</b>? Klik daar dan op.'])],
    button: ({ link }) => (link ? ['Log in', link] : null),
  },
  phone: {
    title: 'Zet Tailscale op je telefoon',
    say: () => 'Telefoonhulp, stap 3 van 5: zet Tailscale op je telefoon. Scan de code op je scherm.',
    lines: () => ['Richt de camera van je telefoon op dit blokje. Open de link.', 'Installeer de app <b>Tailscale</b> en open hem.', 'Log in met <b>hetzelfde account</b> als op je pc.', 'Vraagt je telefoon of hij een VPN mag maken? Zeg <b>ja</b>. Dat is het lijntje naar je pc.', 'De schakelaar in de app moet <b>aan</b> staan.'],
    code: () => FOR_ANY_PHONE,
  },
  allow: {
    title: 'Geef één keer toestemming',
    intro: 'Tailscale wil weten of je pc een pagina aan je telefoon mag laten zien. Alleen jouw apparaten zien die pagina.',
    say: () => 'Telefoonhulp, stap 4 van 5: geef Tailscale één keer toestemming. De knop staat op je scherm.',
    lines: () => ['Klik op de knop hieronder.', 'Klik op die site op <b>Enable</b>.', 'Kom hier terug. Ik ga vanzelf verder. Dat kan een minuutje duren.'],
    button: ({ link }) => ['Toestemming geven', link],
  },
  open: {
    title: 'Open Reflow Dive op je telefoon',
    say: ({ address }) => `Telefoonhulp, stap 5 van 5: open op je telefoon ${address} en vul de code van je scherm in.`,
    lines: ({ code, away }) => [...(away ? ['<em>Ik zie je telefoon nu niet. Open op je telefoon de app Tailscale en zet de schakelaar aan.</em>'] : []), 'Richt de camera van je telefoon op dit blokje. Open de link.', `Vul deze code in: <strong>${safe(code)}</strong>`, 'Kies zelf een pincode van minstens 6 cijfers.', 'Sta toe dat de pagina je microfoon gebruikt.'],
    code: ({ address }) => address,
  },
  done: {
    title: 'Klaar',
    say: () => 'Je telefoon is gekoppeld.',
    lines: () => ['Houd op je telefoon de oranje knop vast en praat. Laat los als je klaar bent.', 'Zet de pagina op je beginscherm. <b>Android:</b> de drie puntjes, dan <b>Toevoegen aan startscherm</b>. <b>iPhone:</b> het deelknopje, dan <b>Zet op beginscherm</b>.', 'Je pc moet aan staan, en Reflow Dive ook. En Tailscale moet aan staan op allebei.'],
  },
  problem: {
    title: 'Dit lukte niet',
    say: ({ message }) => `De telefoon gaat niet aan. ${message}`,
    lines: ({ message }) => [safe(message), 'Ik probeer het zo vanzelf nog een keer.'],
  },
  over: { title: 'Gestopt', say: () => 'De telefoonhulp is gestopt.', lines: () => ['Wil je verder? Zeg of typ: <b>telefoon aan</b>.'] },
}
const ORDER = ['install', 'start', 'phone', 'allow', 'open']

const STYLE = `:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#131c2b;color:#f4f4f5;font:19px/1.5 Inter,"Segoe UI",sans-serif;display:grid;place-items:center;padding:24px}
main{width:min(880px,100%);background:#1a2332;border:1px solid #334155;border-radius:22px;padding:34px 38px}header{display:flex;align-items:center;gap:14px;color:#a1a1aa;font-size:16px}header img{width:40px;height:40px}header b{color:#f4f4f5;font-size:18px}
.steps{margin-left:auto;display:flex;gap:7px}.steps i{width:32px;height:7px;border-radius:4px;background:#334155}.steps .past{background:#13a47c}.steps .now{background:#f7951d}
h1{font-size:33px;line-height:1.2;margin:26px 0 4px}.nth{color:#f7951d;font-weight:700;margin:26px 0 -20px}section{display:grid;grid-template-columns:minmax(0,1fr) 270px;gap:36px;align-items:center}ol{padding-left:27px;margin:18px 0}li{margin:9px 0}li::marker{color:#f7951d;font-weight:700}
strong{display:inline-block;font-size:30px;letter-spacing:4px;background:#0b1220;border-radius:10px;padding:2px 14px;font-variant-numeric:tabular-nums}em{font-style:normal;color:#ffb86b}
.qr{background:#fff;border-radius:16px;padding:8px}.qr svg,.picture svg{display:block;width:100%}.address{font-size:14px;color:#a1a1aa;overflow-wrap:anywhere;text-align:center;margin-top:9px}
a.main{display:inline-block;background:#f7951d;color:#020617;font-weight:700;text-decoration:none;border-radius:13px;padding:14px 26px;margin:4px 0 8px}a.main:focus-visible{outline:3px solid #fff;outline-offset:3px}footer{color:#a1a1aa;font-size:15px;margin-top:18px;border-top:1px solid #334155;padding-top:16px}@media(max-width:700px){section{grid-template-columns:1fr}main{padding:24px}}`

/** The page for one step. `icon` is an address of a picture, `version` makes an open page look again. */
export function helpPage(step, now = {}, { icon = '', version = 0 } = {}) {
  const { title, intro, lines, button, code } = STEPS[step]
  const place = step === 'done' ? ORDER.length : ORDER.indexOf(step)
  const [label, link] = button?.(now) ?? []
  const scan = code?.(now)
  // Only the real site of Tailscale is ever behind a button.
  const good = link && /^https:\/\/(?:login\.)?tailscale\.com\//.test(link)
  const picture = PICTURES[step] ?? ''
  return `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Reflow Dive op je telefoon</title><style>${STYLE}</style></head><body><main>
<header>${icon ? `<img src="${safe(icon)}" alt="">` : ''}<span><b>Reflow Dive</b><br>op je telefoon</span><span class="steps" aria-hidden="true">${ORDER.map((_, i) => `<i class="${i < place ? 'past' : i === place ? 'now' : ''}"></i>`).join('')}</span></header>
${place >= 0 && place < ORDER.length ? `<p class="nth">Stap ${place + 1} van ${ORDER.length}</p>` : ''}<h1>${safe(title)}</h1>
<section><div>${intro ? `<p>${intro}</p>` : ''}<ol>${lines(now).map((line) => `<li>${line}</li>`).join('')}</ol>${good ? `<a class="main" href="${safe(link)}" target="_blank" rel="noreferrer">${safe(label)}</a>` : ''}</div>
<div>${scan ? `<div class="qr">${qrSvg(scan)}</div><p class="address">${safe(scan)}</p>` : `<div class="picture">${picture}</div>`}</div></section>
${step === 'done' || step === 'over' ? '' : '<footer>Laat deze pagina open. Ik kijk zelf of het gelukt is, en laat dan de volgende stap zien.</footer>'}
</main><script>function hulp(v){if(v!==${Number(version)})location.reload()}setInterval(function(){var s=document.createElement('script');s.src='telefoonhulp.js?'+Date.now();s.onload=s.onerror=function(){s.remove()};document.head.append(s)},1500)</script></body></html>`
}

let version = Date.now()
/** Writes the page, and tells the one that is open to look again. Gives the path. */
export function writeHelp(step, now, icon) {
  version++
  writeFileSync(PAGE, helpPage(step, now, { icon, version }))
  writeFileSync(MARK, `hulp(${version})\n`)
  return PAGE
}
/** An old page holds an old code. */
export function clearHelp() {
  for (const file of [PAGE, MARK]) if (existsSync(file)) rmSync(file, { force: true })
}
