import { ref } from 'vue'
import type { Meta, StoryObj } from '@storybook/vue3-vite'
import TabList from '#kestrel-admin/components/ui/TabList.vue'
import { forced, forcedOn, labelStyle, matrixStyle } from '../../support/states'

const TABS = [
  { id: 'content', label: 'Inhalt' },
  { id: 'seo', label: 'Suchmaschinen' },
  { id: 'media', label: 'Medien' },
  { id: 'history', label: 'Verlauf' },
]

const meta = {
  title: 'Admin/UI/TabList',
  component: TabList,
  args: {
    tabs: TABS,
    modelValue: 'content',
    idPrefix: 'story',
    label: 'Seitenbereiche',
    orientation: 'horizontal',
    variant: 'segmented',
  },
  argTypes: {
    orientation: { control: 'inline-radio', options: ['horizontal', 'vertical'] },
    variant: { control: 'inline-radio', options: ['segmented', 'tiles'] },
  },
  render: (args) => ({
    components: { TabList },
    setup() {
      const value = ref('content')
      return { args, value }
    },
    template: `<TabList v-bind="args" v-model="value" /><div v-for="tab in args.tabs" :id="args.idPrefix + '-panel-' + tab.id" :key="tab.id" role="tabpanel" :aria-labelledby="args.idPrefix + '-tab-' + tab.id" :hidden="tab.id !== value" style="padding: 1rem 0">Bereich „{{ tab.label }}“</div>`,
  }),
} satisfies Meta<typeof TabList>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const Hover: Story = { parameters: forced('hover') }
export const Pressed: Story = { parameters: forced('active') }
export const Focus: Story = { parameters: forced('focusVisible') }
export const Tiles: Story = { args: { variant: 'tiles' } }
export const Vertical: Story = { args: { orientation: 'vertical' } }
export const VerticalTiles: Story = { args: { orientation: 'vertical', variant: 'tiles' } }
export const CustomTabSlot: Story = {
  render: (args) => ({
    components: { TabList },
    setup() {
      const value = ref('content')
      return { args, value }
    },
    template: `
      <TabList v-bind="args" v-model="value">
        <template #tab="{ tab, selected }"><strong v-if="selected">{{ tab.label }}</strong><span v-else>{{ tab.label }}</span></template>
      </TabList>
      <div v-for="tab in args.tabs" :id="args.idPrefix + '-panel-' + tab.id" :key="tab.id" role="tabpanel" :aria-labelledby="args.idPrefix + '-tab-' + tab.id" :hidden="tab.id !== value" style="padding: 1rem 0">Bereich „{{ tab.label }}“</div>`,
  }),
}
export const ManyItems: Story = {
  args: { tabs: Array.from({ length: 14 }, (_, i) => ({ id: `t${i + 1}`, label: `Bereich ${i + 1}` })) },
  render: (args) => ({
    components: { TabList },
    setup() {
      const value = ref('t3')
      return { args, value }
    },
    template: `<TabList v-bind="args" v-model="value" /><div v-for="tab in args.tabs" :id="args.idPrefix + '-panel-' + tab.id" :key="tab.id" role="tabpanel" :aria-labelledby="args.idPrefix + '-tab-' + tab.id" :hidden="tab.id !== value" style="padding: 1rem 0">Bereich „{{ tab.label }}“</div>`,
  }),
}
export const LongText: Story = {
  args: {
    tabs: [
      { id: 'a', label: 'Zugriffsrechte und Veröffentlichungsfreigaben der Redaktion' },
      { id: 'b', label: 'Kurz' },
    ],
  },
  render: (args) => ({
    components: { TabList },
    setup() {
      const value = ref('a')
      return { args, value }
    },
    template: `<div style="max-width: 20rem"><TabList v-bind="args" v-model="value" /><div v-for="tab in args.tabs" :id="args.idPrefix + '-panel-' + tab.id" :key="tab.id" role="tabpanel" :aria-labelledby="args.idPrefix + '-tab-' + tab.id" :hidden="tab.id !== value" style="padding: 1rem 0">Bereich „{{ tab.label }}“</div></div>`,
  }),
}

const VARIANTS = ['segmented', 'tiles'] as const

export const Matrix: Story = {
  parameters: forcedOn({
    hover: VARIANTS.flatMap((v) => [
      `#tabs-${v}-hover [data-state=off]:nth-child(2)`,
      `#tabs-${v}-selected-hover [data-state=on]`,
    ]),
    active: VARIANTS.map((v) => `#tabs-${v}-pressed [data-state=off]:nth-child(2)`),
    focusVisible: VARIANTS.map((v) => `#tabs-${v}-focus [data-state=on]`),
  }),
  render: (args) => ({
    components: { TabList },
    setup: () => ({
      args,
      states: ['normal', 'hover', 'pressed', 'focus', 'selected-hover'],
      variants: VARIANTS,
      matrixStyle,
      labelStyle,
    }),
    template: `
      <div :style="matrixStyle">
        <template v-for="variant in variants" :key="variant">
          <template v-for="state in states" :key="state">
            <span :style="labelStyle">{{ variant }} / {{ state }}</span>
            <div :id="'tabs-' + variant + '-' + state"><TabList v-bind="args" :variant="variant" :id-prefix="'m-' + variant + '-' + state" :label="'Bereiche ' + variant + ' ' + state" /><div v-for="tab in args.tabs" :id="'m-' + variant + '-' + state + '-panel-' + tab.id" :key="tab.id" role="tabpanel" :hidden="tab.id !== args.modelValue">{{ tab.label }}</div></div>
          </template>
        </template>
      </div>`,
  }),
}

export const OverflowMenu: Story = {
  args: { overflow: 'menu' },
  decorators: [() => ({ template: `<div style="max-inline-size: 320px"><story /></div>` })],
}

const MARKED = TABS.map((tab) => ({
  ...tab,
  mark: tab.id === 'seo' || tab.id === 'history' ? 'Handlungsbedarf' : undefined,
  markTone: tab.id === 'history' ? ('danger' as const) : undefined,
}))

export const Marks: Story = { args: { tabs: MARKED } }
export const MarksInOverflowMenu: Story = {
  args: { tabs: MARKED, overflow: 'menu' },
  decorators: [() => ({ template: `<div style="max-inline-size: 240px"><story /></div>` })],
}
