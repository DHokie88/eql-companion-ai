import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { get } from 'node:https'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { activateSnapshot, revision, snapshotUrls, verifiedJson } from './snapshot'

/** A separate, explicitly initiated package install. Fixed revision and destinations, no redirects or code. */
function download(url: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const request = get(url, { signal: AbortSignal.timeout(15000), agent: false }, response => {
      const chunks: Buffer[] = []
      let size = 0
      response.on('error', reject)
      if (response.statusCode !== 200) {
        response.destroy()
        reject(new Error('Reference host unavailable. Try again later.'))
        return
      }
      response.on('data', (chunk: Buffer) => {
        size += chunk.length
        if (size > 4_000_000) { response.destroy(new Error('Reference too large.')); return }
        chunks.push(chunk)
      })
      response.on('end', () => resolve(Buffer.concat(chunks)))
    })
    request.on('error', reject)
  })
}

export async function oracleFolder(profile: string): Promise<string> {
  const folder = join(await realpath(profile), 'oracle')
  await mkdir(folder, { recursive: true, mode: 0o700 })
  const st = await lstat(folder)
  if (st.isSymbolicLink() || !st.isDirectory() || await realpath(folder) !== folder) throw new Error('Unsafe Oracle folder.')
  return folder
}
const name = `reference-${revision}.json`
export async function restore(profile: string): Promise<boolean> {
  try {
    const path = join(await oracleFolder(profile), name)
    const st = await lstat(path)
    if (!st.isFile() || st.size > 8_000_000 || st.nlink !== 1) return false
    const parts = JSON.parse(await readFile(path, 'utf8')) as Record<string, string>
    activateSnapshot(new Map(snapshotUrls().map(([key]) => [key, Buffer.from(parts[key], 'base64')])))
    return true
  } catch { return false }
}

export async function install(profile: string, fetchPart = download): Promise<void> {
  const folder = await oracleFolder(profile)
  const parts = new Map<string, Buffer>()
  for (const [key, url] of snapshotUrls()) {
    if (parts.size) await delay(1050)
    const raw = await fetchPart(url)
    verifiedJson(key, raw)
    parts.set(key, raw)
  }
  if (await oracleFolder(profile) !== folder) throw new Error('Profile folder changed.')
  const temp = join(folder, `${randomUUID()}.tmp`)
  const encoded = Object.fromEntries([...parts].map(([key, raw]) => [key, raw.toString('base64')]))
  try {
    await writeFile(temp, JSON.stringify(encoded), { flag: 'wx', mode: 0o600 })
    await rename(temp, join(folder, name))
    activateSnapshot(parts)
  } finally { await rm(temp, { force: true }) }
}
