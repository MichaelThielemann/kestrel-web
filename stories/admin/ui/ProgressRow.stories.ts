import type { Meta, StoryObj } from "@storybook/vue3-vite";
import ProgressRow from "#kestrel-admin/components/ui/ProgressRow.vue";
import Icon from "#kestrel-admin/components/ui/Icon.vue";
import type { ProgressRowProgress, ProgressRowStatus, ProgressRowTone } from "#kestrel-admin/utils/progress-row";

interface ProgressRowArgs {
  title: string;
  meta?: string;
  status?: ProgressRowStatus;
  progress?: ProgressRowProgress;
  message?: string;
  tone?: ProgressRowTone;
  truncate?: boolean;
}

const meta = {
  title: "Admin/UI/ProgressRow",
  component: ProgressRow,
  args: { title: "titelbild-startseite.jpg", meta: "2,4 MB", tone: "default", truncate: false },
  argTypes: { tone: { control: "select", options: ["default", "muted", "success", "warning", "danger"] } },
  decorators: [() => ({ template: "<div style=\"width: 28rem; max-width: 100%\"><story /></div>" })],
} satisfies Meta<ProgressRowArgs>;

export default meta;
type Story = StoryObj<ProgressRowArgs>;

export const Normal: Story = {};
export const Uploading: Story = {
  args: {
    status: { text: "Wird hochgeladen", busy: true },
    progress: { value: 40, label: "Upload titelbild-startseite.jpg", valueText: "40 Prozent" },
  },
};
export const Indeterminate: Story = {
  args: {
    status: { text: "Wird verarbeitet", busy: true },
    progress: { label: "Verarbeitung titelbild-startseite.jpg" },
  },
};
export const Success: Story = {
  args: { tone: "success", status: { text: "Hochgeladen", icon: "circle-check", tone: "success" } },
};
export const Warning: Story = {
  args: { tone: "warning", status: { text: "Ohne Alternativtext", icon: "triangle-alert", tone: "warning" } },
};
export const Error: Story = {
  args: {
    tone: "danger",
    status: { text: "Fehlgeschlagen", icon: "circle-x", tone: "danger" },
    message: "Die Datei ist größer als 10 MB.",
  },
};
export const Muted: Story = { args: { tone: "muted", status: { text: "Abgebrochen", icon: "x", tone: "muted" } } };
export const WithLeading: Story = {
  render: (args) => ({
    components: { ProgressRow, Icon },
    setup: () => ({ args }),
    template: "<ProgressRow v-bind=\"args\"><template #leading><Icon name=\"image\" :size=\"20\" /></template></ProgressRow>",
  }),
  args: { status: { text: "Hochgeladen", icon: "circle-check", tone: "success" } },
};
export const LongText: Story = {
  args: {
    title: "pressemitteilung-2026-jahresrueckblick-mit-allen-standorten-und-ansprechpartnern-final-v3.pdf",
    meta: "18,7 MB",
    truncate: true,
    status: { text: "Hochgeladen", icon: "circle-check", tone: "success" },
  },
};
export const ManyItems: Story = {
  render: () => ({
    components: { ProgressRow },
    template: `<div style="display: flex; flex-direction: column; gap: 0.5rem">
      <ProgressRow title="startseite-hero.jpg" meta="2,4 MB" tone="success" :status="{ text: 'Hochgeladen', icon: 'circle-check', tone: 'success' }" />
      <ProgressRow title="team-foto.png" meta="5,1 MB" :status="{ text: 'Wird hochgeladen', busy: true }" :progress="{ value: 65, label: 'Upload team-foto.png', valueText: '65 Prozent' }" />
      <ProgressRow title="broschuere.pdf" meta="12 MB" tone="danger" :status="{ text: 'Fehlgeschlagen', icon: 'circle-x', tone: 'danger' }" message="Die Verbindung wurde unterbrochen." />
      <ProgressRow title="logo.svg" meta="8 KB" tone="muted" :status="{ text: 'Wartet', icon: 'clock', tone: 'muted' }" />
    </div>`,
  }),
};
