import type { Meta, StoryObj } from '@storybook/vue3-vite'
import AdminBar from '#kestrel-admin/components/AdminBar.vue'
import Button from '#kestrel-admin/components/ui/Button.vue'
import TabList from '#kestrel-admin/components/ui/TabList.vue'

const TABS = [
  { id: 'config', label: 'Konfiguration' },
  { id: 'modules', label: 'Module' },
  { id: 'pipelines', label: 'Pipelines' },
  { id: 'triggers', label: 'Auslöser' },
  { id: 'live', label: 'Live' },
  { id: 'graph', label: 'Modulgraph' },
]

const meta = {
  title: 'Admin/Shell/AdminBar',
  component: AdminBar,
  args: { title: 'Seiten' },
  render: (args) => ({
    components: { AdminBar, Button },
    setup: () => ({ args }),
    template: `<AdminBar v-bind="args"><Button variant="primary" size="sm" icon="plus">Neue Seite</Button></AdminBar>`,
  }),
} satisfies Meta<typeof AdminBar>

export default meta
type Story = StoryObj<typeof meta>

export const TitleAndAction: Story = {}

export const WithContext: Story = {
  args: { title: 'Übersicht' },
  render: (args) => ({
    components: { AdminBar },
    setup: () => ({ args }),
    template: `<AdminBar v-bind="args"><template #context>Wählen Sie einen Bereich, um seine Inhalte zu verwalten.</template></AdminBar>`,
  }),
}

export const WithTabs: Story = {
  args: { title: 'Insights' },
  render: (args) => ({
    components: { AdminBar, TabList },
    setup: () => ({ args, tabs: TABS }),
    template: `<AdminBar v-bind="args"><template #context>Kern 7.0.0 · 14 Module · 9 Pipelines</template><template #tabs><TabList :tabs="tabs" model-value="modules" id-prefix="story" label="Insights-Bereiche" /></template></AdminBar><div v-for="tab in tabs" :id="'story-panel-' + tab.id" :key="tab.id" role="tabpanel" :aria-labelledby="'story-tab-' + tab.id" :hidden="tab.id !== 'modules'" style="padding: 12px">Bereich „{{ tab.label }}“</div>`,
  }),
}

export const WithTabsNarrow: Story = { ...WithTabs, globals: { viewport: { value: 'phone', isRotated: false } } }

export const LongTitleNarrow: Story = {
  args: { title: 'Termine, Veranstaltungen und Kursangebote für Mitglieder' },
  globals: { viewport: { value: 'phone', isRotated: false } },
}

export const Tabbed: Story = {
  args: {
    title: 'System',
    tabbed: true,
    moreItems: [
      { label: 'Rückgängig', value: 'undo' },
      { label: 'Speichern', value: 'save' },
    ],
  },
  render: (args) => ({
    components: { AdminBar, Button, TabList },
    setup: () => ({ args, tabs: TABS }),
    template: `<AdminBar v-bind="args"><template #tabs><TabList :tabs="tabs" model-value="modules" id-prefix="story" label="Bereiche" overflow="menu" /></template><Button variant="primary" size="sm" icon="check">Speichern</Button></AdminBar><div v-for="tab in tabs" :id="'story-panel-' + tab.id" :key="tab.id" role="tabpanel" :aria-labelledby="'story-tab-' + tab.id" :hidden="tab.id !== 'modules'" style="padding: 12px">Bereich „{{ tab.label }}“</div>`,
  }),
}

export const TabbedNarrow: Story = {
  ...Tabbed,
  decorators: [() => ({ template: `<div style="max-inline-size: 640px"><story /></div>` })],
}
