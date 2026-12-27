/** A violation of an axe rule in a story of the component catalogue, in one theme. */
export interface AxeFinding { story: string; theme: string; rule: string }

/** The findings `storybook:axe` accepts, by rule and title, with the names of the stories; the reasons are in docs/architecture.md. */
export const ACCEPTED: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  "aria-hidden-focus": {
    "Admin/UI/ActionMenu": ["Long Text", "Many Items", "Open", "Open Multiple", "Open Selected"],
    "Admin/UI/Menu": ["Highlighted Danger Item", "Highlighted Item", "Hovered Item", "Long Label", "Many Items", "Multiple Items", "Multiple Items Highlighted", "Open", "Selected Item", "Selected Item Highlighted"],
    "Admin/UI/Select": ["Long Text Open", "Many Items Open", "Many Items Scrolled", "Near Bottom Open", "Open"],
  },
  "color-contrast": { "Admin/UI/Combobox": ["Disabled Multiple"] },
};

/** Compares the findings of a run in `themes` with the accepted ones: those that are not accepted, and the accepted ones that did not occur. */
export function compareAccepted<F extends AxeFinding>(findings: readonly F[], themes: readonly string[], accepted = ACCEPTED): { unexpected: F[]; gone: AxeFinding[] } {
  const listed = Object.entries(accepted).flatMap(([rule, titles]) =>
    Object.entries(titles).flatMap(([title, names]) => names.flatMap((name) => themes.map((theme) => ({ story: `${title} / ${name}`, theme, rule })))),
  );
  const keyOf = ({ story, theme, rule }: AxeFinding): string => [rule, theme, story].join("\n");
  const known = new Set(listed.map(keyOf));
  const found = new Set(findings.map(keyOf));
  return { unexpected: findings.filter((finding) => !known.has(keyOf(finding))), gone: listed.filter((finding) => !found.has(keyOf(finding))) };
}
