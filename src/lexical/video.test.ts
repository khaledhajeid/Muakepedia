import { describe, expect, it } from 'vitest'

import { parseStart, parseVideoUrl } from './video'

describe('parseVideoUrl', () => {
  it('reads every YouTube address form and plays from youtube-nocookie', () => {
    const id = 'dQw4w9WgXcQ'
    const forms = [
      `https://www.youtube.com/watch?v=${id}`,
      `https://youtube.com/watch?feature=share&v=${id}`,
      `https://m.youtube.com/watch?v=${id}`,
      `https://youtu.be/${id}`,
      `https://www.youtube.com/embed/${id}`,
      `https://www.youtube.com/shorts/${id}`,
      `https://www.youtube.com/live/${id}`,
      `https://www.youtube-nocookie.com/embed/${id}`,
      `http://WWW.YOUTUBE.COM/watch?v=${id}`,
    ]
    for (const url of forms) {
      expect(parseVideoUrl(url), url).toEqual({
        provider: 'youtube',
        id,
        embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
      })
    }
  })

  it('keeps a YouTube start time', () => {
    expect(parseVideoUrl('https://youtu.be/dQw4w9WgXcQ?t=90')?.embedUrl).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=90',
    )
    expect(parseVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s')?.start).toBe(90)
    expect(parseStart('1h2m3s')).toBe(3723)
    expect(parseStart('0')).toBeUndefined()
    expect(parseStart('abc')).toBeUndefined()
  })

  it('reads Vimeo, unlisted ones too, without tracking', () => {
    expect(parseVideoUrl('https://vimeo.com/76979871')).toEqual({
      provider: 'vimeo',
      id: '76979871',
      embedUrl: 'https://player.vimeo.com/video/76979871?dnt=1',
    })
    expect(parseVideoUrl('https://vimeo.com/76979871/8272103f6e#t=45s')?.embedUrl).toBe(
      'https://player.vimeo.com/video/76979871?dnt=1&h=8272103f6e#t=45s',
    )
    expect(parseVideoUrl('https://player.vimeo.com/video/76979871?h=8272103f6e')?.embedUrl).toBe(
      'https://player.vimeo.com/video/76979871?dnt=1&h=8272103f6e',
    )
    expect(parseVideoUrl('https://vimeo.com/channels/staffpicks/76979871')?.id).toBe('76979871')
  })

  it('reads Cloudflare Stream and Bunny Stream', () => {
    const stream = '5d5bc37ffcf54c9b82e996823bffbb81'
    expect(
      parseVideoUrl(`https://customer-abc123.cloudflarestream.com/${stream}/watch`)?.embedUrl,
    ).toBe(`https://customer-abc123.cloudflarestream.com/${stream}/iframe`)
    expect(parseVideoUrl(`https://iframe.videodelivery.net/${stream}`)?.embedUrl).toBe(
      `https://iframe.videodelivery.net/${stream}`,
    )
    const guid = '9d6a2b4e-7f1c-4a3b-8c2d-1e0f5a6b7c8d'
    expect(parseVideoUrl(`https://player.mediadelivery.net/play/12345/${guid}`)).toEqual({
      provider: 'bunny',
      id: guid,
      embedUrl: `https://iframe.mediadelivery.net/embed/12345/${guid}`,
    })
  })

  it('refuses anything else', () => {
    for (const url of [
      '',
      null,
      42,
      'javascript:alert(1)//youtube.com/watch?v=dQw4w9WgXcQ',
      'https://evil.example/watch?v=dQw4w9WgXcQ',
      'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/watch?v=short',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ"><script>',
      'https://www.youtube.com/playlist?list=PL123',
      'https://user:pass@www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com:8443/watch?v=dQw4w9WgXcQ',
      'ftp://youtu.be/dQw4w9WgXcQ',
      'https://vimeo.com/user/76979871',
      'https://vimeo.com/76979871/<b>',
      'https://evil.cloudflarestream.com.example/5d5bc37ffcf54c9b82e996823bffbb81',
      'https://iframe.mediadelivery.net/embed/12345/not-a-guid',
      `https://youtu.be/dQw4w9WgXcQ?x=${'a'.repeat(500)}`,
    ]) {
      expect(parseVideoUrl(url), String(url)).toBeNull()
    }
  })
})
