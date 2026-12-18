import { createHash } from 'node:crypto'

// No upstream executables or game assets in the release. Fetch immutable JSON only on explicit install.
export const revision = '3d6294942c89a5ff80f5e5d7088086440a9d2374'
const hashes = new Map([
  ['eqlbuilds/classes.json', '99dd5759f04090795b46b68717d0aebc1500c752657223d6b701a64c6c7394dc'],
  ['eqlbuilds/general-abilities.json', '72be3d9123aaff30b8d89d7722985ea2f01212ea2c469322923a8335c55ae495'],
  ['eqlbuilds/invocations.json', '3045b362530cfb14c2b02aaaa8f11a2f3edd13447edc539e429fea553b595ecf'],
  ['eqlbuilds/manifest.json', '6c216d8eb71dd50788f4d7d3142611c6f28246cb8f6feaef9d0dd6fbb36f9ee2'],
  ['eqlbuilds/meta.json', '9595b2c68a0f2bd828d003a60c89e975942b8756bc454388f05b5e76f765bb9b'],
  ['eqlbuilds/notes.json', '18d7d60e46e8bfa78cdf5575e918ff7f38633a265e1c6b84a289329b0ee44f2f'],
  ['eqlbuilds/races-inactive.json', '2ef0fc9174d7d4c18a2ed53529167084ee400a88a636ed533af970a00615c8c2'],
  ['eqlbuilds/races.json', 'd843d01132aacc357691668463774e4858485df110603fbdbe7e4b3a8b28b6eb'],
  ['eqlbuilds/stances.json', 'abb53d0649f06bdc664f1dd1ca1e48682d035624887f907b2b8bcf230e1e921c'],
  ['eql-wiki/manifest.json', '59e7b49e4a538c15d12e9b2559950ab20fe251d573875507c838c572b46b0057'],
  ['eql-wiki/commands.json', '34ac191f4ccc39bb2e9230249b24ddac91c8db1ad1550e461db428ee8c2b4a1d'],
  ['eql-client/commands.json', '086d3edffd29b71d90e1f74bcf307804f3bf0f977d729682587fa2f3d423f4c5'],
  ['eql-client/zones.json', '1ac49332c51fa115ffec9388f932484b4062f8618f12e9c477ab4dbe7c220a76'],
  ['eql-client/manifest.json', '6bae3beb09684d638db6d5a384875e9078c0a25c234297ce122a2d02aba2cbd2'],
  ['eql-client/races.json', 'b7f2d529d363af53a521035829071799253104dac5c73db5aadceaae47d954a1'],
])
export function snapshotUrls(): [string, string][] {
  return [...hashes.keys()].map(key => [key, `https://raw.githubusercontent.com/ArtSabintsev/everquest-legends-mcp/${revision}/src/data/${key}`])
}
export function verifiedJson(key: string, raw: Buffer): unknown {
  if (createHash('sha256').update(raw).digest('hex') !== hashes.get(key)) throw new Error('Unverified MCP snapshot.')
  return JSON.parse(raw.toString('utf8')) as unknown
}
let data = new Map<string, unknown>()
export function activateSnapshot(parts: Map<string, Buffer>): void {
  const next = new Map<string, unknown>()
  for (const key of hashes.keys()) {
    const raw = parts.get(key)
    if (!raw) throw new Error('Incomplete MCP snapshot.')
    next.set(key, verifiedJson(key, raw))
  }
  data = next
}
export function snapshotReady(): boolean { return data.size === hashes.size }
export function loadSnapshot(key: string): unknown {
  if (!data.has(key)) throw new Error('Install the optional EQL reference snapshot in Assistant settings.')
  return data.get(key)
}
