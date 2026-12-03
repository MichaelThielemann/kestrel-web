import { describe, expect, it } from 'vitest'
import { countDroppedLinks, isAllowedLinkHref } from './richtext-link-url'

describe('isAllowedLinkHref', () => {
  it.each(['https://example.test', 'http://example.test', 'mailto:a@example.test', 'tel:+4930', 'kestrel:pages:abc', '/about', 'about', '#top', '?q=1'])('accepts %s', (href) => {
    expect(isAllowedLinkHref(href)).toBe(true)
  })

  it.each(['javascript:alert(1)', ' JaVa\tScript:alert(1)', 'data:text/html,x', 'legacy:page:7', 'ftp://example.test', '//example.test'])('refuses %s', (href) => {
    expect(isAllowedLinkHref(href)).toBe(false)
  })
})

describe('countDroppedLinks', () => {
  it('counts only links with a refused address', () => {
    expect(countDroppedLinks('<p><a href="legacy:x:1">a</a><a href="https://example.test">b</a><a href="javascript:void(0)">c</a><a>d</a></p>')).toBe(2)
  })
})
