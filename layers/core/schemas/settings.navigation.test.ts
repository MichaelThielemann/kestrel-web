import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createValidator, type Validator } from '@michaelthielemann/kestrel-validate-jsonschema/impl'
import { silentLogger } from '@michaelthielemann/kestrel/logger'

const root = dirname(fileURLToPath(import.meta.url))

let validator: Validator

beforeAll(async () => {
  validator = await createValidator(
    { schemas: { 'settings.navigation': 'settings.navigation.json' }, maxDepth: 32, maxNodes: 20_000 },
    root,
    silentLogger,
  )
})

afterAll(() => {
  validator.close()
})

function check(value: unknown): boolean {
  return validator.check('settings.navigation', value).ok
}

describe('settings.navigation schema', () => {
  it('accepts a minimal internal link', () => {
    expect(check([{ label: 'Home', link: { type: 'internal', collection: 'pages', id: '1' } }])).toBe(true)
  })

  it('accepts an internal link with hash and label', () => {
    expect(
      check([
        {
          label: 'Home',
          link: { type: 'internal', collection: 'pages', id: '1', hash: 'section', label: 'Home page' },
        },
      ]),
    ).toBe(true)
  })

  it('accepts a minimal external link', () => {
    expect(check([{ label: 'Docs', link: { type: 'external', url: 'https://example.com' } }])).toBe(true)
  })

  it('accepts an external link with label', () => {
    expect(
      check([{ label: 'Docs', link: { type: 'external', url: 'https://example.com', label: 'External docs' } }]),
    ).toBe(true)
  })

  it('takes null for the text of a link, and asks every entry for its own', () => {
    const links = [
      { type: 'internal', collection: 'pages', id: '1', label: null },
      { type: 'external', url: '/docs', label: null },
    ]
    for (const link of links)
      expect(check([{ label: 'Docs', link, children: [{ label: 'More', link }] }]), link.type).toBe(true)
    expect(check([{ label: null, link: links[0] }])).toBe(false)
  })

  it('accepts an item with target', () => {
    expect(check([{ label: 'Docs', link: { type: 'external', url: 'https://example.com' }, target: '_blank' }])).toBe(
      true,
    )
  })

  it('accepts one level of children', () => {
    expect(
      check([
        {
          label: 'Products',
          link: { type: 'internal', collection: 'pages', id: '1' },
          children: [{ label: 'Widgets', link: { type: 'internal', collection: 'pages', id: '2' } }],
        },
      ]),
    ).toBe(true)
  })

  it('rejects link: null', () => {
    expect(check([{ label: 'Home', link: null }])).toBe(false)
  })

  it('rejects link: "x"', () => {
    expect(check([{ label: 'Home', link: 'x' }])).toBe(false)
  })

  it('rejects a resolved link (extra path property)', () => {
    expect(check([{ label: 'Home', link: { type: 'internal', collection: 'pages', id: '1', path: '/home' } }])).toBe(
      false,
    )
  })

  it('rejects a resolved link marked broken', () => {
    expect(check([{ label: 'Home', link: { type: 'internal', collection: 'pages', id: '1', broken: true } }])).toBe(
      false,
    )
  })

  it('rejects a grandchild level of children', () => {
    expect(
      check([
        {
          label: 'Products',
          link: { type: 'internal', collection: 'pages', id: '1' },
          children: [
            {
              label: 'Widgets',
              link: { type: 'internal', collection: 'pages', id: '2' },
              children: [{ label: 'Too deep', link: { type: 'internal', collection: 'pages', id: '3' } }],
            },
          ],
        },
      ]),
    ).toBe(false)
  })

  it('rejects an unknown key on an item', () => {
    expect(check([{ label: 'Home', link: { type: 'internal', collection: 'pages', id: '1' }, icon: 'home' }])).toBe(
      false,
    )
  })

  it('rejects an unsupported target value', () => {
    expect(check([{ label: 'Home', link: { type: 'internal', collection: 'pages', id: '1' }, target: '_top' }])).toBe(
      false,
    )
  })

  it('rejects an item missing label', () => {
    expect(check([{ link: { type: 'internal', collection: 'pages', id: '1' } }])).toBe(false)
  })

  it('rejects an item missing link', () => {
    expect(check([{ label: 'Home' }])).toBe(false)
  })
})

describe('settings.navigation external link targets', () => {
  const external = (url: string): boolean => check([{ label: 'Link', link: { type: 'external', url } }])

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    ' javascript:alert(1)',
    'data:text/html,<p>x</p>',
    'vbscript:msgbox(1)',
    'kontakt',
  ])('rejects %j', (url) => {
    expect(external(url)).toBe(false)
  })

  it.each([
    'https://example.com',
    'HTTP://example.com',
    'mailto:team@example.com',
    'tel:+4930123',
    '/kontakt',
    '#top',
    '?page=2',
  ])('accepts %j', (url) => {
    expect(external(url)).toBe(true)
  })
})
