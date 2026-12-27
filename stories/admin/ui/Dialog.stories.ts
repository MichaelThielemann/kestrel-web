import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { ref } from 'vue'
import Dialog from '#kestrel-admin/components/ui/Dialog.vue'

const meta = {
  title: 'Admin/UI/Dialog',
  component: Dialog,
  parameters: { layout: 'fullscreen' },
  args: {
    open: true,
    title: 'Seite veröffentlichen',
    description: 'Die Seite „Über uns“ wird sofort für alle Besucher sichtbar.',
    size: 'md',
    nested: false,
    persistent: false,
  },
  argTypes: {
    size: { control: 'inline-radio', options: ['md', 'lg', 'xl', 'screen'] },
  },
  render: (args) => ({
    components: { Dialog },
    setup() {
      const open = ref<boolean>(args.open === true)
      return { args, open }
    },
    template: `
      <Dialog v-bind="args" v-model:open="open">
        <p>Möchten Sie die Änderungen jetzt veröffentlichen? Eine frühere Version bleibt im Verlauf erhalten.</p>
        <template #footer>
          <KestrelUiButton variant="secondary" @click="open = false">Abbrechen</KestrelUiButton>
          <KestrelUiButton variant="primary" @click="open = false">Veröffentlichen</KestrelUiButton>
        </template>
      </Dialog>`,
  }),
} satisfies Meta<typeof Dialog>

export default meta
type Story = StoryObj<typeof meta>

export const Open: Story = {}
export const WithoutDescription: Story = { args: { description: undefined } }
export const Large: Story = { args: { size: 'lg', title: 'Medien auswählen' } }
export const ExtraLarge: Story = { args: { size: 'xl', title: 'Bild bearbeiten' } }
export const Fill: Story = { args: { size: 'xl', fill: true, title: 'Bild bearbeiten' } }
export const Persistent: Story = { args: { persistent: true, title: 'Änderungen werden gespeichert' } }
export const Nested: Story = {
  args: { nested: true, title: 'Weiterleitung löschen', description: 'Diese Weiterleitung wird dauerhaft entfernt.' },
}
export const LongContent: Story = {
  render: (args) => ({
    components: { Dialog },
    setup() {
      const open = ref<boolean>(args.open === true)
      const paragraphs = Array.from(
        { length: 24 },
        (_, index) =>
          `Absatz ${index + 1}: Die Pressemitteilung 2026 beschreibt die neuen Funktionen der Redaktionsoberfläche im Detail.`,
      )
      return { args, open, paragraphs }
    },
    template: `
      <Dialog v-bind="args" v-model:open="open" title="Änderungsverlauf">
        <p v-for="text in paragraphs" :key="text">{{ text }}</p>
        <template #footer>
          <KestrelUiButton variant="primary" @click="open = false">Schließen</KestrelUiButton>
        </template>
      </Dialog>`,
  }),
}
export const FooterWithHint: Story = {
  render: (args) => ({
    components: { Dialog },
    setup() {
      const open = ref<boolean>(args.open === true)
      return { args, open }
    },
    template: `
      <Dialog v-bind="args" v-model:open="open" title="Änderungen übernehmen">
        <p>Zwei Felder unterscheiden sich von der gespeicherten Fassung.</p>
        <template #footer>
          <KestrelUiButton variant="secondary" @click="open = false">Abbrechen</KestrelUiButton>
          <KestrelUiButton variant="primary" @click="open = false">Übernehmen</KestrelUiButton>
          <p>Wählen Sie für jedes Feld eine Fassung, bevor Sie übernehmen.</p>
        </template>
      </Dialog>`,
  }),
}
export const Narrow: Story = {
  ...FooterWithHint,
  globals: { viewport: { value: 'phone', isRotated: false } },
}
export const Closed: Story = {
  args: { open: false },
  render: (args) => ({
    components: { Dialog },
    setup() {
      const open = ref<boolean>(args.open === true)
      return { args, open }
    },
    template: `
      <div>
        <KestrelUiButton @click="open = true">Seite veröffentlichen</KestrelUiButton>
        <Dialog v-bind="args" v-model:open="open"><p>Möchten Sie die Seite jetzt veröffentlichen?</p></Dialog>
      </div>`,
  }),
}
