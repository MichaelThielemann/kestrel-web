import type { Meta, StoryObj } from "@storybook/vue3-vite";
import Alert from "#kestrel-admin/components/ui/Alert.vue";
import { labelStyle, matrixStyle } from "../../support/states";

const meta = {
  title: "Admin/UI/Alert",
  component: Alert,
  args: { variant: "info", live: "off" },
  argTypes: {
    variant: { control: "inline-radio", options: ["info", "success", "warning", "error"] },
    live: { control: "inline-radio", options: ["auto", "off"] },
  },
  render: (args) => ({
    components: { Alert },
    setup: () => ({ args }),
    template: "<Alert v-bind=\"args\">Die Änderungen an «Über uns» wurden als Entwurf gespeichert.</Alert>",
  }),
} satisfies Meta<typeof Alert>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Info: Story = {};
export const Success: Story = { args: { variant: "success" } };
export const Warning: Story = { args: { variant: "warning" } };
export const Error: Story = { args: { variant: "error" } };

export const WithTitle: Story = {
  args: { variant: "warning" },
  render: (args) => ({
    components: { Alert },
    setup: () => ({ args }),
    template: "<Alert v-bind=\"args\"><template #title>Seite wird noch bearbeitet</template>Eine andere Person hat diese Seite geöffnet. Speichern kann ihre Änderungen überschreiben.</Alert>",
  }),
};

export const LongText: Story = {
  args: { variant: "error" },
  render: (args) => ({
    components: { Alert },
    setup: () => ({ args }),
    template: "<Alert v-bind=\"args\" style=\"max-width: 24rem\"><template #title>Veröffentlichung fehlgeschlagen</template>Die Pressemitteilung 2026 enthält einen Verweis auf eine Seite, die gelöscht wurde. Bitte ersetzen Sie den Link im Abschnitt «Weitere Informationen» und veröffentlichen Sie die Seite erneut.</Alert>",
  }),
};

export const Matrix: Story = {
  render: () => ({
    components: { Alert },
    setup: () => ({ matrixStyle, labelStyle }),
    template: `<div :style="matrixStyle">
      <span :style="labelStyle">info</span><Alert variant="info" live="off">Der Entwurf wurde automatisch gespeichert.</Alert>
      <span :style="labelStyle">success</span><Alert variant="success" live="off">Seite veröffentlicht.</Alert>
      <span :style="labelStyle">warning</span><Alert variant="warning" live="off">Das Bild hat keinen Alternativtext.</Alert>
      <span :style="labelStyle">error</span><Alert variant="error" live="off">Die Weiterleitung konnte nicht gespeichert werden.</Alert>
    </div>`,
  }),
};

export const Band: Story = {
  args: { variant: "warning", band: true },
};
