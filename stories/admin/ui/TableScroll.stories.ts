import type { Meta, StoryObj } from '@storybook/vue3-vite'
import Table from '#kestrel-admin/components/ui/Table.vue'
import TableScroll from '#kestrel-admin/components/ui/TableScroll.vue'
import { forcedOn } from '../../support/states'

const ROWS = [
  { id: 'u1', name: 'redaktion', roles: 'editor', active: 'Aktiv', factor: 'Eingerichtet', created: '12.12.2026' },
  {
    id: 'u2',
    name: 'maximiliane.musterfrau-langenbach',
    roles: 'editor, admin',
    active: 'Aktiv',
    factor: 'Nicht eingerichtet',
    created: '10.12.2026',
  },
  { id: 'u3', name: 'gast', roles: 'viewer', active: 'Inaktiv', factor: 'Nicht eingerichtet', created: '01.12.2026' },
]

const meta = {
  title: 'Admin/UI/TableScroll',
  component: TableScroll,
  args: { label: 'Benutzer' },
  render: (args) => ({
    components: { Table, TableScroll },
    setup: () => ({ args, rows: ROWS }),
    template: `
      <div style="max-width: 100%">
        <TableScroll v-bind="args">
          <Table :sticky="false">
            <template #head><th scope="col">Name</th><th scope="col">Rollen</th><th scope="col">Status</th><th scope="col">Zweiter Faktor</th><th scope="col">Angelegt</th></template>
            <template #body>
              <tr v-for="r in rows" :key="r.id"><td>{{ r.name }}</td><td>{{ r.roles }}</td><td>{{ r.active }}</td><td>{{ r.factor }}</td><td>{{ r.created }}</td></tr>
            </template>
          </Table>
        </TableScroll>
      </div>`,
  }),
} satisfies Meta<typeof TableScroll>

export default meta
type Story = StoryObj<typeof meta>

export const Fits: Story = {}
export const Narrow: Story = { globals: { viewport: { value: 'phone', isRotated: false } } }
export const NarrowFocus: Story = {
  globals: { viewport: { value: 'phone', isRotated: false } },
  parameters: forcedOn({ focusVisible: '.ui-table-scroll__region' }),
}
