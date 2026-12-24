/** Splits an identifier into parts after which a line may break: at camelCase boundaries and after `.`, `/`, `:`, `?`, `&`, `_` or `-`. */
export function wordBreakParts(name: string): string[] {
  return name.split(/(?<=[a-z0-9])(?=[A-Z])|(?<=[./:?&_-])/).filter((part) => part !== '')
}
