import { describe, expect, it } from 'vitest'
import { droppedLinks, isAllowedLinkHref, notLinkedAgain } from './link-url'

describe('isAllowedLinkHref', () => {
  it.each([
    'https://example.test',
    'http://example.test',
    'mailto:a@example.test',
    'tel:+4930',
    'kestrel:pages:abc',
    '/about',
    'about',
    '#top',
    '?q=1',
    'Prices 2024: List.pdf',
    ' https://example.test ',
  ])('accepts %s', (href) => {
    expect(isAllowedLinkHref(href)).toBe(true)
  })

  it.each([
    'javascript:alert(1)',
    ' JaVa\tScript:alert(1)',
    'data:text/html,x',
    'legacy:page:7',
    'ftp://example.test',
    '//example.test',
    '\u00a0ftp://example.test',
    '\u2003data:text/html,x',
    'java\u0001script:alert(1)',
  ])('refuses %s', (href) => {
    expect(isAllowedLinkHref(href)).toBe(false)
  })
})

describe('droppedLinks', () => {
  it('names only links with a refused address', () => {
    expect(
      droppedLinks(
        '<p><a href="legacy:x:1">a</a><a href="https://example.test">b</a><a href="javascript:void(0)">c</a><a>d</a></p>',
      ),
    ).toEqual([
      { text: 'a', address: 'legacy:x:1' },
      { text: 'c', address: 'javascript:void(0)' },
    ])
  })
})

describe('notLinkedAgain', () => {
  const plan = { text: 'Plan', address: 'ftp://example.test/plan' }

  it('leaves out a link whose words have an address again that can be saved', () => {
    expect(
      notLinkedAgain([plan, plan], '', '<p><a href="https://example.test/plan"><strong>Plan</strong></a></p>'),
    ).toEqual([plan])
    expect(
      notLinkedAgain(
        [plan],
        '',
        '<p><a href="ftp://example.test/plan">Plan</a> <a href="https://example.test">Prices</a></p>',
      ),
    ).toEqual([plan])
  })

  it('counts a link with the same words only when the text before had none', () => {
    const good = '<a href="https://example.test">Plan</a>'
    expect(notLinkedAgain([plan], good, good)).toEqual([plan])
    expect(notLinkedAgain([plan], good, good + good)).toEqual([])
  })
})
