import type { Condition, ConditionOperator, ConditionRule } from "./app/types/kestrel";
import { conditionMatcher, hasConditionMatcher } from "./condition-matcher";
import { isEmptyValue } from "./empty-value";

/** The name of the field beside a condition that `path` refers to (`title` or `./title`); `undefined` for any other path. */
export function siblingField(path: string): string | undefined {
  const name = path.startsWith("./") ? path.slice(2) : path;
  return name === "" || name.includes("/") || name.includes(".") ? undefined : name;
}

/** The names of the fields that `condition` reads, at any depth. */
export function conditionFields(condition: Condition): string[] {
  if ("and" in condition) return condition.and.flatMap(conditionFields);
  if ("or" in condition) return condition.or.flatMap(conditionFields);
  if ("not" in condition) return conditionFields(condition.not);
  const name = siblingField(condition.field);
  return name === undefined ? [] : [name];
}

type OrderOperator = "gt" | "gte" | "lt" | "lte";

function inOrder<T extends number | string>(dep: T, target: T, op: OrderOperator): boolean {
  if (op === "gt") return dep > target;
  if (op === "gte") return dep >= target;
  if (op === "lt") return dep < target;
  return dep <= target;
}

function compare(dep: unknown, target: unknown, op: OrderOperator): boolean {
  if (typeof dep === "number" && typeof target === "number") return inOrder(dep, target, op);
  return typeof dep === "string" && typeof target === "string" && inOrder(dep, target, op);
}

function matchesRegexp(dep: unknown, pattern: unknown): boolean {
  return typeof dep === "string" && typeof pattern === "string" && conditionMatcher()(pattern, dep);
}

/** Whether `condition` tests a `regexp` at any depth, so that judging it needs the pattern engine. */
export function usesRegexp(condition: Condition): boolean {
  if ("and" in condition) return condition.and.some(usesRegexp);
  if ("or" in condition) return condition.or.some(usesRegexp);
  if ("not" in condition) return usesRegexp(condition.not);
  return condition.op?.regexp !== undefined;
}

function matchOperator(dep: unknown, op: ConditionOperator): boolean {
  for (const [key, target] of Object.entries(op)) {
    if (target === undefined) continue;
    let ok: boolean;
    switch (key) {
      case "eq":
        ok = dep === target;
        break;
      case "ne":
        ok = dep !== target;
        break;
      case "gt":
      case "gte":
      case "lt":
      case "lte":
        ok = compare(dep, target, key);
        break;
      case "in":
        ok = Array.isArray(target) && (target as unknown[]).includes(dep);
        break;
      case "notIn":
        ok = Array.isArray(target) && !(target as unknown[]).includes(dep);
        break;
      case "regexp":
        ok = matchesRegexp(dep, target);
        break;
      case "empty":
        ok = target ? isEmptyValue(dep) : !isEmptyValue(dep);
        break;
      default:
        ok = false;
    }
    if (!ok) return false;
  }
  return true;
}

function evaluateRule(rule: ConditionRule, scope: Record<string, unknown>): boolean {
  const name = siblingField(rule.field);
  const dep = name === undefined ? undefined : scope[name];
  if (rule.is !== undefined) return dep === rule.is;
  if (rule.op) return matchOperator(dep, rule.op);
  return !isEmptyValue(dep);
}

/** Whether a field with `condition` is shown beside the values in `scope`. */
export function evaluateCondition(condition: Condition, scope: Record<string, unknown>): boolean {
  if ("and" in condition) return condition.and.every((c) => evaluateCondition(c, scope));
  if ("or" in condition) return condition.or.some((c) => evaluateCondition(c, scope));
  if ("not" in condition) return !evaluateCondition(condition.not, scope);
  return evaluateRule(condition, scope);
}

/** Whether a field is shown beside the values in `scope`; one without a condition, or with a `regexp` nothing can judge yet, is. */
export function isFieldVisible(field: { condition?: Condition } | null | undefined, scope: Record<string, unknown>): boolean {
  if (!field?.condition || (usesRegexp(field.condition) && !hasConditionMatcher())) return true;
  return evaluateCondition(field.condition, scope);
}
