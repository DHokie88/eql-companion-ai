// Rebuild the independent class-mask reference from Ruby's public live item index.
// Run manually. Never send a player name, log or inventory.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const base = 'https://eqlegendsruby.org'
async function download(path) {
  const response = await fetch(base + path, { redirect: 'error', signal: AbortSignal.timeout(30000) })
  if (!response.ok) throw new Error(String(response.status))
  return response.text()
}
const build = /base:"\/b\/([a-f0-9]+)\/"/.exec(await download('/build.js'))?.[1]
if (!build) throw new Error('Ruby live build missing')
const text = await download('/b/' + build + '/items.json')
const { classes, items } = JSON.parse(text)
if (classes.join(' ') !== 'WAR CLR PAL RNG SHD DRU MNK BRD ROG SHM NEC WIZ MAG ENC BST BER' || items.length < 4000) throw new Error('Unexpected Ruby index')
const wiki = JSON.parse(readFileSync('src/main/data/items.json', 'utf8')).items
const masks = new Map()
for (const row of items) {
  const name = row[1].trim().toLowerCase()
  const mask = row[15]
  if (!row[16] || !Number.isInteger(mask) || mask <= 0 || mask > 65535) continue
  if (!Object.hasOwn(wiki, name)) continue
  masks.set(name, masks.has(name) && masks.get(name) !== mask ? null : mask)
}
const matches = Object.fromEntries([...masks].filter(([, value]) => value !== null).sort(([a], [b]) => a < b ? -1 : 1))
if (Object.keys(matches).length < 1000) throw new Error('Insufficient exact item matches')
const snapshot = { build, sha256: createHash('sha256').update(text).digest('hex'), classes, matches }
writeFileSync('src/shared/rubyClasses.json', JSON.stringify(snapshot) + '\n')
console.log(items.length, Object.keys(matches).length, build)
