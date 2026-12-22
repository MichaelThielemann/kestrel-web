import { effectiveModuleConfig } from "@michaelthielemann/kestrel";
import type { PresetStep } from "../module-registry";
import type { PresetEntry } from "./compose";
import { MEDIA_TRASH_MODULE } from "./media-trash";

/** The pipeline that removes image metadata from the originals stored earlier, one page of the library per request. */
export const MEDIA_STRIP_PIPELINE = "stripStoredMedia";

/** Whether `modules` configure media-default with `stripImageMetadata` on, which is its default: only then does `media.stripStored` run instead of refusing with a conflict. */
export function mediaStripEnabled(modules: readonly { use: string; config?: unknown }[] | undefined): boolean {
  const entry = modules?.find((candidate) => candidate.use === MEDIA_TRASH_MODULE);
  if (entry === undefined) return false;
  const config = effectiveModuleConfig(entry);
  return typeof config !== "object" || config === null || Reflect.get(config, "stripImageMetadata") !== false;
}

/** The strip pipeline before any feature adds its steps; the emitted `media.updated` reaches everything that follows a changed original. */
export function mediaStripPipelines(): Record<string, PresetEntry<PresetStep>[]> {
  return {
    [MEDIA_STRIP_PIPELINE]: ["authn.requireUser", "authz.require:media.manage", "media.stripStored", "events.emit:media.updated"],
  };
}
