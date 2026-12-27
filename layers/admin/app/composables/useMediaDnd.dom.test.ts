import { defineComponent, h } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { hoveredFolder, useMediaDnd } from './useMediaDnd'

function folderIconTarget(): SVGPathElement {
  const folder = document.createElement('div')
  folder.setAttribute('data-drop-folder', '/photos')
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  svg.appendChild(path)
  folder.appendChild(svg)
  document.body.appendChild(folder)
  return path
}

describe('hoveredFolder', () => {
  it('resolves the folder path when the pointer is over an SVG icon inside the tile', () => {
    const svgTarget = folderIconTarget()

    expect(hoveredFolder({ target: svgTarget })).toBe('/photos')
  })

  it('returns null when the pointer is outside any drop target', () => {
    const outside = document.createElement('div')
    document.body.appendChild(outside)

    expect(hoveredFolder({ target: outside })).toBeNull()
  })
})

describe('useMediaDnd with a dropped folder whose name leaves nothing', () => {
  async function drop(lang: string): Promise<string[]> {
    document.cookie = `kestrel-admin-lang=${lang}; path=/`
    const received: string[][] = []
    const Probe = defineComponent({
      setup() {
        const dnd = useMediaDnd({
          currentFolder: () => '',
          onDrop: (r) => {
            received.push(r.folders)
          },
          draggedItems: () => [],
          onMove: () => {},
        })
        return () => h('div', { onDrop: dnd.onDrop })
      },
    })
    const wrapper = await mountSuspended(Probe)
    const entry = {
      isFile: false,
      isDirectory: true,
      name: '日本',
      createReader: () => ({
        readEntries: (ok: (entries: never[]) => void) => {
          ok([])
        },
      }),
    }
    const event = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'dataTransfer', {
      value: { types: ['Files'], items: [{ webkitGetAsEntry: () => entry }], files: [] },
    })
    boundaryCast<HTMLElement>(wrapper.element, 'host').dispatchEvent(event)
    await vi.waitFor(() => expect(received.length).toBe(1))
    wrapper.unmount()
    return received[0] ?? []
  }

  afterEach(() => {
    document.cookie = 'kestrel-admin-lang=; Max-Age=0; path=/'
  })

  it('names it "Ordner" in German and "folder" in English', async () => {
    expect(await drop('de')).toEqual(['Ordner'])
    expect(await drop('en')).toEqual(['folder'])
  })
})
