import { ref } from 'vue'
import type { Meta, StoryObj } from '@storybook/vue3-vite'
import TableSort from '#kestrel-admin/components/ui/TableSort.vue'
import { forced, forcedOn, labelStyle, matrixStyle } from '../../support/states'

const meta = {
  title: 'Admin/UI/TableSort',
  component: TableSort,
  args: { field: 'title', sort: 'title' },
  render: (args) => ({
    components: { TableSort },
    setup() {
      const sort = ref('title')
      const toggle = (field: string) => {
        sort.value = sort.value === field ? `-${field}` : field
      }
      return { args, sort, toggle }
    },
    template: '<TableSort :field="args.field" :sort="sort" @sort="toggle">Titel</TableSort>',
  }),
} satisfies Meta<typeof TableSort>

export default meta
type Story = StoryObj<typeof meta>

export const Unsorted: Story = { args: { sort: 'updated' } }
export const Ascending: Story = { args: { sort: 'title' } }
export const Descending: Story = { args: { sort: '-title' } }
export const Hover: Story = { parameters: forced('hover') }
export const Pressed: Story = { parameters: forced('active') }
export const Focus: Story = { parameters: forced('focusVisible') }

export const Matrix: Story = {
  parameters: forcedOn({ hover: ['#sort-hover'], active: ['#sort-pressed'], focusVisible: ['#sort-focus'] }),
  render: () => ({
    components: { TableSort },
    setup: () => ({
      states: ['normal', 'hover', 'pressed', 'focus'],
      sorts: ['updated', 'title', '-title'],
      matrixStyle,
      labelStyle,
    }),
    template: `
      <div :style="matrixStyle">
        <template v-for="state in states" :key="state">
          <span :style="labelStyle">{{ state }}</span>
          <div style="display: flex; gap: 1.5rem">
            <TableSort v-for="(sort, i) in sorts" :id="i === 1 ? 'sort-' + state : undefined" :key="sort" field="title" :sort="sort">Titel</TableSort>
          </div>
        </template>
      </div>`,
  }),
}
