import { hasModuleForStep, type ModulesByUse, type StepOwnerLookup } from "./modules";

export const SANITIZE_SVG_STEP = "sanitize.svg";

export function inlineTypesFor(kestrel: StepOwnerLookup, modules: ModulesByUse): string[] {
  return hasModuleForStep(modules, kestrel.steps.owner(SANITIZE_SVG_STEP)) ? ["image/svg+xml"] : [];
}
