/**
 * Public URL and IP-address policy for the defensive web transport.
 *
 * The rule is conservative: only global unicast addresses and ordinary public
 * DNS names are allowed. Everything reserved, private, loopback, link-local,
 * multicast, documentation, 6to4/NAT64, or explicitly blocked is refused.
 */
import { isIP } from 'node:net'

export type PublicWebErrorCode =
  | 'invalid-url'
  | 'protocol'
  | 'credentials'
  | 'port'
  | 'host-blocked'
  | 'address-blocked'
  | 'dns'
  | 'redirect'
  | 'response'
  | 'timeout'
  | 'size'

export class PublicWebError extends Error {
  constructor(message: string, readonly code: PublicWebErrorCode) {
    super(message)
    this.name = 'PublicWebError'
  }
}

export interface ResolvedAddress {
  address: string
  family: 4 | 6
}

export interface PublicUrl {
  url: URL
  hostname: string
  port: string
  path: string
}

const BLOCKED_HOST_LABELS = new Set(['eq2', 'discord', 'ownedcore', 'reddit', 'mcpmarket'])
const BLOCKED_HOST_ROOTS = [
  'eq2.com',
  'eq2everquest.com',
  'discord.com',
  'discord.gg',
  'discordapp.com',
  'discordapp.net',
  'discord.gift',
  'discord.media',
  'discordcdn.com',
  'discordapp.io',
  'discordstatus.com',
  'discord.dev',
  'everquest2.com',
  'project1999.com',
  'ownedcore.com',
  'ownedcore.net',
  'reddit.com',
  'redditinc.com',
  'redditspace.com',
  'redditmail.com',
  'redd.it',
  'redditmedia.com',
  'redditstatic.com',
  'reddituploads.com',
  'mcpmarket.com'
]
const RESERVED_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.invalid',
  '.example',
  '.test',
  '.onion'
]

const IPV4_BLOCK_CIDRS = [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.0.2.0/24',
  '192.168.0.0/16',
  '198.18.0.0/15',
  '198.51.100.0/24',
  '203.0.113.0/24',
  '224.0.0.0/4',
  '240.0.0.0/4'
]

function ipv4Number(address: string): number | undefined {
  const parts = address.split('.')
  if (parts.length !== 4) return undefined
  let value = 0
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part) || Number(part) > 255) return undefined
    value = value * 256 + Number(part)
  }
  return value >>> 0
}

function inIpv4Cidr(address: string, cidr: string): boolean {
  const [base, prefixText] = cidr.split('/')
  const addressNumber = ipv4Number(address)
  const baseNumber = ipv4Number(base)
  const prefix = Number(prefixText)
  if (addressNumber === undefined || baseNumber === undefined || !Number.isInteger(prefix)) return false
  if (prefix < 0 || prefix > 32) return false
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0
  return (addressNumber & mask) === (baseNumber & mask)
}

function expandIpv6(address: string): number[] | undefined {
  const halves = address.split('::')
  if (halves.length > 2) return undefined
  const head = halves[0] === '' ? [] : halves[0].split(':')
  const tail = halves[1] === undefined || halves[1] === '' ? [] : halves[1].split(':')
  const groups = [...head, ...tail]
  if (groups.some(group => !/^[0-9a-f]{1,4}$/i.test(group))) return undefined
  const missing = 8 - groups.length
  if (missing < 0) return undefined
  const expanded = [...head, ...Array.from({ length: missing }, () => '0'), ...tail]
  return expanded.map(group => Number.parseInt(group, 16))
}

function isUnspecifiedOrLoopback(groups: number[]): boolean {
  if (groups.every(group => group === 0)) return true
  return groups.slice(0, 7).every(group => group === 0) && groups[7] === 1
}

function isSpecialIpv6FirstGroup(groups: number[]): boolean {
  const first = groups[0] ?? 0
  const second = groups[1] ?? 0
  if (first === 0x0064 && second === 0xff9b) return true // NAT64
  if (first === 0x0100) return true // discard-only
  if (first === 0x2002 || first === 0x3ffe || first === 0x3fff) return true // 6to4 / old 6bone
  if ((first & 0xfc00) === 0xfc00) return true // unique-local
  if ((first & 0xffc0) === 0xfe80) return true // link-local
  return first >= 0xff00 // multicast
}

