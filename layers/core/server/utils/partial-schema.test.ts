import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { describe, expect, it } from 'vitest'
import type { AdminSchema } from '../../app/types/api'
import type { AdminCollection, LayoutNode } from '../../app/types/kestrel'
import { partialSchema } from './partial-schema'

const raw: unknown = JSON.parse(
  readFileSync(fileURLToPath(new URL('../__fixtures__/admin-schema.json', import.meta.url)), 'utf-8'),
)
const schema = boundaryCast<AdminSchema>(raw, 'json')
const collectionOf = (from: AdminSchema, name: string): AdminCollection => {
  const found = from.collections.find((collection) => collection.name === name)
  if (found === undefined) throw new Error(`no collection ${name}`)
  return found
}
const fieldsOf = (name: string) => Object.keys(collectionOf(schema, name).fields)
const cut = (grants: Record<string, readonly string[]>, from = schema) =>
  partialSchema(from, (resource) => grants[resource] ?? 'all')
const without = (name: string, ...hidden: string[]) =>
  collectionOf(cut({ [name]: fieldsOf(name).filter((field) => !hidden.includes(field)) }), name)
const rowsOf = (nodes: readonly LayoutNode[] | undefined): string[] =>
  (nodes ?? []).flatMap((node) => (node.kind === 'group' ? rowsOf(node.rows) : node.fields))

