/** `problems` with the cause of held input in place of whatever else is said at its place, each cause there once. */
export function onePerPlace<P extends { pointer: string; cause: string }>(
  problems: readonly P[],
  held: readonly { pointer: string; cause: string }[] = [],
): P[] {
  const causes = new Map(held.map(({ pointer, cause }) => [pointer, cause]))
  const said = new Map(
    problems.map((problem): [string, P] => {
      const cause = causes.get(problem.pointer) ?? problem.cause
      return [JSON.stringify([problem.pointer, cause]), { ...problem, cause }]
    }),
  )
  return [...said.values()]
}
