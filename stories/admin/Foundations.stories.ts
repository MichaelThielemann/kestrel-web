import type { Meta, StoryObj } from '@storybook/vue3-vite'
import Icon from '#kestrel-admin/components/ui/Icon.vue'
import Mark from '#kestrel-admin/components/ui/Mark.vue'
import Brand from '#kestrel-admin/components/ui/Brand.vue'
import { kestrelIcons } from '#kestrel-admin/utils/kestrel-icons'

const COLOURS: Record<string, string[]> = {
  Surfaces: ['bg-canvas', 'bg-surface', 'bg-subtle', 'bg-active', 'bg-inverse', 'overlay'],
  Borders: ['border', 'border-strong'],
  Text: ['text', 'text-secondary', 'text-muted', 'link-visited', 'on-inverse'],
  Disabled: ['disabled-text', 'disabled-bg', 'disabled-border', 'disabled-fill'],
  Accent: [
    'accent',
    'accent-hover',
    'accent-active',
    'on-accent',
    'accent-tint',
    'accent-tint-hover',
    'accent-tint-active',
    'focus-ring',
    'selection-bg',
  ],
  Success: ['success', 'success-hover', 'success-active', 'on-success', 'success-text', 'success-tint'],
  'Info and neutral': ['info', 'on-info', 'info-text', 'info-tint', 'neutral-text', 'neutral-tint'],
  Danger: ['danger', 'danger-hover', 'danger-active', 'on-danger', 'danger-text', 'danger-tint', 'danger-tint-active'],
  'Warning and search hits': [
    'warning',
    'warning-hover',
    'warning-active',
    'on-warning',
    'warning-icon',
    'warning-text',
    'warning-tint',
    'highlight',
    'highlight-current',
  ],
  'History lanes': ['lane-1', 'lane-2', 'lane-3', 'lane-4', 'lane-5', 'lane-6'],
}

const TYPE = [
  {
    name: 'text-sm / leading-sm',
    size: '--k-text-sm',
    leading: '--k-leading-sm',
    weight: '--k-weight-semibold',
    sample: 'Label, table head, meta, help text',
  },
  {
    name: 'text-md / leading-md',
    size: '--k-text-md',
    leading: '--k-leading-md',
    weight: '--k-weight-regular',
    sample: 'Content, fields, tabs, navigation, tables',
  },
  {
    name: 'text-md, medium',
    size: '--k-text-md',
    leading: '--k-leading-md',
    weight: '--k-weight-medium',
    sample: 'Button label',
  },
  {
    name: 'text-lg / leading-lg',
    size: '--k-text-lg',
    leading: '--k-leading-lg',
    weight: '--k-weight-bold',
    sample: 'Page title in the header',
  },
  {
    name: 'text-xl / leading-xl',
    size: '--k-text-xl',
    leading: '--k-leading-xl',
    weight: '--k-weight-semibold',
    sample: '1.284 key figure',
  },
]

const SPACES = [2, 4, 6, 8, 10, 12, 16, 20, 24]
const RADII = ['sm', 'md', 'lg', 'full']
const HEIGHTS = ['target-min', 'status', 'control-sm', 'row', 'control', 'row-lg', 'nav', 'panel-head', 'bar']

const section = 'display: grid; gap: var(--k-space-12); margin-block-end: var(--k-space-24)'
const heading =
  'margin: 0; font-size: var(--k-text-md); line-height: var(--k-leading-md); font-weight: var(--k-weight-semibold)'
const grid =
  'list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr)); gap: var(--k-space-8)'
const code =
  'font-family: var(--k-font-mono); font-size: var(--k-text-sm); line-height: var(--k-leading-sm); color: var(--k-text-secondary)'

