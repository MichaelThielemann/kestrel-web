import { describe, expect, it } from "vitest";
import { declaredValues } from "./declared-values";

describe("declaredValues", () => {
  it("passes a prop that hot module replacement added to the same component object", () => {
    const component = { props: { heading: String } };
    const stored = { heading: "a", title: "b" };
    expect(declaredValues(component, stored)).toEqual({ heading: "a" });

    Object.assign(component, { props: { heading: String, title: String } });

    expect(declaredValues(component, stored)).toEqual({ heading: "a", title: "b" });
  });
});
