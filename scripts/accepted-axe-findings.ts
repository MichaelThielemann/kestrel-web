/** A violation of an axe rule in a story of the component catalogue, in one theme, with the selector of every element it names. */
export interface AxeFinding {
  story: string
  theme: string
  rule: string
  targets: readonly string[]
}

/** Findings of one rule that `storybook:axe` accepts: in these stories of a title, at these elements only. */
export interface AcceptedFindings {
  rule: string
  title: string
  stories: readonly string[]
  targets: readonly string[]
  reason: string
}

export const ACCEPTED: readonly AcceptedFindings[] = [
  {
    rule: 'aria-hidden-focus',
    title: 'Admin/UI/ActionMenu',
    stories: ['Long Text', 'Many Items', 'Open', 'Open Multiple', 'Open Selected'],
    targets: ['#storybook-root'],
    reason: 'The page behind the open menu is hidden, and the menu traps the focus until it is closed.',
  },
  {
    rule: 'aria-hidden-focus',
    title: 'Admin/UI/Menu',
    stories: [
      'Highlighted Danger Item',
      'Highlighted Item',
      'Hovered Item',
      'Long Label',
      'Many Items',
      'Multiple Items',
      'Multiple Items Highlighted',
      'Open',
      'Selected Item',
      'Selected Item Highlighted',
    ],
    targets: ['#storybook-root'],
    reason: 'The page behind the open menu is hidden, and the menu traps the focus until it is closed.',
  },
  {
    rule: 'aria-hidden-focus',
    title: 'Admin/UI/Select',
    stories: ['Long Text Open', 'Many Items Open', 'Many Items Scrolled', 'Near Bottom Open', 'Open'],
    targets: ['#storybook-root'],
    reason: 'The page behind the open list is hidden, and Tab and Shift+Tab close the list before the focus moves on.',
  },
  {
    rule: 'color-contrast',
    title: 'Admin/UI/Combobox',
    stories: ['Disabled Multiple'],
    targets: [
      '.ui-combobox__chip:nth-child(1) > span:nth-child(2)',
      '.ui-combobox__chip:nth-child(2) > span:nth-child(2)',
    ],
    reason: 'WCAG exempts the text of an inactive control from the contrast it asks for.',
  },
]

/** Compares the findings of a run in `themes` with the accepted ones: those that are not accepted, and the accepted ones that did not occur at every element listed. */
export function compareAccepted<F extends AxeFinding>(
  findings: readonly F[],
  themes: readonly string[],
  accepted = ACCEPTED,
): { unexpected: F[]; gone: AxeFinding[] } {
  const listed = accepted.flatMap(({ rule, title, stories, targets }) =>
    stories.flatMap((name) => themes.map((theme) => ({ story: `${title} / ${name}`, theme, rule, targets }))),
  )
  const same = (one: AxeFinding, other: AxeFinding): boolean =>
    one.rule === other.rule && one.theme === other.theme && one.story === other.story
  const holds = (whole: AxeFinding, part: AxeFinding): boolean =>
    part.targets.every((target) => whole.targets.includes(target))
  return {
    unexpected: findings.filter((finding) => !listed.some((entry) => same(entry, finding) && holds(entry, finding))),
    gone: listed.filter((entry) => !findings.some((finding) => same(entry, finding) && holds(finding, entry))),
  }
}
