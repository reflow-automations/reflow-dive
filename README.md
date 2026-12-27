# Reflow Dive

![Reflow Dive: praat Nederlands tegen je Windows-pc, en hij doet het](assets/reflow-dive.png)

*The house and the sun were drawn by Reflow Dive itself, in Paint, on two commands.*

**A free alternative to OpenAI's Skydive, for Windows, that works with your own Claude.** Made by
[Reflow Automations](https://reflowautomations.nl).

Talk to your Windows PC and it does what you say. "Open n8n and find the invoice workflow", "put
Slack on the left", "draw a house in Paint", "answer Sanne that Thursday is fine". It sees your
screen and uses the mouse and keyboard, as you would.

**It listens and answers in Dutch.** English commands partly work. There is no full English version yet.

| | |
| --- | --- |
| **Price** | The program is free and open source. You pay only for your own Claude, by plan or API key |
| **Works on** | Windows 10 and 11, in any program or site |
| **Brain** | Claude, through the Claude Code on your own PC |
| **Ears** | Whisper, on your own PC. The sound goes nowhere |
| **Also** | From your phone, over your own Tailscale network |

> **Unofficial, and early.** Powered by Claude, but not made, endorsed by or connected to Anthropic, OpenAI
> (Skydive is theirs) or the DeskDive project. It was made for one PC with Windows 11. Nobody has tried it on many
> others. Use it at your own risk, and stay with it while it works.

It started from an open source program for the Mac. Most of it is new: Windows, Dutch, the phone, the
safety questions, drawing, files and sites. See [Credits](#credits).

## In het kort

Een gratis alternatief voor Skydive, voor Windows, dat werkt met je eigen Claude.
Praat Nederlands tegen je Windows-pc. Hij klikt, typt, tekent en opent wat jij zegt. Voor versturen,
verwijderen en betalen vraagt hij eerst je ja. Je gebruikt je eigen Claude: jouw account, jouw kosten.

## Your own Claude

Nobody shares an account. There is no key and no login in this code.

- It runs the Claude Code that **you** installed and signed in to. Everything counts for **your** account.
- It never asks for, reads or stores your Claude login.
- **With an API key:** set `CLAUDE_DIVE_USE_API_KEY` to `1` and `ANTHROPIC_API_KEY` to your key in your
  own Windows variables. Without the first one a key is never used, so it cannot cost money by surprise.

Anthropic asks makers of programs with the Claude Agent SDK to use API keys, and does not let them
offer the login of claude.ai in their program. Read
[their rules](https://code.claude.com/docs/en/legal-and-compliance) and decide what fits you.

## Install

You need 64-bit Windows 10 or 11, a microphone, and a Claude account or API key. Allow about
10 GB of space and some patience: it builds the motor from source.

```powershell
git clone https://github.com/reflow-automations/reflow-dive
cd reflow-dive
powershell -ExecutionPolicy Bypass -File install.ps1
```

It shows what it will install and asks first. It needs no administrator rights, and puts
everything in `~\.claude-dive`. Its own downloads have a fixed version and a hash, and it does not update
itself. When they are missing, Node.js and ffmpeg come from winget and Claude Code from Anthropic. Those have
no hash of ours, and Claude Code does update itself.

1. Run `claude` once and sign in.
2. Open a new window and run `dive`.
3. Talk. **"Stop"** stops it. Say something else, and it leaves the steps that are left and listens to that first. Touching the mouse pauses it. Ctrl+Alt+M turns the microphone on or off, and "start
   jezelf opnieuw" starts it afresh.

A video card from NVIDIA makes the listening much better: run `videokaart.ps1`. With a second, quick speech model
Claude can also begin while you take a breath. The script downloads nothing: it uses the models that are on your PC
already (`faster-whisper-large-v3` and `faster-whisper-large-v3-turbo`), and says so when one is missing. To start with Windows,
run `autostart.ps1`, and `autostart.ps1 -Uit` to undo that.

## What goes where

- Speech becomes text on your own PC. The sound is not sent anywhere.
- What you said, **pictures of your screen**, names of buttons and titles of open windows go to Claude,
  with each command. Close what is private first.
- To be quick, Claude can get your words in a short pause, before you have finished the sentence. It does nothing with them
  until the sentence is over, apart from bringing a program to the front that you asked for. When you go on talking, it starts again with the whole sentence, and
  that uses a little more of your plan.
- It keeps no conversations. A log of its steps is in `~\.claude-dive\log.txt`, on your PC only. The
  text that it types can be in there too.

## Safety

- It asks for your yes before it sends, deletes for good, buys or starts an unknown program. What you can take
  back, such as erasing in a drawing or Enter in a sheet, it just does.
- It does not type in the Start menu, the Run box or password fields.
- **Commands.** Ask for one in PowerShell or Windows Terminal, and it shows you the whole line first. Only after your
  yes it runs exactly that line. It asks this every time.
- **Bypass.** Say "bypass aan", or press Bypass in the bar or on your phone, and it stops asking before it sends or
  deletes. The bar gets an orange edge, and after an hour it goes off by itself. Paying is still asked, and so is a command or starting a program.
  Only you can switch it on: not with Haiku, and by voice not while a video or music plays. A page or mail that misleads Claude can do more harm while it is on, so switch it
  off when you are done.
- Touching the mouse or keyboard pauses it.

**This is a safety net, not a wall.** A button without a name can slip through, and a page or a mail can
try to mislead Claude. With the microphone on, anybody in the room can give commands and say yes.
Do not use it on a PC where a mistake costs a lot.

## Your own names and sites

In `~\.claude-dive\namen.txt`, one on each line:

```
n8n = https://n8n.example.com
excel = LibreOffice Calc
nooit tonen = 1Password
```

## From your phone

It works over your own [Tailscale](https://tailscale.com) network, never on the open internet. Say or type
`telefoon aan` at the PC. A page opens that shows what is still missing, one step at a time.

### Op je telefoon, stap voor stap

Je hebt het gratis programma **Tailscale** nodig, op je pc en op je telefoon. Dat maakt een eigen lijntje tussen die
twee. Niemand anders kan erbij. Je hoeft dit maar één keer te doen, en het duurt ongeveer tien minuten.

Zeg of typ op je pc: **telefoon aan**. Er opent een pagina die je helpt. Hij kijkt zelf wat al klaar is, en gaat
vanzelf naar de volgende stap.

**1. Zet Tailscale op je pc.** Download het op [tailscale.com/download](https://tailscale.com/download/windows) en installeer het.

<img src="assets/telefoon/stap-1.png" width="620" alt="Stap 1: Tailscale op je pc zetten">

**2. Log in.** Klik rechtsonder naast de klok op het icoon met de puntjes, en dan op Log in. Kies Google, Microsoft of
Apple. Onthoud welke.

<img src="assets/telefoon/stap-2.png" width="620" alt="Stap 2: inloggen bij Tailscale op je pc">

**3. Zet Tailscale op je telefoon.** Scan de QR-code op je scherm, installeer de app en log in met **hetzelfde account**.
Vraagt je telefoon of er een VPN mag komen? Zeg ja. Dat is het lijntje naar je pc.

<img src="assets/telefoon/stap-3.png" width="620" alt="Stap 3: Tailscale op je telefoon zetten">

**4. Geef één keer toestemming.** Klik op de knop, en op de site van Tailscale op Enable.

<img src="assets/telefoon/stap-4.png" width="620" alt="Stap 4: toestemming geven bij Tailscale">

**5. Open de pagina op je telefoon.** Scan de tweede QR-code, vul de code van je scherm in en kies een pincode.

<img src="assets/telefoon/stap-5.png" width="620" alt="Stap 5: de pagina openen en de code invullen">

Klaar. Houd de oranje knop vast en praat. Vanaf nu gaat de telefoon vanzelf aan als Reflow Dive start.
De microfoon van je pc blijft ook aan. Zijn er anderen in de kamer? Zeg dan **microfoon uit**. Zet de pagina op je beginscherm, dan werkt hij als een app.

<img src="assets/telefoon/telefoon.png" width="300" alt="Reflow Dive op een telefoon">

| Werkt het niet? | Doe dit |
| --- | --- |
| De pagina opent niet | Kijk of de schakelaar in de app Tailscale aan staat, op je telefoon |
| Je pc reageert niet | Je pc moet aan staan, en Reflow Dive moet draaien |
| Nog een telefoon erbij, of een nieuwe | Zeg op je pc: **koppel mijn telefoon** |
| Telefoon kwijt | Typ op je pc in het venster van Reflow Dive: `telefoon weg` |

## Tests

`npm ci`, then `node --test tests/`. They touch nothing on the computer. `tests/opdrachten.mjs` gives Claude spoken commands on
made-up screens, and uses your Claude account. See its [README](tests/opdrachten/README.md).

## Remove it

Run `autostart.ps1 -Uit`, close Reflow Dive, and delete `~\.claude-dive`.

## Credits

- [Claude Dive](https://github.com/charlesdove977/claude-dive) by Charles Dove: the program for the Mac that this started
  from. For a Mac, use that one. Some folders and settings here still have its name.
- [DeskDive](https://github.com/lymvista/DeskDive) by the DeskDive contributors: seeing, clicking and typing. Changed
  here, see [CHANGES.md](CHANGES.md).
- [faster-whisper](https://github.com/SYSTRAN/faster-whisper): speech to text.

Lessons, but no code, came from reading other open programs of this kind:
[opensky](https://github.com/saadkamal/opensky), [localdive](https://github.com/EschatiaLabs/localdive),
[divemakeup](https://github.com/web-casa/divemakeup), [WinFall](https://github.com/Cogntix/winfall) and
[StarDive](https://github.com/starixs/StarDive). They are worth a look too, also if you do not speak Dutch.

[MIT](LICENSE-MIT) or [Apache 2.0](LICENSE-APACHE), as you like. See [NOTICE](NOTICE) and
[THIRD_PARTY_LICENSES](THIRD_PARTY_LICENSES). The name and logo of Reflow are not part of that licence: give your
own version a name of its own.
