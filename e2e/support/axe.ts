import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'

/** The axe rule tags that make up WCAG 2.2 level AA, including the levels it builds on. */
export const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

/** Runs axe against the page's current state and returns one line per violation: rule, impact and the targets. */
export async function violations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze()
  return results.violations.map(
    (violation) =>
      `${violation.id} (${violation.impact ?? 'unknown'}): ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
  )
}
