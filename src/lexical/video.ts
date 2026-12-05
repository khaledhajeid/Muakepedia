/**
 * Video embeds (P2-07): a video hosted elsewhere, placed in the body by its address on one of
 * the hosts we embed (YouTube, Vimeo, Cloudflare Stream, Bunny Stream). Only the address the
 * editor pasted is stored. The player address is rebuilt from the parsed host and ids on every
 * render, never taken from the text, so a stored video can only ever embed one of these
 * players. YouTube plays from youtube-nocookie.com and Vimeo with `dnt=1`: no tracking cookies
 * until the reader presses play.
 */

export const VIDEO_BLOCK = 'video'

export const VIDEO_PROVIDERS = ['youtube', 'vimeo', 'cloudflare', 'bunny'] as const
export type VideoProvider = (typeof VIDEO_PROVIDERS)[number]

export const VIDEO_URL_MAX_CHARS = 500
export const VIDEO_TITLE_MAX_CHARS = 150
export const VIDEO_CREDIT_MAX_CHARS = 200
export const VIDEO_CAPTION_MAX_CHARS = 600

export type Video = {
  provider: VideoProvider
  /** The video's id on its host. */
  id: string
  /** The address to put in the <iframe>, built from the ids only. */
  embedUrl: string
  /** Where to start, in seconds, when the pasted address said so (YouTube and Vimeo). */
  start?: number
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
])
const VIMEO_HOSTS = new Set(['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'])
const STREAM_ID = /^[a-f0-9]{32}$/
const STREAM_CUSTOMER = /^customer-[a-z0-9]{1,64}\.cloudflarestream\.com$/
const STREAM_HOSTS = new Set([
  'watch.cloudflarestream.com',
  'iframe.videodelivery.net',
  'videodelivery.net',
])
const BUNNY_HOSTS = new Set(['iframe.mediadelivery.net', 'player.mediadelivery.net'])
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** "90", "90s", "1m30s", "1h2m3s" → seconds; anything else → undefined. */
export function parseStart(value: string | null | undefined): number | undefined {
  if (!value) return undefined
  const match = /^(?:(\d{1,2})h)?(?:(\d{1,4})m)?(?:(\d{1,6})s?)?$/.exec(value.trim())
  if (!match || !match[0]) return undefined
  const [, h, m, s] = match
  const total = Number(h ?? 0) * 3600 + Number(m ?? 0) * 60 + Number(s ?? 0)
  return total > 0 ? total : undefined
}

function youtube(url: URL): Video | null {
  let id: string | undefined
  const parts = url.pathname.split('/').filter(Boolean)
  if (url.hostname === 'youtu.be') id = parts[0]
  else if (YOUTUBE_HOSTS.has(url.hostname)) {
    if (parts[0] === 'watch') id = url.searchParams.get('v') ?? undefined
    else if (['embed', 'shorts', 'live', 'v'].includes(parts[0] ?? '')) id = parts[1]
  } else return null
  if (!id || !YOUTUBE_ID.test(id)) return null
  const start = parseStart(url.searchParams.get('t') ?? url.searchParams.get('start'))
  const embedUrl = `https://www.youtube-nocookie.com/embed/${id}${start ? `?start=${start}` : ''}`
  return { provider: 'youtube', id, embedUrl, ...(start ? { start } : {}) }
}

function vimeo(url: URL): Video | null {
  if (!VIMEO_HOSTS.has(url.hostname)) return null
  const parts = url.pathname.split('/').filter(Boolean)
  let id: string | undefined
  let hash: string | undefined
  if (url.hostname === 'player.vimeo.com') {
    if (parts[0] !== 'video') return null
    id = parts[1]
    hash = url.searchParams.get('h') ?? undefined
  } else {
    // vimeo.com/123, vimeo.com/123/abcdef (unlisted), vimeo.com/channels/name/123
    const at = parts.findIndex((p) => /^\d+$/.test(p))
    if (at < 0 || (at > 0 && parts[0] !== 'channels' && parts[0] !== 'groups')) return null
    id = parts[at]
    hash = parts[at + 1]
  }
  if (!id || !/^\d{1,12}$/.test(id)) return null
  if (hash !== undefined && !/^[a-f0-9]{1,20}$/.test(hash)) return null
  const start = parseStart(/(?:^|&)t=([^&]+)/.exec(url.hash.slice(1))?.[1])
  const query = `dnt=1${hash ? `&h=${hash}` : ''}`
  const embedUrl = `https://player.vimeo.com/video/${id}?${query}${start ? `#t=${start}s` : ''}`
  return { provider: 'vimeo', id, embedUrl, ...(start ? { start } : {}) }
}

function cloudflare(url: URL): Video | null {
  const customer = STREAM_CUSTOMER.test(url.hostname)
  if (!customer && !STREAM_HOSTS.has(url.hostname)) return null
  const id = url.pathname.split('/').filter(Boolean)[0]
  if (!id || !STREAM_ID.test(id)) return null
  const embedUrl = customer
    ? `https://${url.hostname}/${id}/iframe`
    : `https://iframe.videodelivery.net/${id}`
  return { provider: 'cloudflare', id, embedUrl }
}

function bunny(url: URL): Video | null {
  if (!BUNNY_HOSTS.has(url.hostname)) return null
  const [kind, library, guid] = url.pathname.split('/').filter(Boolean)
  if (kind !== 'embed' && kind !== 'play') return null
  if (!library || !/^\d{1,10}$/.test(library) || !guid || !UUID.test(guid)) return null
  return {
    provider: 'bunny',
    id: guid,
    embedUrl: `https://iframe.mediadelivery.net/embed/${library}/${guid}`,
  }
}

/**
 * The video at a pasted address, or null when it isn't one we embed: web addresses only, on
 * the hosts above, with ids of the right shape.
 */
export function parseVideoUrl(value: unknown): Video | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (!text || text.length > VIDEO_URL_MAX_CHARS || /\s/.test(text)) return null
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (url.username || url.password || url.port) return null
  url.hostname = url.hostname.toLowerCase()
  return youtube(url) ?? vimeo(url) ?? cloudflare(url) ?? bunny(url)
}
