import { describe, expect, it } from 'vitest'
import { extractUploads, selectEmptyFolders, type EntryLike } from './dnd'
import { isValidFolderName } from './library'

function file(name: string): EntryLike {
  return { isFile: true, isDirectory: false, name, file: (ok) => ok(new File(['x'], name)) }
}

function dir(name: string, children: EntryLike[]): EntryLike {
  let read = false
  return {
    isFile: false,
    isDirectory: true,
    name,
    createReader: () => ({
      readEntries: (ok) => {
        const batch = read ? [] : children
        read = true
        ok(batch)
      },
    }),
  }
}

function drop(...entries: EntryLike[]) {
  return { items: entries.map((e) => ({ webkitGetAsEntry: () => e })) }
}

function validPath(path: string): boolean {
  return path.split('/').every(isValidFolderName)
}

describe('extractUploads with folder names from the file manager', () => {
  it('maps spaces and umlauts to allowed characters, nested', async () => {
    const tree = dir('Präsentation 2026', [file('a.png'), dir('Fotos Sommer', [file('b.png')])])
    const { uploads, dirs } = await extractUploads(drop(tree), '')

    expect(uploads.map((u) => [u.file.name, u.folder])).toEqual([
      ['a.png', 'Praesentation-2026'],
      ['b.png', 'Praesentation-2026/Fotos-Sommer'],
    ])
    expect(dirs).toEqual(['Praesentation-2026', 'Praesentation-2026/Fotos-Sommer'])
    for (const path of [...uploads.map((u) => u.folder), ...dirs]) expect(validPath(path)).toBe(true)
  })

  it('treats decomposed names (macOS) like composed ones', async () => {
    const { dirs } = await extractUploads(drop(dir('Präsentation 2026'.normalize('NFD'), [])), 'base')
    expect(dirs).toEqual(['base/Praesentation-2026'])
  })

  it('keeps an empty folder with such a name, cleaned, for creation', async () => {
    const { uploads, dirs } = await extractUploads(drop(dir('Leerer Ordner', [])), '')
    expect(selectEmptyFolders(uploads, dirs)).toEqual(['Leerer-Ordner'])
  })

  it('names a folder whose own name leaves nothing with the given fallback', async () => {
    const { dirs, renamed } = await extractUploads(drop(dir('日本', [file('a.png')])), 'base', 'Ordner')
    expect(dirs).toEqual(['base/Ordner'])
    expect(renamed).toEqual([{ from: '日本', to: 'Ordner' }])
    expect((await extractUploads(drop(dir('日本', [])), '')).dirs).toEqual(['folder'])
  })

  it('lets two folders with the same cleaned name share it', async () => {
    const { uploads, dirs } = await extractUploads(
      drop(dir('Fotos Sommer', [file('a.png')]), dir('Fotos-Sommer', [file('b.png')])),
      '',
    )
    expect(uploads.map((u) => u.folder)).toEqual(['Fotos-Sommer', 'Fotos-Sommer'])
    expect(dirs).toEqual(['Fotos-Sommer'])
  })

  it('records every renamed folder once, with its new name', async () => {
    const tree = dir('Präsentation 2026', [dir('Fotos Sommer', []), dir('日本', []), dir('Fotos Sommer', [])])
    const { renamed } = await extractUploads(drop(tree, dir('Fotos-Sommer', []), dir('Fotos  Sommer', [])), '')
    expect(renamed).toEqual([
      { from: 'Präsentation 2026', to: 'Praesentation-2026' },
      { from: 'Fotos Sommer', to: 'Fotos-Sommer' },
      { from: '日本', to: 'folder' },
      { from: 'Fotos  Sommer', to: 'Fotos-Sommer', merged: true },
      { from: 'Fotos-Sommer', to: 'Fotos-Sommer', merged: true },
    ])
  })

  it('marks folders that land in one, even when one of them needed no change', async () => {
    const { renamed } = await extractUploads(
      drop(dir('Urlaub Fotos', []), dir('Urlaub-Fotos', []), dir('Allein Hier', [])),
      '',
    )
    expect(renamed).toEqual([
      { from: 'Urlaub Fotos', to: 'Urlaub-Fotos', merged: true },
      { from: 'Urlaub-Fotos', to: 'Urlaub-Fotos', merged: true },
      { from: 'Allein Hier', to: 'Allein-Hier' },
    ])
  })

  it('does not merge same-named folders in different parents', async () => {
    const { renamed } = await extractUploads(
      drop(dir('A', [dir('Fotos Sommer', [])]), dir('B', [dir('Fotos Sommer', [])])),
      '',
    )
    expect(renamed).toEqual([{ from: 'Fotos Sommer', to: 'Fotos-Sommer' }])
  })

  it('records nothing for valid names', async () => {
    const { renamed } = await extractUploads(drop(dir('2026_q1', [file('a.png')])), '')
    expect(renamed).toEqual([])
  })

  it('leaves valid names and the base path alone', async () => {
    const { uploads } = await extractUploads(drop(dir('2026_q1.v2', [file('a.png')])), 'archive/press')
    expect(uploads[0]?.folder).toBe('archive/press/2026_q1.v2')
  })
})
