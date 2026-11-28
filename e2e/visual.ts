import { buildPlayground, runPlaywrightInContainer } from "./support/container.ts";
import { VISUAL_IMAGE } from "./support/env.ts";

buildPlayground();
runPlaywrightInContainer(VISUAL_IMAGE, ["visual"], ["KESTREL_E2E_VISUAL=1"]);
