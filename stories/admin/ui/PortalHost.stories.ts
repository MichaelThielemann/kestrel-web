import type { Meta, StoryObj } from "@storybook/vue3-vite";
import { ref } from "vue";
import PortalHost from "#kestrel-admin/components/ui/PortalHost.vue";
import Popover from "#kestrel-admin/components/ui/Popover.vue";

const meta = {
  title: "Admin/UI/PortalHost",
  component: PortalHost,
  render: () => ({
    components: { Popover },
    setup() {
      const open = ref(true);
      return { open };
    },
    template: `
      <div style="padding: 6rem 4rem; max-width: 36rem">
        <p>Der Portal-Host ist bereits in jeder Story eingebunden. Dialoge, Popover und Menüs erscheinen in diesem Element außerhalb der Seite, aber im Admin-Design.</p>
        <Popover v-model:open="open" align="start">
          <template #trigger>
            <KestrelUiButton variant="secondary">Beispiel öffnen</KestrelUiButton>
          </template>
          <p style="margin: 0">Dieser Inhalt liegt im Portal-Host.</p>
        </Popover>
      </div>`,
  }),
} satisfies Meta<typeof PortalHost>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PortaledPopover: Story = {};
