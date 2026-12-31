import http from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { isPublicAddress, probe } from './probe'
import { checkableUrl, doiOf, doiUrl, nextState } from './rules'
import { findArchivedCopy } from './wayback'

/* The link checker's rules, its request, and what it asks of doi.org and the Wayback Machine. */

const now = new Date('2027-01-10T03:00:00Z')
const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000
const gone = { ok: false, reason: 'notFound', http: 404 } as const
const silent = { ok: false, reason: 'unreachable' } as const

describe('nextState', () => {
  it('calls a link broken only when two checks agree', () => {
    const first = nextState({ status: 'ok' }, gone, now)
    expect(first).toMatchObject({ status: 'unverified', failures: 1, httpStatus: 404 })
    expect(days(first.checkedAt, first.nextCheckAt)).toBeLessThan(1)
    const second = nextState(first, gone, new Date('2027-01-11T03:00:00Z'))
    expect(second).toMatchObject({
      status: 'broken',
      failures: 2,
      failingSince: now.toISOString(),
    })
  })

  it('never calls a refusal or a silence broken, however often it repeats', () => {
    let state = nextState({}, silent, now)
    for (let i = 0; i < 5; i++) {
      state = nextState(state, { ok: false, reason: 'refused', http: 403 }, now)
    }
    expect(state).toMatchObject({ status: 'unverified', failures: 0 })
  })

  it('keeps a broken link broken through a silence, and clears it when it answers', () => {
    const broken = { status: 'broken', failures: 2, failingSince: now.toISOString() } as const
    expect(nextState(broken, silent, now)).toMatchObject({ status: 'broken', failures: 2 })
    expect(nextState(broken, { ok: true, http: 200 }, now)).toMatchObject({
      status: 'ok',
      failures: 0,
      failingSince: null,
      reason: null,
    })
  })
})

describe('addresses', () => {
  it('checks web links only, without fragment or credentials', () => {
    expect(checkableUrl(' https://a.test/x?y=1#part ')).toBe('https://a.test/x?y=1')
    expect(checkableUrl('https://user:pass@a.test/')).toBe('https://a.test/')
    for (const other of ['mailto:a@b.c', '/مقالة/x', '#ref', '', null, 'https://']) {
      expect(checkableUrl(other), String(other)).toBeNull()
    }
    expect(checkableUrl(`https://a.test/${'x'.repeat(2000)}`)).toBeNull()
  })

  it('knows a DOI in a link, whatever characters it has', () => {
    for (const doi of ['10.1038/nature12373', '10.1002/(SICI)1097<1::AID-X>3.0.CO;2-#']) {
      const url = checkableUrl(doiUrl(doi))!
      expect(doiOf(url)).toBe(doi)
    }
    expect(doiOf('https://doi.org/')).toBeNull()
    expect(doiOf('https://example.org/10.1038/nature12373')).toBeNull()
  })

  it('tells public addresses from reserved ones', () => {
    for (const ip of ['93.184.216.34', '1.1.1.1', '2606:4700:4700::1111']) {
      expect(isPublicAddress(ip), ip).toBe(true)
    }
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.20.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '255.255.255.255',
      '::1',
      '::',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '64:ff9b::7f00:1',
      'fd00::1',
      'fe80::1',
      '2002:7f00:1::',
      '2001:db8::1',
      'localhost',
    ]) {
      expect(isPublicAddress(ip), ip).toBe(false)
    }
  })
})

