import { getCurrentInstance } from 'vue'
import type { Meta, StoryObj } from '@storybook/vue3-vite'
import MediaGrid from '#kestrel-admin/components/MediaGrid.vue'
import MediaGridFile from '#kestrel-admin/components/MediaGridFile.vue'
import MediaItemCheck from '#kestrel-admin/components/MediaItemCheck.vue'
import MediaThumb from '#kestrel-admin/components/MediaThumb.vue'
import MediaUploadTile from '#kestrel-admin/components/MediaUploadTile.vue'
import MediaUsageMark from '#kestrel-admin/components/MediaUsageMark.vue'
import MediaVariantChip from '#kestrel-admin/components/MediaVariantChip.vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import type { LibraryItem } from '#kestrel-admin/utils/library'
import { forcedOn } from '../../support/states'

const unanswered = Object.assign(() => new Promise<never>(() => undefined), { create: (): unknown => unanswered })
if (!('$fetch' in globalThis)) Object.assign(globalThis, { $fetch: unanswered })

const picture = (tone: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"><rect width="4" height="3" fill="${tone}"/><circle cx="1.2" cy="1" r=".4" fill="white"/><path d="M0 3 L1.6 1.6 L2.6 2.4 L4 1.2 L4 3 Z" fill="seagreen"/></svg>`)}`

function file(id: string, filename: string, over: Partial<MediaItem> = {}): MediaItem {
  return {
    id,
    filename,
    folder: '',
    contentType: 'image/svg+xml',
    size: 482_000,
    path: picture('steelblue'),
    available: true,
    createdAt: 1,
    updatedAt: 1,
    provenance: { origin: 'human' },
    textOrigin: { alt: null, description: null, title: null },
    width: 1600,
    height: 1200,
    alt: filename,
    title: null,
    description: null,
    variants: [],
    variantCounts: { done: 1, pending: 0, error: 0, failed: 0 },
    focus: null,
    framing: { focus: null, crops: {}, width: 1600, height: 1200, ratios: [] },
    ...over,
  }
}

const ITEMS: LibraryItem[] = [
  { type: 'folder', folder: { path: 'presse', name: 'Presse', count: 12 } },
  { type: 'folder', folder: { path: 'team', name: 'Team', count: 4 } },
  { type: 'file', file: file('f1', 'hafen-am-abend.jpg') },
  { type: 'file', file: file('f2', 'team-buero-02.jpg', { path: picture('slategray') }) },
  {
    type: 'file',
    file: file('f3', 'preisliste-2026.pdf', { contentType: 'application/pdf', path: '/media/f3/preisliste-2026.pdf' }),
  },
  {
    type: 'file',
    file: file('f4', 'messe-stand-mit-einem-sehr-langen-dateinamen.jpg', { path: picture('cadetblue') }),
  },
]

function register() {
  const app = getCurrentInstance()?.appContext.app
  if (!app) return
  const components = {
    KestrelMediaGridFile: MediaGridFile,
    KestrelMediaItemCheck: MediaItemCheck,
    KestrelMediaThumb: MediaThumb,
    KestrelMediaUploadTile: MediaUploadTile,
    KestrelMediaUsageMark: MediaUsageMark,
    KestrelMediaVariantChip: MediaVariantChip,
  }
  for (const [name, component] of Object.entries(components)) if (!app.component(name)) app.component(name, component)
}

const meta = {
  title: 'Admin/Lists/MediaTile',
  component: MediaGrid,
  args: {
    items: ITEMS,
    isSelected: (item: LibraryItem) => item.type === 'file' && item.file.id === 'f2',
    rovingKey: 'file:f1',
  },
  render: (args) => ({
    components: { MediaGrid },
    setup() {
      register()
      return { args }
    },
    template: '<div style="max-width: 720px; padding: 16px"><MediaGrid v-bind="args" /></div>',
  }),
} satisfies Meta<typeof MediaGrid>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const Hover: Story = { parameters: forcedOn({ hover: "[data-test='file-f1']" }) }
export const Focus: Story = {
  parameters: forcedOn({ focusVisible: ["[data-test='file-f1']", "[data-test='file-f2']"] }),
}
export const DropTarget: Story = { args: { dropTargetPath: 'presse' } }
export const WithCheckboxes: Story = { args: { checkboxes: true, selecting: true } }
export const Blocked: Story = { args: { pick: true, acceptPatterns: ['image/*'], typeRefusedLabel: 'Nur Bilder' } }

const USES: Record<string, number> = { f1: 3, f2: 1, f3: 0 }
export const WithUsage: Story = {
  args: { usageOf: (id: string) => USES[id] ?? null, parentPath: '', upLabel: 'Übergeordneter Ordner' },
}
