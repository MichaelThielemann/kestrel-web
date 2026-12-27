import { describe, expect, it } from 'vitest'
import { mailtoHref, safeLinkUrl, telHref } from './link-url'

const cpuMs = (run: () => void): number => {
  const before = process.cpuUsage()
  run()
  const { user, system } = process.cpuUsage(before)
  return (user + system) / 1000
}

describe('safeLinkUrl', () => {
  it('reads a target as a browser does: without the spaces and control characters around it and the line breaks in it', () => {
    expect(safeLinkUrl('\u0000 \t https://example.com/a\n/b \r\n\u001f ')).toBe('https://example.com/a/b')
    expect(safeLinkUrl('/team \u00a0')).toBe('/team \u00a0')
    expect(safeLinkUrl('/a b')).toBe('/a b')
  })

  it.each(['javascript:alert(1)', ' java\nscript:alert(1)', '', '   ', 'team'])('answers null for %j', (url) => {
    expect(safeLinkUrl(url)).toBeNull()
  })

  it('reads a target with a long run of spaces inside in the time its length takes', () => {
    const url = `https://example.com/${' '.repeat(1 << 16)}b`
    expect(
      cpuMs(() => {
        expect(safeLinkUrl(url)).toBe(url)
      }),
    ).toBeLessThan(500)
  })
})

describe('mailtoHref', () => {
  it.each([
    ['a.b+c@example.com', 'mailto:a.b+c@example.com'],
    ['info@müller.example', 'mailto:info@xn--mller-kva.example'],
    ['jürgen@example.com', 'mailto:j%C3%BCrgen@example.com'],
    ['a b#c%d@Example.com', 'mailto:a%20b%23c%25d@Example.com'],
    ['a@b.de?subject=Hi there&body=1', 'mailto:a@b.de?subject=Hi%20there&body=1'],
    ['a@b.de?subject=100%25%20sure', 'mailto:a@b.de?subject=100%25%20sure'],
    ['a@example.com, b@müller.example', 'mailto:a@example.com,b@xn--mller-kva.example'],
    ['no-at-sign', 'mailto:no-at-sign'],
  ])('writes %j as %s', (address, href) => {
    expect(mailtoHref(address)).toBe(href)
  })

  it('keeps a domain the browser would read as something else', () => {
    expect(mailtoHref('a@1')).toBe('mailto:a@1')
    expect(mailtoHref('a@müller.example/x')).toBe('mailto:a@m%C3%BCller.example%2Fx')
  })

  it.each(['a@ü..%', 'a@\ud800', '\udfff@example.com', '@', '', 'a@[::1', '?\ud800'])(
    'never throws, also for %j',
    (address) => {
      expect(mailtoHref(address).startsWith('mailto:')).toBe(true)
    },
  )
})

describe('telHref', () => {
  it.each([
    ['+49 (0) 30 / 12 34-5', 'tel:+49(0)30/1234-5'],
    ['+49\u00a030\u00a01', 'tel:+49301'],
    ['*100#', 'tel:*100%23'],
    ['Zentrale', 'tel:Zentrale'],
  ])('writes %j as %s', (number, href) => {
    expect(telHref(number)).toBe(href)
  })

  it('never throws', () => {
    expect(telHref('\ud800')).toBe('tel:%EF%BF%BD')
  })
})

describe('mailtoHref and telHref in concatenated HTML', () => {
  it.each(['a@ü"onmouseover=alert', "a@ü'x", "a'b@example.com", "a@example.com?subject=it's", 'a@x"y'])(
    'lets no quote of %s through',
    (address) => {
      expect(mailtoHref(address)).not.toMatch(/["'<>]/u)
    },
  )

  it('lets no quote of a number through', () => {
    expect(telHref('1\'2"3')).not.toMatch(/["'<>]/u)
  })

  it('trims each recipient', () => {
    expect(mailtoHref(' a@b.de ')).toBe('mailto:a@b.de')
    expect(mailtoHref('a@müller.de , c@b.de')).toBe('mailto:a@xn--mller-kva.de,c@b.de')
  })

  it('keeps the percent-encoding a number already holds', () => {
    expect(telHref('*100%23')).toBe('tel:*100%23')
    expect(telHref('5%')).toBe('tel:5%25')
  })
})
