import type { Finding, Rule } from '@michaelthielemann/kestrel-upgrade/plugin'
import { layerProjectData } from './load'
import { docsAnchor } from './ruleHelpers'

const PUBLIC_BEYOND_GRANTS = 'preset/data-public-beyond-grants'

/** What the data files publish although visitors may not read it through the API, confirmed by `confirmPublic` in `shared/data.ts`: one finding per collection, as information. */
export const publicDataRule: Rule = {
  id: PUBLIC_BEYOND_GRANTS,
  check(ctx) {
    const notes = layerProjectData(ctx.project)?.presetNotes ?? []
    return notes
      .filter((note) => note.code === PUBLIC_BEYOND_GRANTS)
      .map((note, index): Finding => ({
        id: `${PUBLIC_BEYOND_GRANTS}:${index}`,
        rule: PUBLIC_BEYOND_GRANTS,
        severity: 'info',
        tier: 'source',
        where: { file: 'shared/data.ts' },
        message: note.message,
        suggestion: 'keep it if these fields are meant for everyone; otherwise take them out of shared/data.ts',
        fix: { kind: 'none' },
        docs: docsAnchor('preset-data-public-beyond-grants'),
      }))
  },
}