const meta = {
  title: 'Admin/Foundations',
  parameters: { layout: 'fullscreen' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

export const Colours: Story = {
  render: () => ({
    setup: () => ({ groups: Object.entries(COLOURS), section, heading, grid, code }),
    template: `<div>
      <section v-for="[group, names] in groups" :key="group" :style="section">
        <h2 :style="heading">{{ group }}</h2>
        <ul :style="grid">
          <li v-for="name in names" :key="name" style="display: flex; align-items: center; gap: var(--k-space-8)">
            <span aria-hidden="true" :style="'flex: none; inline-size: 32px; block-size: 32px; border-radius: var(--k-radius-md); border: 1px solid var(--k-border-strong); background: var(--k-' + name + ')'" />
            <span :style="code">--k-{{ name }}</span>
          </li>
        </ul>
      </section>
    </div>`,
  }),
}

export const Type: Story = {
  render: () => ({
    setup: () => ({ rows: TYPE, section, code }),
    template: `<section :style="section">
      <div v-for="row in rows" :key="row.name" style="display: grid; gap: var(--k-space-2)">
        <span :style="code">{{ row.name }}</span>
        <p :style="'margin: 0; font-size: var(' + row.size + '); line-height: var(' + row.leading + '); font-weight: var(' + row.weight + ')'">{{ row.sample }}</p>
      </div>
      <p style="margin: 0"><em>Kursiv für Hervorhebungen im Text</em> und <a href="#type">ein Link im Fließtext</a>.</p>
    </section>`,
  }),
}

export const Spacing: Story = {
  render: () => ({
    setup: () => ({ spaces: SPACES, radii: RADII, heights: HEIGHTS, section, heading, code }),
    template: `<div>
      <section :style="section">
        <h2 :style="heading">Spaces</h2>
        <div v-for="space in spaces" :key="space" style="display: flex; align-items: center; gap: var(--k-space-12)">
          <span :style="code + '; inline-size: 7rem'">--k-space-{{ space }}</span>
          <span aria-hidden="true" :style="'block-size: 12px; inline-size: var(--k-space-' + space + '); background: var(--k-accent)'" />
        </div>
      </section>
      <section :style="section">
        <h2 :style="heading">Radii</h2>
        <div style="display: flex; gap: var(--k-space-16); flex-wrap: wrap">
          <div v-for="radius in radii" :key="radius" style="display: grid; gap: var(--k-space-4); justify-items: center">
            <span aria-hidden="true" :style="'inline-size: 48px; block-size: 48px; border: 2px solid var(--k-border-strong); border-radius: var(--k-radius-' + radius + ')'" />
            <span :style="code">--k-radius-{{ radius }}</span>
          </div>
        </div>
      </section>
      <section :style="section">
        <h2 :style="heading">Heights</h2>
        <div style="display: flex; align-items: flex-end; gap: var(--k-space-12); flex-wrap: wrap">
          <div v-for="height in heights" :key="height" style="display: grid; gap: var(--k-space-4); justify-items: center">
            <span aria-hidden="true" :style="'inline-size: 40px; block-size: var(--k-h-' + height + '); background: var(--k-accent-tint); border: 1px solid var(--k-accent)'" />
            <span :style="code">{{ height }}</span>
          </div>
        </div>
      </section>
      <section :style="section">
        <h2 :style="heading">Focus ring</h2>
        <button type="button" style="justify-self: start; block-size: var(--k-h-control); padding-inline: var(--k-space-12); border: 1px solid var(--k-border-strong); border-radius: var(--k-radius-md); background: var(--k-bg-surface)">Fokus per Tastatur</button>
      </section>
    </div>`,
  }),
}

export const Icons: Story = {
  render: () => ({
    components: { Icon },
    setup: () => ({ names: Object.keys(kestrelIcons), grid, code }),
    template: `<ul :style="grid">
      <li v-for="name in names" :key="name" style="display: flex; align-items: center; gap: var(--k-space-8)">
        <Icon :name="name" :size="16" /><Icon :name="name" :size="20" />
        <span :style="code">{{ name }}</span>
      </li>
    </ul>`,
  }),
}

export const BirdMark: Story = {
  name: 'Bird mark',
  render: () => ({
    components: { Mark, Brand },
    setup: () => ({ section, heading, code }),
    template: `<div>
      <section :style="section">
        <h2 :style="heading">Cuts</h2>
        <div style="display: flex; align-items: flex-end; gap: var(--k-space-24); color: var(--k-text)">
          <div v-for="size in [16, 24, 32, 64]" :key="size" style="display: grid; gap: var(--k-space-4); justify-items: center">
            <Mark :size="size" /><span :style="code">{{ size }} px</span>
          </div>
        </div>
      </section>
      <section :style="section">
        <h2 :style="heading">Rail tile</h2>
        <Brand />
      </section>
      <section :style="section">
        <h2 :style="heading">Labelled mark</h2>
        <span style="color: var(--k-accent)"><Mark :size="32" label="Kestrel" /></span>
      </section>
    </div>`,
  }),
}
