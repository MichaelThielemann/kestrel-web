import type { Condition, ConditionOperator, ConditionRule } from "./app/types/kestrel";
import { isEmptyValue } from "./empty-value";

function resolvePath(field: string, scope: Record<string, unknown>): unknown {
  const key = field.startsWith("./") ? field.slice(2) : field;
  if (key === "" || key.startsWith("/") || key.startsWith("..") || key.includes("/") || key.includes(".")) {
    return undefined;
  }
  return scope[key];
}

function compare(dep: unknown, target: number | string, op: "gt" | "gte" | "lt" | "lte"): boolean {
  if (typeof dep !== typeof target || (typeof dep !== "number" && typeof dep !== "string")) return false;
  if (op === "gt") return dep > target;
  if (op === "gte") return dep >= target;
  if (op === "lt") return dep < target;
  return dep <= target;
}

function matchesPattern(dep: unknown, pattern: unknown): boolean {
  if (typeof dep !== "string" || typeof pattern !== "string") return false;
  try {
    return new RegExp(pattern, "u").test(dep);
  } catch {
    return false;
  }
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
        // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- Object.entries(op) types values as `any` for a plain interface; op is declared ConditionOperator so target is number | string for these keys
        ok = compare(dep, target as number | string, key);
        break;
      case "in":
        ok = Array.isArray(target) && (target as unknown[]).includes(dep);
        break;
      case "notIn":
        ok = Array.isArray(target) && !(target as unknown[]).includes(dep);
        break;
      case "regexp":
        ok = matchesPattern(dep, target);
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
  const dep = resolvePath(rule.field, scope);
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

/** Whether a field is shown beside the values in `scope`; one without a condition always is. */
export function isFieldVisible(field: { condition?: Condition } | null | undefined, scope: Record<string, unknown>): boolean {
  return !field?.condition || evaluateCondition(field.condition, scope);
}
