import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const PIPELINES_DIR = "pipelines";
const PIPELINES_ENTRY = "pipelines/index.ts";

/**
 * The warning for files of the backend's layout that this layer never loads: a `modules.ts` or a `pipelines/<name>.ts`
 * in a project without `pipelines/index.ts`. `undefined` when there are none or when `pipelines/index.ts` exists.
 */
export function orphanedEntryWarning(rootDir: string): string | undefined {
  if (existsSync(join(rootDir, PIPELINES_ENTRY))) return undefined;
  const pipelinesDir = join(rootDir, PIPELINES_DIR);
  const pipelineFiles = existsSync(pipelinesDir) ? readdirSync(pipelinesDir).filter((file) => file.endsWith(".ts")).sort() : [];
  const hasModules = existsSync(join(rootDir, "modules.ts"));
  if (pipelineFiles.length === 0 && !hasModules) return undefined;
  const lines = [
    ...(hasModules ? ["modules.ts is not loaded: the layer reads modules of your own from kestrel.modules.ts (`export default presetModules(config.modules, { \"<use>\": module })`)"] : []),
    ...(pipelineFiles.length === 0
      ? []
      : [`${pipelineFiles.map((file) => `${PIPELINES_DIR}/${file}`).join(", ")} ${pipelineFiles.length === 1 ? "is" : "are"} not loaded: the layer reads pipelines of your own only from ${PIPELINES_ENTRY}, which exports \`pipelines\` (\`[...preset.pipelines, yourPipeline]\`)`]),
    "create or change these files, then restart the server: the layer resolves them once at startup",
  ];
  return lines.join("\n");
}
