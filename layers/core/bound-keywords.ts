type Schema = Record<string, unknown>;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A bound a field declares as a count: a positive whole number, anything else is no bound. */
export function itemBound(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
}

/** A bound a field declares as a length: a non-negative whole number, anything else is no bound. */
export function lengthBound(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined;
}

/** A bound a field declares as a value of a number: any finite number, anything else is no bound. */
export function valueBound(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** The JSON Schema keywords the options of a text field state for the server: its longest length. */
export function textBounds(options: unknown): Schema {
  const maxLength = lengthBound(isObject(options) ? options.maxLength : undefined);
  return maxLength === undefined ? {} : { maxLength };
}

/** The JSON Schema keywords the options of a number field state for the server: its smallest and largest value. */
export function numberBounds(options: unknown): Schema {
  const min = valueBound(isObject(options) ? options.min : undefined);
  const max = valueBound(isObject(options) ? options.max : undefined);
  return { ...(min === undefined ? {} : { minimum: min }), ...(max === undefined ? {} : { maximum: max }) };
}

/** The JSON Schema keyword a list field states for the server: the most entries its `max` allows. */
export function itemsBounds(options: unknown): Schema {
  const maxItems = itemBound(isObject(options) ? options.max : undefined);
  return maxItems === undefined ? {} : { maxItems };
}
