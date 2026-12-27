import { ref } from 'vue'
import type { Meta, StoryObj } from '@storybook/vue3-vite'
import SortList from '#kestrel-admin/components/ui/SortList.vue'
import SortRow from '#kestrel-admin/components/ui/SortRow.vue'
import { reorder } from '#kestrel-admin/utils/reorder'
import { forcedOn, labelStyle, matrixStyle } from '../../support/states'

interface Entry {
  key: string
  label: string
}

const TEAM: Entry[] = [
  { key: 'anna', label: 'Anna Keller' },
  { key: 'markus', label: 'Markus Weber' },
  { key: 'lena', label: 'Lena Schmidt' },
]

const FILES: Entry[] = [
  { key: 'f1', label: 'team-buero-02.jpg' },
  { key: 'f2', label: 'workshop-kunden.jpg' },
  { key: 'f3', label: 'messe-stand-01-mit-einem-sehr-langen-dateinamen.jpg' },
]

const meta = {
  title: 'Admin/UI/SortList',
  component: SortList,
  args: {
    items: TEAM,
    label: 'Ausgewählte Teammitglieder',
    removable: true,
    numbered: true,
    reorderable: true,
    disabled: false,
  },
  render: (args, context) => ({
    components: { SortList },
    setup() {
      const items = ref<Entry[]>(context.name === 'Single' ? TEAM.slice(0, 1) : [...TEAM])
      const move = (from: number, to: number) => {
        items.value = reorder(items.value, from, to)
      }
      const remove = (key: string) => {
        items.value = items.value.filter((item) => item.key !== key)
      }
      return { args, items, move, remove }
    },
    template: `<div style="max-width: 288px; padding: 16px">
      <SortList v-bind="args" :items="items" @move="move" @remove="remove" />
    </div>`,
  }),
} satisfies Meta<typeof SortList>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const WithThumbnails: Story = {
  args: { items: FILES, label: 'Galerie', numbered: false },
  render: (args) => ({
    components: { SortList },
    setup() {
      const items = ref<Entry[]>([...FILES])
      const move = (from: number, to: number) => {
        items.value = reorder(items.value, from, to)
      }
      return { args, items, move }
    },
    template: `<div style="max-width: 288px; padding: 16px">
      <SortList v-bind="args" :items="items" @move="move">
        <template #lead><span aria-hidden="true"><KestrelUiIcon name="image" :size="16" /></span></template>
      </SortList>
    </div>`,
  }),
}
export const ButtonHover: Story = { parameters: forcedOn({ hover: '.ui-sort-row__btn' }) }
export const GripFocus: Story = { parameters: forcedOn({ focusVisible: "[data-key='markus'] .ui-sort-row__grip" }) }
export const Fixed: Story = { args: { reorderable: false, removable: false } }
export const Disabled: Story = { args: { disabled: true } }
export const Single: Story = {}

export const States: Story = {
  render: () => ({
    components: { SortRow },
    setup: () => ({ matrixStyle, labelStyle }),
    template: `<div :style="matrixStyle + '; padding: 16px; max-width: 520px'">
      <span :style="labelStyle">rest</span>
      <ul style="list-style: none; margin: 0; padding: 0"><SortRow label="Anna Keller" :index="1" :total="3" hint-id="h" reorderable removable /></ul>
      <span :style="labelStyle">grip lifted</span>
      <ul style="list-style: none; margin: 0; padding: 0"><SortRow label="Anna Keller" :index="1" :total="3" hint-id="h" reorderable removable lifted /></ul>
      <span :style="labelStyle">.is-dragging</span>
      <ul style="list-style: none; margin: 0; padding: 0"><SortRow label="Anna Keller" :index="1" :total="3" hint-id="h" reorderable removable dragging /></ul>
      <span :style="labelStyle">.is-drop-target</span>
      <ul style="list-style: none; margin: 0; padding: 12px 0 0"><SortRow label="Anna Keller" :index="1" :total="3" hint-id="h" reorderable removable drop-before /></ul>
      <span :style="labelStyle">warning</span>
      <ul style="list-style: none; margin: 0; padding: 0"><SortRow label="Anna Keller" :index="1" :total="3" hint-id="h" reorderable removable warning warning-label="Alternativtext fehlt" /></ul>
      <span :style="labelStyle">note</span>
      <ul style="list-style: none; margin: 0; padding: 0"><SortRow label="Anna Keller" :index="1" :total="3" hint-id="h" reorderable removable note="Der Pfad ist schon vergeben." /></ul>
      <span :style="labelStyle">first, last</span>
      <ul style="list-style: none; margin: 0; padding: 0; display: grid; gap: 4px">
        <SortRow label="Erste Zeile" :index="0" :total="2" hint-id="h" reorderable removable />
        <SortRow label="Letzte Zeile" :index="1" :total="2" hint-id="h" reorderable removable />
      </ul>
      <p id="h" hidden>Leertaste hebt an, Pfeiltasten verschieben.</p>
    </div>`,
  }),
}