describe('partialSchema', () => {
  it('changes nothing for an account without a field grant, or with one that names every field', () => {
    expect(cut({})).toEqual(schema)
    expect(cut({ pages: [...fieldsOf('pages'), 'updatedAt'] })).toEqual(schema)
  })

  it('says where the account does not see when an entry was stored, whatever it sees of the fields', () => {
    const whole = cut({ blog: fieldsOf('blog') })
    expect(collectionOf(whole, 'blog')).toEqual({ ...collectionOf(schema, 'blog'), versionHidden: true })
    expect(collectionOf(whole, 'pages')).not.toHaveProperty('versionHidden')
    expect(without('pages', 'accent')).toMatchObject({ partial: true, versionHidden: true })
    expect(collectionOf(cut({ pages: ['title', 'updatedAt'] }), 'pages')).not.toHaveProperty('versionHidden')
  })

  it('leaves a hidden field out of the form, the layout and what is derived from it', () => {
    const pages = without('pages', 'seo', 'accent', 'layout', 'shareImage', 'blockAliases')
    expect(pages).toMatchObject({
      partial: true,
      seo: false,
      layoutField: false,
      hasSlug: true,
      status: true,
      blocks: { enabled: true },
      seoFields: [],
      editorOwned: ['body'],
    })
    expect(Object.keys(pages.fields)).toEqual(['slug', 'title', 'body', 'status', 'parent'])
    expect(rowsOf(pages.fieldLayout)).not.toContain('accent')
    expect(JSON.stringify(pages)).not.toMatch(/accent|shareImage|blockAliases/)
    expect(pages.capabilities.create).toEqual(collectionOf(schema, 'pages').capabilities.create)
  })

  it('names no hidden field among those the data files fill from the default language', () => {
    const team = fieldsOf('team')
    const listed = {
      ...schema,
      collections: schema.collections.map((collection): AdminCollection =>
        collection.name === 'team' ? { ...collection, publicFallback: team } : collection,
      ),
    }
    expect(collectionOf(cut({ team: team.slice(0, 1) }, listed), 'team').publicFallback).toEqual(team.slice(0, 1))
  })

  it('marks a collection whose status the account does not see, and no other', () => {
    expect(without('pages', 'status')).toMatchObject({ statusHidden: true })
    expect(without('pages', 'slug')).not.toHaveProperty('statusHidden')
    expect(collectionOf(schema, 'pages')).not.toHaveProperty('statusHidden')
  })

  it('offers no block editor without the body and no address without the slug', () => {
    expect(without('blog', 'body')).toMatchObject({ blocks: { enabled: false }, editor: 'fields' })
    const pages = without('pages', 'slug')
    expect(pages.hasSlug).toBe(false)
    expect(pages).not.toHaveProperty('startPage')
    expect(pages.capabilities).not.toHaveProperty('create')
  })

  it('does not offer to create an entry with a required field the account does not see', () => {
    const team = without('team', 'name')
    expect(team.capabilities).toEqual(
      Object.fromEntries(
        Object.entries(collectionOf(schema, 'team').capabilities).filter(([verb]) => verb !== 'create'),
      ),
    )
    expect(without('team', 'phone').capabilities).toEqual(collectionOf(schema, 'team').capabilities)
  })

  it('offers no change of a state the account does not see', () => {
    const run = { method: 'POST', path: '/admin/pages/:id/transitions/publish' }
    const withTransitions: AdminSchema = {
      ...schema,
      collections: schema.collections.map((collection) =>
        collection.name === 'pages'
          ? {
              ...collection,
              transitions: [{ name: 'publish', from: ['draft'], to: 'published', comment: 'none' as const, run }],
              workflowStatus: run,
              workflowHistory: run,
            }
          : collection,
      ),
    }
    const pages = collectionOf(
      cut({ pages: fieldsOf('pages').filter((field) => field !== 'status') }, withTransitions),
      'pages',
    )
    for (const member of ['workflow', 'transitions', 'workflowStatus', 'workflowHistory'])
      expect(pages, member).not.toHaveProperty(member)
    expect(pages.status).toBe(false)
    expect(Object.keys(pages.bulk ?? {})).toEqual(
      Object.keys(collectionOf(schema, 'pages').bulk ?? {}).filter(
        (action) => action !== 'publish' && action !== 'unpublish',
      ),
    )
  })

  it('drops what a visible field takes from a hidden one', () => {
    expect(without('team', 'phone').fields.name).toEqual(collectionOf(schema, 'team').fields.name)
    expect(without('blog', 'zone').fields.starts?.options).not.toHaveProperty('zoneField')
    expect(without('blog', 'title').fields.slug?.options).not.toHaveProperty('from')
    const conditional: AdminSchema = {
      ...schema,
      collections: schema.collections.map((collection) =>
        collection.name === 'team'
          ? {
              ...collection,
              fields: {
                ...collection.fields,
                bio: {
                  ...collection.fields.bio!,
                  condition: { and: [{ field: 'role', is: 'lead' }, { not: { field: 'phone', is: null } }] },
                },
              },
            }
          : collection,
      ),
    }
    expect(
      collectionOf(cut({ team: fieldsOf('team').filter((field) => field !== 'phone') }, conditional), 'team').fields
        .bio,
    ).not.toHaveProperty('condition')
    expect(
      collectionOf(cut({ team: fieldsOf('team').filter((field) => field !== 'photo') }, conditional), 'team').fields
        .bio,
    ).toHaveProperty('condition')
  })

  it('names no label field of a linked collection the account does not see', () => {
    const seen = cut({ departments: ['floor'] })
    expect(collectionOf(seen, 'team').fields.department?.relation).toEqual({ collection: 'departments', many: false })
    expect(collectionOf(seen, 'team').fields.profile?.relation).toEqual({
      collection: 'pages',
      many: false,
      labelField: 'title',
    })
    expect(collectionOf(seen, 'team')).not.toHaveProperty('partial')
  })

  it('names the seen members of a media item and offers no request the server refuses', () => {
    const seen = cut({ media: ['id', 'contentType', 'alt'] }, { ...schema, mediaTextOrigin: true })
    expect(seen.mediaFields).toEqual(['id', 'contentType', 'alt'])
    expect(seen).not.toHaveProperty('mediaTextOrigin')
    expect(seen.capabilities).toHaveProperty('updateMedia')
    expect(seen.capabilities).not.toHaveProperty('setMediaFraming')
    expect(Object.keys(seen.mediaBulk ?? {})).toEqual(['delete'])
    expect(cut({ media: ['id', 'size'] }).capabilities).not.toHaveProperty('updateMedia')
    const all = cut({ media: ['folder', 'framing', 'textOrigin'] }, { ...schema, mediaTextOrigin: true })
    expect(all).toMatchObject({ mediaTextOrigin: true, mediaBulk: schema.mediaBulk })
    expect(all.capabilities).toHaveProperty('setMediaFraming')
  })

  it('names the seen members of an account and offers no request the server refuses', () => {
    expect(cut({ users: ['id', 'username'] })).toMatchObject({
      userFields: ['id', 'username'],
      capabilities: schema.capabilities,
    })
    const roles = cut({ users: ['id', 'roles'] }).capabilities
    expect([roles.createUser, roles.updateUser === undefined]).toEqual([undefined, false])
    expect(cut({ users: ['id'] }).capabilities).not.toHaveProperty('updateUser')
  })
})
