// Run with: node --test tests/
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { test } from 'node:test'
import { details, isClear, lineOf, listFiles, pick, pickProgram, startsSomething } from '../src/files.mjs'

const folder = mkdtempSync(join(tmpdir(), 'dive-files-'))
process.on('exit', () => rmSync(folder, { recursive: true, force: true }))
const put = (path, days = 100) => {
  const file = join(folder, path)
  mkdirSync(join(file, '..'), { recursive: true })
  writeFileSync(file, 'x'.repeat(2000))
  utimesSync(file, new Date(), new Date(Date.now() - days * 864e5))
}
put('Klanten/Krans Tuinen/Offerte Krans v2.pdf', 3)
put('Klanten/Krans Tuinen/Offerte Krans v1.pdf', 40)
put('Klanten/Krans Tuinen/notities.txt')
put('Klanten/Bakker/Offerte Bakker.pdf')
put('Downloads/scan0012.pdf', 0)
put('Downloads/IMG_2231.jpg', 1)
put('Foto/vakantie Zeeland 2025.jpg')
put('project/node_modules/krans/offerte.pdf')
put('project/.git/offerte krans')
put('Muziek/krans.mp3')
put('Tools/maker-5.2/maker.exe')
put('Tools/maker-5.2/lib/sub/maker.exe')
put('Tools/maker-5.2/maker-launcher.exe')
put('Sleutels/server.pem')
const paths = await listFiles([folder])
const names = (said) => details(pick(paths, said), said).map(({ path }) => basename(path))

test('a file by the words in its name and its folder', () => {
  assert.deepEqual(names('de offerte van Krans').slice(0, 2), ['Offerte Krans v2.pdf', 'Offerte Krans v1.pdf'])
  assert.deepEqual(names('notities krans'), ['notities.txt'])
  assert.equal(names('map van krans tuinen')[0], 'Krans Tuinen')
  assert.deepEqual(names('foto zeeland'), ['vakantie Zeeland 2025.jpg'])
  assert.deepEqual(names('iets wat er niet is'), [])
})

test('a name that was heard wrong, and the newest one', () => {
  assert.equal(names('offerte crans')[0], 'Offerte Krans v2.pdf')
  assert.equal(names('de laatste pdf')[0], 'scan0012.pdf')
  assert.equal(names('mijn nieuwste foto')[0], 'IMG_2231.jpg')
})

test('nothing out of the folders of programs, and nothing for only small words', () => {
  assert.ok(![...paths].some((path) => /node_modules|\.git/.test(path)))
  assert.equal(paths.count, [...paths].length)
  assert.deepEqual(names('het bestand van mijn'), [])
})

test('a line says which, where and when, and a program is known as one', () => {
  const [first] = details(pick(paths, 'offerte krans'), 'offerte krans')
  assert.match(lineOf(first, 0), /^1\. "Offerte Krans v2\.pdf" in .*Krans Tuinen, \d+ \S+ \d{4}, 2 kB$/)
  for (const path of ['a.exe', 'b.bat', 'c.lnk', 'd.ps1', 'e.py', 'f.xlsm', 'g.html', 'h', 'i.weird']) assert.ok(startsSomething(path), path)
  for (const path of ['a.pdf', 'b.JPG', 'c.xlsx', 'd.mp4', 'e.txt', 'f.blend']) assert.ok(!startsSomething(path), path)
})

test('one clear winner is opened at once, and two that look alike are not', () => {
  const found = (said) => details(pick(paths, said), said)
  assert.ok(isClear(found('notities krans'), 'notities krans'))
  assert.ok(isClear(found('de laatste offerte'), 'de laatste offerte'))
  assert.equal(names('de laatste offerte')[0], 'Offerte Krans v2.pdf')
  assert.ok(!isClear(found('offerte krans'), 'offerte krans'))
  assert.ok(!isClear([], 'niets'))
})

test('a program out of a zip is found by its whole name, and a file with a key is not found', () => {
  assert.deepEqual(pickProgram(paths, 'Maker').map(({ path }) => path.slice(folder.length + 1).replace(/\\/g, '/')).sort(), ['Tools/maker-5.2/lib/sub/maker.exe', 'Tools/maker-5.2/maker.exe'])
  assert.equal(basename(details(pickProgram(paths, 'maker'), '')[0].path), 'maker.exe')
  assert.ok(!details(pickProgram(paths, 'maker'), '')[0].path.includes('sub'))
  assert.deepEqual(pickProgram(paths, 'launcher'), [])
  assert.deepEqual(names('server sleutels').filter((name) => /pem/.test(name)), [])
})
