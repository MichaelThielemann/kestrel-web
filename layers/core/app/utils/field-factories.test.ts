import { describe, expect, it } from "vitest";
import { KESTREL_FIELD, choiceField, textField } from "./field-factories";

const hint = { en: "Shown in the browser tab.", de: "Erscheint im Browser-Tab." };

describe("field factory hint", () => {
  it("serializes the hint at the top level of the field", () => {
    expect(textField({ hint })[KESTREL_FIELD].hint).toEqual(hint);
  });

  it("keeps the hint in options as well until the next major release", () => {
    expect(textField({ hint })[KESTREL_FIELD].options).toEqual({ hint });
  });

  it("serializes a plain string as a hint", () => {
    expect(textField({ hint: "Short" })[KESTREL_FIELD].hint).toBe("Short");
  });

  it("leaves both places out for a field without a hint", () => {
    const field = textField({ maxLength: 80 })[KESTREL_FIELD];
    expect("hint" in field).toBe(false);
    expect(field.options).toEqual({ maxLength: 80 });
  });

  it("serializes the hint of a field with a required option set", () => {
    const field = choiceField({ choices: [{ value: "a", label: "A" }], hint })[KESTREL_FIELD];
    expect(field.hint).toEqual(hint);
    expect(field.options?.choices).toEqual([{ value: "a", label: "A" }]);
  });
});
