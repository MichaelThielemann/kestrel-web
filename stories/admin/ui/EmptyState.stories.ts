import type { Meta, StoryObj } from '@storybook/vue3-vite'
import EmptyState from '#kestrel-admin/components/ui/EmptyState.vue'
import Button from '#kestrel-admin/components/ui/Button.vue'
import { labelStyle, matrixStyle } from '../../support/states'

const meta = {
  title: 'Admin/UI/EmptyState',
  component: EmptyState,
  args: {
    icon: 'file-text',
    title: 'Noch keine Seiten',
    description: 'Legen Sie die erste Seite an, um Inhalte zu veröffentlichen.',
  },
  render: (args) => ({
    components: { EmptyState },
    setup: () => ({ args }),
    template: '<EmptyState v-bind="args" />',
  }),
} satisfies Meta<typeof EmptyState>

export default meta
type Story = StoryObj<typeof meta>

export const Normal: Story = {}
export const TitleOnly: Story = { args: { icon: undefined, description: undefined, title: 'Keine Treffer' } }
export const WithAction: Story = {
  render: (args) => ({
    components: { EmptyState, Button },
    setup: () => ({ args }),
    template:
      '<EmptyState v-bind="args"><template #action><Button variant="primary">Seite anlegen</Button></template></EmptyState>',
  }),
}
export const WholePage: Story = {
  args: {
    title: 'Noch keine Medien',
    description: 'Laden Sie Bilder, Dateien und Videos hoch. Sie erscheinen dann hier.',
    illustration: true,
  },
  render: (args) => ({
    components: { EmptyState, Button },
    setup: () => ({ args }),
    template:
      '<EmptyState v-bind="args"><template #action><Button variant="primary" icon="upload">Hochladen</Button><Button icon="folder-plus">Ordner anlegen</Button></template></EmptyState>',
  }),
}
export const DropTarget: Story = {
  args: {
    icon: 'upload',
    title: 'Dateien hier ablegen',
    description: 'Lassen Sie die Dateien los, um sie hochzuladen.',
  },
  render: (args) => ({
    components: { EmptyState },
    setup: () => ({ args }),
    template: '<EmptyState v-bind="args" class="is-drop-target" />',
  }),
}
export const Media: Story = {
  args: {
    icon: 'image',
    title: 'Die Mediathek ist leer',
    description: 'Laden Sie Bilder hoch, um sie auf Seiten zu verwenden.',
  },
}
export const LongText: Story = {
  args: {
    title: 'Für diesen Filter wurden keine Weiterleitungen gefunden, die zur Suche passen',
    description:
      'Prüfen Sie die Schreibweise der Adresse oder entfernen Sie einzelne Filter, um wieder mehr Einträge zu sehen. Weiterleitungen werden erst nach dem Speichern angezeigt.',
  },
  render: (args) => ({
    components: { EmptyState },
    setup: () => ({ args }),
    template: '<EmptyState v-bind="args" style="max-width: 22rem" />',
  }),
}

export const Matrix: Story = {
  render: () => ({
    components: { EmptyState },
    setup: () => ({ matrixStyle, labelStyle }),
    template: `<div :style="matrixStyle">
      <span :style="labelStyle">leer</span><EmptyState icon="image" title="Noch kein Bild" description="Wählen Sie ein Bild aus der Mediathek oder laden Sie eines hoch." />
      <span :style="labelStyle">datei darüber</span><EmptyState class="is-drop-target" icon="upload" title="Datei hier ablegen" description="Lassen Sie die Datei los, um sie hochzuladen." />
    </div>`,
  }),
}
