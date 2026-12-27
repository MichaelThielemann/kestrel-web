import { ref } from 'vue'
import type { Meta, StoryObj } from '@storybook/vue3-vite'
import Table from '#kestrel-admin/components/ui/Table.vue'
import { forced, forcedOn } from '../../support/states'

const PAGES = [
  { id: 'p1', title: 'Über uns', status: 'Veröffentlicht', updated: '12.12.2026' },
  { id: 'p2', title: 'Pressemitteilung 2026', status: 'Entwurf', updated: '10.12.2026' },
  { id: 'p3', title: 'Kontakt', status: 'In Prüfung', updated: '08.12.2026' },
  { id: 'p4', title: 'Datenschutzerklärung', status: 'Veröffentlicht', updated: '01.12.2026' },
]

const meta = {
  title: 'Admin/UI/Table',
  component: Table,
  args: { sticky: true, plain: false },
  render: (args) => ({
    components: { Table },
    setup() {
      const selected = ref<string[]>(['p2'])
      return { args, pages: PAGES, selected }
    },
    template: `
      <Table v-bind="args">
        <template #head>
          <th class="ui-table__col--select" scope="col"><span class="ui-table__vh">Auswahl</span></th>
          <th scope="col">Titel</th><th scope="col">Status</th><th scope="col">Geändert</th>
        </template>
        <template #body>
          <tr v-for="p in pages" :key="p.id">
            <td class="ui-table__col--select"><input v-model="selected" type="checkbox" class="ui-checkbox" :value="p.id" :aria-label="p.title + ' auswählen'"></td>
            <td>{{ p.title }}</td><td>{{ p.status }}</td><td>{{ p.updated }}</td>
          </tr>
        </template>
      </Table>`,
  }),
} satisfies Meta<typeof Table>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const RowHover: Story = { parameters: forced('hover') }
export const RowFocus: Story = {
  parameters: forcedOn({ focusVisible: 'tbody tr:first-child' }),
  render: (args) => ({
    components: { Table },
    setup: () => ({ args, pages: PAGES }),
    template: `
      <Table v-bind="args" role="treegrid" aria-label="Seiten">
        <template #head><th scope="col">Titel</th><th scope="col">Status</th><th scope="col">Geändert</th></template>
        <template #body>
          <tr v-for="(p, i) in pages" :key="p.id" :tabindex="i === 0 ? 0 : -1" aria-level="1"><td>{{ p.title }}</td><td>{{ p.status }}</td><td>{{ p.updated }}</td></tr>
        </template>
      </Table>`,
  }),
}
export const Numbers: Story = {
  render: (args) => ({
    components: { Table },
    setup: () => ({ args }),
    template: `
      <Table v-bind="args">
        <template #head><th scope="col">Seite</th><th scope="col">Aufrufe</th><th scope="col">Ladezeit</th></template>
        <template #body>
          <tr><td>/</td><td data-numeric>12 480</td><td data-numeric>412 ms</td></tr>
          <tr><td>/kontakt</td><td data-numeric>1 204</td><td data-numeric>1 830 ms</td></tr>
        </template>
      </Table>`,
  }),
}
export const Plain: Story = { args: { plain: true } }
export const Empty: Story = {
  render: (args) => ({
    components: { Table },
    setup: () => ({ args }),
    template: `
      <Table v-bind="args">
        <template #head><th scope="col">Titel</th><th scope="col">Status</th></template>
        <template #body><tr><td colspan="2">Keine Seiten gefunden.</td></tr></template>
      </Table>`,
  }),
}
export const LongText: Story = {
  render: (args) => ({
    components: { Table },
    setup: () => ({ args }),
    template: `
      <div style="max-width: 28rem">
        <Table v-bind="args">
          <template #head><th scope="col">Titel</th><th scope="col">Status</th></template>
          <template #body><tr><td>Pressemitteilung zur Eröffnung des neuen Standorts mit allen Terminen, Ansprechpartnern und Anfahrtsbeschreibungen</td><td>Veröffentlicht</td></tr></template>
        </Table>
      </div>`,
  }),
}
export const ManyRows: Story = {
  render: (args) => ({
    components: { Table },
    setup: () => ({
      args,
      rows: Array.from({ length: 60 }, (_, i) => ({
        id: i,
        title: `Seite ${i + 1}`,
        status: i % 3 === 0 ? 'Entwurf' : 'Veröffentlicht',
      })),
    }),
    template: `
      <div style="max-height: 20rem; overflow: auto" tabindex="0" role="region" aria-label="Seitenliste">
        <Table v-bind="args">
          <template #head><th scope="col">Titel</th><th scope="col">Status</th></template>
          <template #body><tr v-for="r in rows" :key="r.id"><td>{{ r.title }}</td><td>{{ r.status }}</td></tr></template>
        </Table>
      </div>`,
  }),
}
export const StackedNarrow: Story = {
  globals: { viewport: { value: 'phone', isRotated: false } },
  args: { stack: true },
  render: (args) => ({
    components: { Table },
    setup: () => ({ args, pages: PAGES }),
    template: `
      <Table v-bind="args">
        <template #head><th scope="col">Titel</th><th scope="col">Status</th><th scope="col">Geändert</th></template>
        <template #body>
          <tr v-for="p in pages" :key="p.id"><td>{{ p.title }}</td><td>{{ p.status }}</td><td>{{ p.updated }}</td></tr>
          <tr><td colspan="3">Keine weiteren Seiten</td></tr>
        </template>
      </Table>`,
  }),
}
