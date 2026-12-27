import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ADMIN = fileURLToPath(new URL('../layers/admin/app', import.meta.url))
const PRIMITIVE = join('components', 'ui', 'BulkBar.vue')

const files = readdirSync(ADMIN, { recursive: true, encoding: 'utf8' }).filter((file) => /\.(vue|scss|css)$/.test(file))
const sources = files
  .filter((file) => file !== PRIMITIVE)
  .map((file) => ({ file, source: readFileSync(join(ADMIN, file), 'utf8') }))

describe('the selection bar of the admin', () => {
  it('is styled by its primitive only', () => {
    const styled = sources.filter(({ source }) => /[.&]ui-bulkbar|__bulkbar/.test(source))
    expect(styled.map(({ file }) => file)).toEqual([])
  })

  it('takes no class or style from the view that places it', () => {
    const dressed = sources.filter(({ source }) =>
      /<Kestrel(?:Ui|CollectionList)BulkBar\b(?:"[^"]*"|'[^']*'|[^<>"'])*?\s:?(?:class|style)=/.test(source),
    )
    expect(dressed.map(({ file }) => file)).toEqual([])
  })
})