describe('probe', () => {
  let server: http.Server
  let base: string
  const seen: string[] = []
  const redirects: Record<string, string> = {
    '/to-page': '/status/200',
    '/to-missing': '/status/404',
    '/to-private': 'http://10.0.0.1/',
    '/to-file': 'file:///etc/passwd',
    '/loop': '/loop',
  }
  // The test server is on this machine: let it through, and nothing else reserved.
  const guard = { address: (ip: string) => ip === '127.0.0.1', port: () => true }

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      seen.push(req.url!)
      const [, what, arg] = req.url!.split('/')
      if (what === 'status') res.writeHead(Number(arg)).end('x')
      else if (redirects[req.url!]) res.writeHead(302, { location: redirects[req.url!] }).end()
      else if (what === 'drop') req.socket.destroy()
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterAll(() => server.close())

  const at = (path: string) => probe(`${base}${path}`, { guard })

  it('reads the status, following redirects', async () => {
    expect(await at('/status/200')).toEqual({ ok: true, http: 200 })
    expect(await at('/to-page')).toEqual({ ok: true, http: 200 })
    expect(await at('/to-missing')).toEqual({ ok: false, reason: 'notFound', http: 404 })
    expect(await at('/status/410')).toMatchObject({ reason: 'notFound' })
    expect(await at('/status/403')).toMatchObject({ reason: 'refused' })
    expect(await at('/status/429')).toMatchObject({ reason: 'refused' })
    expect(await at('/status/503')).toMatchObject({ reason: 'server' })
    expect(await at('/loop')).toMatchObject({ reason: 'redirects' })
    expect(await at('/drop')).toEqual({ ok: false, reason: 'unreachable' })
  })

  it('says a host that does not exist has none', async () => {
    expect(await probe('http://no-such-host.invalid/')).toEqual({ ok: false, reason: 'noHost' })
  })

  it('never reaches a reserved address: written, named, or redirected to', async () => {
    seen.length = 0
    const refused = { ok: false, reason: 'address' }
    const port = new URL(base).port
    expect(await probe(`${base}/status/200`)).toEqual(refused)
    expect(await probe('http://169.254.169.254/latest/meta-data/')).toEqual(refused)
    expect(await probe('http://[::1]/')).toEqual(refused)
    expect(await probe('http://2130706433/')).toEqual(refused)
    expect(await probe('http://localhost/')).toEqual(refused)
    expect(await probe('https://example.com:5432/')).toEqual(refused)
    expect(seen).toEqual([])
    // The name resolves only when the socket connects, so that is where it is checked.
    const ports = { ...guard, address: isPublicAddress }
    expect(await probe(`http://localhost:${port}/status/200`, { guard: ports })).toEqual(refused)
    expect(seen).toEqual([])
    expect(await at('/to-private')).toEqual(refused)
    expect(await at('/to-file')).toMatchObject({ reason: 'redirects' })
  })

  it('asks the DOI registry, not the publisher', async () => {
    const answers = (body: object, status = 200) =>
      vi.fn<typeof fetch>(async () => Response.json(body, { status }))
    const url = 'https://doi.org/10.1038/nature12373'
    const registered = answers({ responseCode: 1 })
    expect(await probe(url, { fetcher: registered })).toEqual({ ok: true })
    expect(registered.mock.calls[0][0]).toBe(
      'https://doi.org/api/handles/10.1038%2Fnature12373?type=URL',
    )
    expect(await probe(url, { fetcher: answers({ responseCode: 100 }, 404) })).toMatchObject({
      reason: 'noDoi',
    })
    expect(await probe(url, { fetcher: answers({}, 500) })).toMatchObject({ reason: 'server' })
    const down = vi.fn<typeof fetch>(async () => Promise.reject(new TypeError('fetch failed')))
    expect(await probe(url, { fetcher: down })).toMatchObject({ reason: 'unreachable' })
  })
})

describe('findArchivedCopy', () => {
  const page = 'https://a.test/x?y=1'
  const says = (body: object, status = 200) =>
    vi.fn<typeof fetch>(async () => Response.json(body, { status }))
  const closest = (over: object = {}) => ({
    archived_snapshots: {
      closest: {
        available: true,
        status: '200',
        url: 'http://web.archive.org/web/20260102000000/https://a.test/x?y=1',
        ...over,
      },
    },
  })

  it('returns the copy nearest the day the page was read, over https', async () => {
    const fetcher = says(closest())
    expect(await findArchivedCopy(page, '2026-01-02T00:00:00.000Z', fetcher)).toBe(
      'https://web.archive.org/web/20260102000000/https://a.test/x?y=1',
    )
    const asked = new URL(String(fetcher.mock.calls[0][0]))
    expect(asked.searchParams.get('url')).toBe(page)
    expect(asked.searchParams.get('timestamp')).toBe('20260102')
  })

  it('tells "no copy" from "no answer"', async () => {
    expect(await findArchivedCopy(page, null, says({ archived_snapshots: {} }))).toBeNull()
    expect(await findArchivedCopy(page, null, says(closest({ status: '404' })))).toBeNull()
    // What the service answered when its own lookup timed out.
    const timedOut = says({ archived_snapshots: {}, error: { code: 'timeout' } })
    expect(await findArchivedCopy(page, null, timedOut)).toBeUndefined()
    expect(await findArchivedCopy(page, null, says({}, 503))).toBeUndefined()
  })

  it('accepts only the archive’s own address', async () => {
    const elsewhere = says(closest({ url: 'https://evil.test/web/2026/https://a.test/' }))
    expect(await findArchivedCopy(page, null, elsewhere)).toBeNull()
  })
})
