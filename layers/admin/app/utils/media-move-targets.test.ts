import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { MediaItem } from '#kestrel-admin/types/api'
import type { LibraryItem } from './library'
import { foldersInTheWay, goesTo, moveTargets } from './media-move-targets'

const file = (folder: string): LibraryItem => ({
  type: 'file',
  file: boundaryCast<MediaItem>({ id: folder, folder }, 'host'),
})
const folder = (path: string): LibraryItem => ({ type: 'folder', folder: { path, name: path, count: 0 } })
const all = ['press', 'travel', 'travel/2024', 'travels']

describe('where files and folders can go', () => {
  it('leaves out the folder all of them are in', () => {
    expect(moveTargets([file('')], all)).toEqual(all)
    expect(moveTargets([file('travel'), file('travel')], all)).toEqual(['', 'press', 'travel/2024', 'travels'])
    expect(moveTargets([file(''), file('travel')], all)).toEqual(['', ...all])
  })

  it('never takes a folder into itself, nor the files chosen with it', () => {
    expect(moveTargets([folder('travel')], all)).toEqual(['press', 'travels'])
    expect(moveTargets([folder('travel'), file('')], all)).toEqual(['press', 'travels'])
    expect(moveTargets([folder('travel/2024')], all)).toEqual(['', 'press', 'travels'])
  })

  it('tells a library without another folder from one whose folders are all chosen', () => {
    expect(foldersInTheWay([file(''), folder('press')], ['press'])).toBe(true)
    expect(foldersInTheWay([folder('press'), folder('travel')], ['press', 'travel'])).toBe(true)
    expect(foldersInTheWay([folder('press')], ['press'])).toBe(false)
    expect(foldersInTheWay([file('')], [])).toBe(false)
  })

  it('tells which of them a move changes', () => {
    expect([file(''), file('press'), folder('press'), folder('travel')].map((item) => goesTo(item, 'press'))).toEqual([
      true,
      false,
      false,
      true,
    ])
  })
})
