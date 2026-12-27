/**
 * A QR code for an address, as an SVG. Made here, so no address goes to a site that draws them and there
 * is nothing to install. Bytes only, level M, up to 106 characters: enough for an address.
 */

/** For each version: how many bytes repair a block, and how many bytes of text each block holds. */
const VERSIONS = [null, [10, [16]], [16, [28]], [26, [44]], [18, [32, 32]], [24, [43, 43]], [16, [27, 27, 27, 27]]]

const EXP = []
const LOG = []
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x
  LOG[x] = i
  x = (x << 1) ^ (x & 128 ? 0x11d : 0)
}
const times = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0)

/** The bytes that repair a block that is damaged. */
function repair(data, count) {
  let divisor = [1]
  for (let i = 0; i < count; i++) divisor = [...divisor, 0].map((value, k) => value ^ times(k ? divisor[k - 1] : 0, EXP[i]))
  const rest = [...data, ...Array(count).fill(0)]
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i]
    if (lead) divisor.forEach((value, k) => (rest[i + k] ^= times(value, lead)))
  }
  return rest.slice(data.length)
}

function codewords(bytes, [fix, sizes]) {
  const room = sizes.reduce((a, b) => a + b)
  let bits = `0100${bytes.length.toString(2).padStart(8, '0')}${bytes.map((byte) => byte.toString(2).padStart(8, '0')).join('')}`
  bits += '0'.repeat(Math.min(4, room * 8 - bits.length))
  bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, '0')
  const all = bits.match(/.{8}/g).map((byte) => parseInt(byte, 2))
  for (let i = 0; all.length < room; i++) all.push(i % 2 ? 17 : 236)
  let at = 0
  const blocks = sizes.map((size) => all.slice(at, (at += size)))
  const mix = (lists) => Array.from({ length: Math.max(...lists.map((list) => list.length)) }, (_, i) => lists.map((list) => list[i]).filter((value) => value !== undefined)).flat()
  return [...mix(blocks), ...mix(blocks.map((block) => repair(block, fix)))]
}

const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2, (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2]

/** What makes a code hard to read: long rows, squares, lookalikes of a corner, too dark or too light. */
function trouble(grid) {
  const size = grid.length
  let sum = 0
  for (const rows of [grid, grid[0].map((_, x) => grid.map((row) => row[x]))]) {
    for (const row of rows) {
      const line = row.map(Number).join('')
      for (const [run] of line.matchAll(/0{5,}|1{5,}/g)) sum += run.length - 2
      sum += 40 * [...line.matchAll(/(?=10111010000|00001011101)/g)].length
    }
  }
  for (let y = 1; y < size; y++) for (let x = 1; x < size; x++) if (grid[y][x] === grid[y - 1][x] && grid[y][x] === grid[y][x - 1] && grid[y][x] === grid[y - 1][x - 1]) sum += 3
  const dark = grid.flat().filter(Boolean).length / size / size
  return sum + Math.floor(Math.abs(dark * 100 - 50) / 5) * 10
}

/** Rows of true for dark and false for light. */
export function qrGrid(text) {
  const bytes = [...new TextEncoder().encode(text)]
  const version = VERSIONS.findIndex((one) => one && one[1].reduce((a, b) => a + b) >= bytes.length + 2)
  if (version < 0) throw new Error('that is too long for this QR code')
  const size = 17 + 4 * version
  const grid = Array.from({ length: size }, () => Array(size).fill(false))
  const fixed = Array.from({ length: size }, () => Array(size).fill(false))
  const set = (x, y, dark) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return
    grid[y][x] = Boolean(dark)
    fixed[y][x] = true
  }
  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0)
    set(i, 6, i % 2 === 0)
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const far = Math.max(Math.abs(dx), Math.abs(dy))
      set(cx + dx, cy + dy, far !== 2 && far !== 4)
    }
  }
  if (version > 1) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(size - 7 + dx, size - 7 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
  // Level M is 00, so only the number of the mask is in here.
  const format = (mask) => {
    let rest = mask << 10
    for (let i = 14; i >= 10; i--) if ((rest >> i) & 1) rest ^= 0x537 << (i - 10)
    const bits = ((mask << 10) | rest) ^ 0x5412
    const bit = (i) => (bits >> i) & 1
    for (let i = 0; i <= 5; i++) set(8, i, bit(i))
    set(8, 7, bit(6))
    set(8, 8, bit(7))
    set(7, 8, bit(8))
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i))
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i))
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i))
    set(8, size - 8, true)
  }
  format(0)
  const bits = codewords(bytes, VERSIONS[version]).map((byte) => byte.toString(2).padStart(8, '0')).join('')
  let i = 0
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5
    for (let step = 0; step < size; step++) {
      const y = (right + 1) & 2 ? step : size - 1 - step
      for (const x of [right, right - 1]) if (!fixed[y][x]) grid[y][x] = bits[i++] === '1'
    }
  }
  // Up and down take turns, beginning with up on the right.
  const plain = grid.map((row) => [...row])
  let best = null
  for (const [number, flips] of MASKS.entries()) {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x]) grid[y][x] = plain[y][x] !== (flips(x, y) === 0)
    format(number)
    const cost = trouble(grid)
    if (!best || cost < best.cost) best = { cost, grid: grid.map((row) => [...row]) }
  }
  return best.grid
}

/** Dark on white with the empty edge that a camera needs, whatever colour is around it. */
export function qrSvg(text) {
  const grid = qrGrid(text)
  const size = grid.length + 8
  const path = grid.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR-code"><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path fill="#020617" d="${path}"/></svg>`
}
