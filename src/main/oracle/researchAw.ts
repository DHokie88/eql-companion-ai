import { execFile } from 'node:child_process'
import { oracleConnection, type OracleConnection } from '../../shared/oracle'
import { suppliedPage } from './publicPlan'
import { asArray, asRecord, asString, parseJson } from './research/evidence'

// Only the established SSH alias can reach the council search service. http.client
// neither follows redirects nor consults proxy environment variables on aw.
const program = `python3 -c 'import http.client,json,sys,urllib.parse
q = json.load(sys.stdin)
params = urllib.parse.urlencode({"format":"json", "q":q, "engines":"duckduckgo,bing"})
conn = http.client.HTTPConnection("127.0.0.1", 8081, timeout=4)
conn.request("GET", "/search?" + params)
res = conn.getresponse()
if res.status != 200: sys.exit(1)
sys.stdout.buffer.write(res.read(512001))'`

function ssh(args: string[], input: string, signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const fail = (status = 'unavailable'): void => reject(new Error(`Search ${status}. Check aw SSH and its local SearXNG service.`))
    const child = execFile('ssh', args, { windowsHide: true, timeout: 5400, maxBuffer: 512_000, signal },
      (error, stdout, stderr) => {
        if (error) {
          // Never surface remote diagnostics, which may contain query or private data.
          if (/permission denied|host key/i.test(stderr)) fail('refused')
          else fail()
        } else resolve(stdout)
      })
    child.stdin?.on('error', fail).end(input)
  })
}

function searchLinks(text: string): string[] {
  const results = asArray(asRecord(parseJson(text))?.results)
  if (!results) throw new Error('Search unavailable.')
  const links = new Set<string>()
  let unavailable = false
  for (const row of results.slice(0, 20)) {
    const link = asString(asRecord(row)?.url)
    if (!link?.startsWith('https://') || link.length > 500) { unavailable = true; continue }
    unavailable = true
    const url = suppliedPage(link, [])
    if (url) links.add(url)
    if (links.size === 4) break
  }
  if (unavailable && !links.size) throw new Error('Search unavailable.')
  return [...links]
}

/** Only called for the worker's public terms, after an explicit discovery opt-in. */
export async function searchAw(config: OracleConnection | null, query: string, signal: AbortSignal, run = ssh): Promise<string[]> {
  signal.throwIfAborted()
  const connection = oracleConnection(config)
  if (connection.host !== 'aw' || connection.loopbackPort !== undefined || !/^[a-zA-Z][a-zA-Z0-9 ',:()-]{1,119}$/.test(query)) {
    throw new Error('Search requires a trusted aw SSH connection and public game terms.')
  }
  const args = ['-T', '-a', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=3',
    '-o', 'ClearAllForwardings=yes', 'aw', program]
  const text = await run(args, JSON.stringify(`EverQuest Legends ${query}`), signal)
  signal.throwIfAborted()
  if (!searchLinks(text).length) throw new Error('Search returned no usable public link.')
  return searchLinks(text)
}