import { lookup } from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import { BlockList, isIP, type LookupFunction } from 'node:net'

import { siteUrl } from '@/lib/siteUrl'

import { doiOf, type Outcome } from './rules'

/*
 * One look at one link. The addresses are typed by staff and fetched by the server, so the
 * request must not reach what only the server can (SSRF): each address a name resolves to is
 * checked where the socket connects, on every redirect, and only public ones on the web's own
 * ports are contacted. Only the answer's status is read, never its body.
 *
 * DOIs are asked of the DOI registry's own API, not followed: most publishers refuse robots,
 * and what matters is that the DOI is registered.
 */

const TIMEOUT_MS = 15_000
const MAX_REDIRECTS = 8

const reserved = new BlockList()
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
] as const)
  reserved.addSubnet(net, bits, 'ipv4')
// Inside 2000::/3: tunnels that carry an IPv4 address, and documentation ranges.
for (const [net, bits] of [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
] as const)
  reserved.addSubnet(net, bits, 'ipv6')
const globalV6 = new BlockList()
globalV6.addSubnet('2000::', 3, 'ipv6')

/** An address on the public internet. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address)
  if (family === 4) return !reserved.check(address, 'ipv4')
  if (family === 6) return globalV6.check(address, 'ipv6') && !reserved.check(address, 'ipv6')
  return false
}

const NOT_PUBLIC = 'ENOTPUBLIC'

type Guard = { address: (ip: string) => boolean; port: (port: string) => boolean }
const PUBLIC_ONLY: Guard = {
  address: isPublicAddress,
  port: (port) => port === '' || port === '80' || port === '443',
}

/** DNS for the socket itself, so the address checked is the address connected to. */
const guardedLookup =
  (guard: Guard): LookupFunction =>
  (hostname, options, callback) => {
    lookup(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) return callback(error, '', 0)
      if (!addresses.length || !addresses.every((a) => guard.address(a.address))) {
        return callback(Object.assign(new Error(NOT_PUBLIC), { code: NOT_PUBLIC }), '', 0)
      }
      if (options.all) callback(null, addresses)
      else callback(null, addresses[0].address, addresses[0].family)
    })
  }

type Answer = { status: number; location?: string }

function ask(url: URL, guard: Guard, signal: AbortSignal): Promise<Answer> {
  // A numeric host never goes through DNS.
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (!guard.port(url.port) || (isIP(host) && !guard.address(host))) {
    return Promise.reject(Object.assign(new Error(NOT_PUBLIC), { code: NOT_PUBLIC }))
  }
  return new Promise((resolve, reject) => {
    const request = (url.protocol === 'https:' ? https : http).request(
      url,
      {
        method: 'GET',
        agent: false,
        lookup: guardedLookup(guard),
        signal,
        headers: {
          'User-Agent': `Mozilla/5.0 (compatible; Muakepedia link check; +${siteUrl()})`,
          Accept: 'text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8',
          'Accept-Language': 'ar,en;q=0.8',
        },
      },
      (response) => {
        resolve({ status: response.statusCode ?? 0, location: response.headers.location })
        response.destroy()
      },
    )
    request.on('error', reject)
    request.end()
  })
}

const CERTIFICATE = /CERT|SELF_SIGNED|UNABLE_TO_|ERR_TLS|EPROTO/

function failure(error: unknown): Outcome {
  const code = String((error as { code?: unknown } | null)?.code ?? '')
  if (code === NOT_PUBLIC) return { ok: false, reason: 'address' }
  // ENOTFOUND is the resolver's own "no such name"; EAI_AGAIN is it not answering.
  if (code === 'ENOTFOUND') return { ok: false, reason: 'noHost' }
  if (CERTIFICATE.test(code)) return { ok: false, reason: 'certificate' }
  return { ok: false, reason: 'unreachable' }
}

function verdict(http: number): Outcome {
  if (http >= 200 && http < 400) return { ok: true, http }
  if (http === 404 || http === 410) return { ok: false, reason: 'notFound', http }
  return { ok: false, reason: http >= 500 ? 'server' : 'refused', http }
}

async function probePage(start: string, guard: Guard): Promise<Outcome> {
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  try {
    let url = new URL(start)
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const { status, location } = await ask(url, guard, signal)
      if (status < 300 || status >= 400 || !location) return verdict(status)
      const next = new URL(location, url)
      if (next.protocol !== 'http:' && next.protocol !== 'https:') {
        return { ok: false, reason: 'redirects', http: status }
      }
      url = next
    }
    return { ok: false, reason: 'redirects' }
  } catch (error) {
    return failure(error)
  }
}

/** https://www.doi.org/doi-handbook/HTML/rest-api.html: 1 found, 100 not registered. */
async function probeDoi(doi: string, fetcher: typeof fetch): Promise<Outcome> {
  try {
    const response = await fetcher(
      `https://doi.org/api/handles/${encodeURIComponent(doi)}?type=URL`,
      {
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    )
    const body = (await response.json().catch(() => null)) as { responseCode?: number } | null
    if (body?.responseCode === 100) return { ok: false, reason: 'noDoi', http: response.status }
    // 200: registered, though with no address of that type.
    if (body?.responseCode === 1 || body?.responseCode === 200) return { ok: true }
    return { ok: false, reason: 'server', http: response.status }
  } catch {
    return { ok: false, reason: 'unreachable' }
  }
}

/** Checks one link. `guard` and `fetcher` are for tests, whose server is on this machine. */
export function probe(
  url: string,
  { guard = PUBLIC_ONLY, fetcher = fetch }: { guard?: Guard; fetcher?: typeof fetch } = {},
): Promise<Outcome> {
  const doi = doiOf(url)
  return doi ? probeDoi(doi, fetcher) : probePage(url, guard)
}