function isSpecialIpv6_2001(groups: number[]): boolean {
  if (groups[0] !== 0x2001) return false
  const second = groups[1] ?? 0
  return second === 0x0002 || second === 0x0db8 || (second & 0xfff0) === 0x0010
}

function isSpecialIpv6(groups: number[]): boolean {
  if (groups.length !== 8) return true
  return isUnspecifiedOrLoopback(groups) || isSpecialIpv6FirstGroup(groups) || isSpecialIpv6_2001(groups)
}

/** Normalize an address literal, unfolding IPv4-mapped IPv6 into IPv4. */
export function normalizeAddress(raw: string): ResolvedAddress | undefined {
  const address = raw.trim().replace(/^\[|\]$/g, '')
  if (address.includes('%')) return undefined
  if (isIP(address) === 4) return { address, family: 4 }
  if (isIP(address) !== 6) return undefined
  if (/^::ffff:/i.test(address)) {
    const embedded = address.slice(':ffff:'.length + 1)
    return isIP(embedded) === 4 ? { address: embedded, family: 4 } : undefined
  }
  return { address, family: 6 }
}

export function isSafeAddress(value: ResolvedAddress | string): boolean {
  const address = typeof value === 'string' ? normalizeAddress(value) : value
  if (address === undefined) return false
  if (address.family === 4) return !IPV4_BLOCK_CIDRS.some(cidr => inIpv4Cidr(address.address, cidr))
  const groups = expandIpv6(address.address)
  if (groups === undefined) return false
  const first = groups[0] ?? 0
  if (first < 0x2000 || first > 0x3fff) return false
  return !isSpecialIpv6(groups)
}

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  if (host.split('.').some(label => BLOCKED_HOST_LABELS.has(label))) return true
  return BLOCKED_HOST_ROOTS.some(root => host === root || host.endsWith(`.${root}`))
}

function isReservedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  return host === 'localhost' || RESERVED_SUFFIXES.some(suffix => host.endsWith(suffix))
}

function parsePublicUrl(input: string): URL {
  if (typeof input !== 'string' || input.trim() === '') {
    throw new PublicWebError('A URL string is required.', 'invalid-url')
  }
  try {
    return new URL(input)
  } catch {
    throw new PublicWebError('The URL could not be parsed.', 'invalid-url')
  }
}

function checkProtocolAndCredentials(url: URL): void {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new PublicWebError('Only http and https URLs are allowed.', 'protocol')
  }
  if (url.username !== '' || url.password !== '') {
    throw new PublicWebError('URL credentials are not allowed.', 'credentials')
  }
}

function checkPort(url: URL): void {
  const defaultPort = url.protocol === 'https:' ? '443' : '80'
  if (url.port !== '' && url.port !== defaultPort) {
    throw new PublicWebError('Only default http/https ports are allowed.', 'port')
  }
}

function checkHostname(hostname: string): void {
  if (hostname === '') throw new PublicWebError('The URL has no host.', 'invalid-url')
  if (isBlockedHostname(hostname)) {
    throw new PublicWebError('This host or domain is blocked.', 'host-blocked')
  }
  const literal = normalizeAddress(hostname)
  if (isIP(hostname.replace(/^\[|\]$/g, '')) !== 0 || literal !== undefined) {
    if (literal === undefined || !isSafeAddress(literal)) {
      throw new PublicWebError('This IP address is not an allowed public address.', 'address-blocked')
    }
  } else if (!hostname.includes('.') || hostname.includes('..') || isReservedHostname(hostname)) {
    throw new PublicWebError('Reserved hostnames are not allowed.', 'host-blocked')
  }
}

/**
 * Validate a user- or model-supplied URL before any DNS or socket work.
 * The returned path already contains `URL.search`'s leading `?`, so callers
 * must not add another one.
 */
export function validatePublicUrl(input: string): PublicUrl {
  const url = parsePublicUrl(input)
  checkProtocolAndCredentials(url)
  checkPort(url)
  const hostname = url.hostname.toLowerCase()
  checkHostname(hostname)
  const defaultPort = url.protocol === 'https:' ? '443' : '80'
  return { url, hostname, port: url.port || defaultPort, path: `${url.pathname}${url.search}` }
}