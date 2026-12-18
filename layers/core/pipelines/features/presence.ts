import type { TriggerConfig } from "@michaelthielemann/kestrel/defineConfig";
import type { PresetStep } from "../../module-registry";
import type { PresetContext } from "../base";
import type { PresetEntry } from "../compose";
import { collectionNames, isGenericCollection, DEFAULT_COLLECTIONS } from "../collections";
import type { CollectionModel } from "../collections";
import type { FeatureModule } from "../index";

export const PRESENCE_MODULE = "@michaelthielemann/kestrel-presence-memory";

export interface PresencePipelineNames {
  touch: string;
  leave: string;
}

/** The pipelines that mark the caller as present on a record of `name` and end that mark: `touch<Singular>Presence`, `leave<Singular>Presence`. */
export function presencePipelineNames(name: string): PresencePipelineNames {
  const { singular } = collectionNames(name);
  return { touch: `touch${singular}Presence`, leave: `leave${singular}Presence` };
}

/** The collections the `presence` feature covers: `pages` and every generic `multi` collection, whose records the record editor opens. */
export function presenceCollections(collections: Record<string, CollectionModel>): string[] {
  return Object.entries(collections).filter(([name, model]) => isGenericCollection(name) && model.kind === "multi").map(([name]) => name);
}

export default function presence(context: PresetContext): FeatureModule {
  const collections = context.collections ?? DEFAULT_COLLECTIONS;
  const pipelines: Record<string, PresetEntry<PresetStep>[]> = {};
  const triggers: TriggerConfig[] = [];
  for (const name of presenceCollections(collections)) {
    const names = presencePipelineNames(name);
    const guard: PresetEntry<PresetStep>[] = ["authn.requireUser", `authz.require:${name}.write`];
    pipelines[names.touch] = [...guard, `presence.touch:${name}`];
    pipelines[names.leave] = [...guard, `presence.leave:${name}`];
    const path = `/${name}/:id/presence`;
    triggers.push({ http: `POST ${path}`, pipeline: names.touch }, { http: `DELETE ${path}`, pipeline: names.leave });
  }
  return {
    modules: [PRESENCE_MODULE],
    pipelines,
    patches: [{ pipeline: "logout", steps: ["presence.leaveAll"], at: "before", anchor: "authn.logout" }],
    triggers,
  };
}
