
import type { RenderProblem } from "./static-marker.ts";

export interface NuxtBuildAssets {
  dir: string;
  paths: string[];
}

export interface NuxtTarget {
  /**
   * Fetches `path` from the app in the same process. For a page the renderer passes `onProblem`, which the app calls for
   * each part the server render leaves out; what it reports reaches the stored status, never a response.
   */
  fetch: (path: string, onProblem?: (problem: RenderProblem) => void) => Promise<Response>;

  dev?: boolean;
  baseURL?: string;
  buildAssets?: NuxtBuildAssets;
}

let target: NuxtTarget | undefined;

export function setNuxtRenderer(app: NuxtTarget): void {
  target = app;
}

export function nuxtTarget(): NuxtTarget {
  if (!target) throw new Error("renderer/nuxt: no Nuxt app registered - call setNuxtRenderer() before boot()");
  return target;
}
