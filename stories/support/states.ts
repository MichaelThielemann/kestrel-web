/** Pseudo-classes that `storybook-addon-pseudo-states` can force on a story. */
export type PseudoState = "hover" | "active" | "focus" | "focusVisible" | "focusWithin" | "visited";

/** Parameters that force one pseudo-class on every element of a story. */
export function forced(state: PseudoState): { pseudo: Partial<Record<PseudoState, boolean>> } {
  return { pseudo: { [state]: true } };
}

/** Parameters that force pseudo-classes on the elements matching the given selectors only. */
export function forcedOn(states: Partial<Record<PseudoState, string | string[]>>): { pseudo: Partial<Record<PseudoState, string | string[]>> } {
  return { pseudo: states };
}

/** Styles of the grid a state matrix story lays its cells out in. */
export const matrixStyle = "display: grid; grid-template-columns: max-content 1fr; gap: 0.75rem 1.5rem; align-items: center";

/** Style of a row label in a state matrix. */
export const labelStyle = "font-size: 0.75rem; color: var(--k-text-secondary); font-family: ui-monospace, monospace";
