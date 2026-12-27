export type Translate = (key: string, params?: Record<string, unknown>) => string

/** The heading of a dependency level and the sentence that says what the level holds; level 0 holds the triggers. */
export function levelText(t: Translate, level: number): { title: string; sentence: string } {
  if (level === 0) return { title: t('insights.graph.lane.triggers'), sentence: t('insights.graph.lane.triggersHelp') }
  return {
    title: t('insights.graph.lane.level', { level }),
    sentence:
      level === 1 ? t('insights.graph.lane.levelFirst') : t('insights.graph.lane.levelNext', { previous: level - 1 }),
  }
}
