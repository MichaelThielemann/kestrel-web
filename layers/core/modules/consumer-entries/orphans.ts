import { existsSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { CONSUMER_ENTRIES } from '../../upgrade/aliases'

function entryOf(id: string): string {
  const entry = CONSUMER_ENTRIES.find((candidate) => candidate.id === id)?.entry
  if (entry === undefined) throw new Error(`consumer entry ${id} is not declared`)
  return entry
}

const PIPELINES_ENTRY = entryOf('#kestrel/consumer-pipelines')
const MODULES_ENTRY = entryOf('#kestrel/consumer-modules')
const PIPELINES_DIR = dirname(PIPELINES_ENTRY)

function isPipelineFile(file: string): boolean {
  return file.endsWith('.ts') && !file.endsWith('.d.ts') && !file.endsWith('.test.ts')
}

/**
 * The warning for files of the backend's layout that this layer never loads: a `modules.ts` or a `pipelines/<name>.ts`
 * in a project without `pipelines/index.ts`. `undefined` when there are none or when `pipelines/index.ts` exists.
 */
export function orphanedEntryWarning(rootDir: string): string | undefined {
  if (existsSync(join(rootDir, PIPELINES_ENTRY))) return undefined
  const pipelinesDir = join(rootDir, PIPELINES_DIR)
  const pipelineFiles = existsSync(pipelinesDir) ? readdirSync(pipelinesDir).filter(isPipelineFile).sort() : []
  const hasModules = existsSync(join(rootDir, 'modules.ts'))
  if (pipelineFiles.length === 0 && !hasModules) return undefined
  const lines = [
    ...(hasModules
      ? [
          `modules.ts is not read: the layer reads modules of your own from ${MODULES_ENTRY} (\`export default presetModules(config.modules, { "<use>": module })\`)`,
        ]
      : []),
    ...(pipelineFiles.length === 0
      ? []
      : [
          `${pipelineFiles.map((file) => `${PIPELINES_DIR}/${file}`).join(', ')} ${pipelineFiles.length === 1 ? 'is' : 'are'} not read as a pipeline entry: the layer reads pipelines of your own only from ${PIPELINES_ENTRY}, which exports \`pipelines\` (\`[...preset.pipelines, yourPipeline]\`)`,
        ]),
    'create or change these files, then restart the server: the layer resolves them once at startup',
  ]
  return lines.join('\n')
}
