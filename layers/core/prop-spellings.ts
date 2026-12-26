const camelized = (name: string): string => name.replace(/-(\w)/g, (_hyphen, sign: string) => sign.toUpperCase());

function spellingOf(sign: string): string {
  if (/[A-Z]/.test(sign)) return `(?:${sign}|-[${sign}${sign.toLowerCase()}])`;
  return /[0-9_]/.test(sign) ? `-?${sign}` : sign.replace(/[\\^$.*+?()[\]{}|]/, String.raw`\$&`);
}

/** A pattern for the names under which Vue passes a value to the prop `name` of a component, such as `body-text` for `bodyText`; undefined where the name itself is the only one. */
export function spellingPattern(name: string): string | undefined {
  const prop = camelized(name);
  return prop === name && !/[A-Z0-9_]/.test(name) ? undefined : `^${Array.from(prop, spellingOf).join("")}$`;
}
