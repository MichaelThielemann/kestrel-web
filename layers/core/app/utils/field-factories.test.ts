import { describe, expect, it } from "vitest";
import { KESTREL_FIELD, choiceField, dateRangeField, datetimeField, mediaField, textField, timeField, timeZoneField } from "./field-factories";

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

describe("media field accept", () => {
  it("serializes a list of media types into the options", () => {
    expect(mediaField({ accept: ["video/*"] })[KESTREL_FIELD].options).toEqual({ accept: ["video/*"] });
  });

  it("keeps the image and any shorthands", () => {
    expect(mediaField({ accept: "image" })[KESTREL_FIELD].options).toEqual({ accept: "image" });
    expect(mediaField({ accept: "any", multiple: true })[KESTREL_FIELD].options).toEqual({ accept: "any", multiple: true });
  });

  it("carries a list as written, for the block extraction to check", () => {
    expect(mediaField({ accept: ["video/*", ".mp4"] })[KESTREL_FIELD].options).toEqual({ accept: ["video/*", ".mp4"] });
  });
});

describe("sortable choice field", () => {
  const choices = [{ value: "red" }, { value: "blue" }];

  it("serializes sortable next to multiple and stores an array", () => {
    const declaration = choiceField({ choices, multiple: true, sortable: true });
    expect(declaration[KESTREL_FIELD].options).toEqual({ choices, multiple: true, sortable: true });
    expect(declaration.type).toBe(Array);
  });

  it("refuses sortable on a single choice with a message that names the missing option", () => {
    // @ts-expect-error sortable needs multiple: true
    expect(() => choiceField({ choices, sortable: true })).toThrow("`sortable` needs `multiple: true`");
  });

  it("refuses sortable together with display", () => {
    // @ts-expect-error sortable takes the place of display
    expect(() => choiceField({ choices, multiple: true, sortable: true, display: "buttons" })).toThrow("drop `display`");
  });
});

describe("choice field with a maximum", () => {
  const choices = [{ value: "red" }, { value: "blue" }];

  it("serializes max next to multiple", () => {
    expect(choiceField({ choices, multiple: true, max: 2 })[KESTREL_FIELD].options).toEqual({ choices, multiple: true, max: 2 });
  });

  it("refuses max on a single choice with a message that names the missing option", () => {
    // @ts-expect-error max needs multiple: true
    expect(() => choiceField({ choices, max: 2 })).toThrow("`max` needs `multiple: true`");
  });
});

describe("dateRangeField", () => {
  it("serializes the type, its options and a required range", () => {
    const declared = dateRangeField({ required: true, mode: "date", fromLabel: { en: "Opens", de: "Öffnet" }, toLabel: "Closes" });
    expect(declared[KESTREL_FIELD]).toEqual({ type: "dateRange", required: true, unique: false, options: { mode: "date", fromLabel: { en: "Opens", de: "Öffnet" }, toLabel: "Closes" } });
    expect(declared.type).toBe(Object);
  });

  it("gives every prop its own copy of an object default", () => {
    const declared = dateRangeField({ default: { from: 1_000, to: null } });
    const make = declared.default;
    expect(typeof make).toBe("function");
    if (typeof make !== "function") return;
    expect(make()).toEqual({ from: 1_000, to: null });
    expect(make()).not.toBe(make());
  });
});

describe("timeField and timeZoneField", () => {
  it("serializes the type, its step and a required time", () => {
    const declared = timeField({ required: true, step: 15, label: "Opens" });
    expect(declared[KESTREL_FIELD]).toEqual({ type: "time", required: true, unique: false, label: "Opens", options: { step: 15 } });
    expect(declared.type).toBe(String);
    expect(timeField()[KESTREL_FIELD]).toEqual({ type: "time", required: false, unique: false });
  });

  it("serializes a time zone and the zone field of a date field", () => {
    expect(timeZoneField({ required: true })[KESTREL_FIELD]).toEqual({ type: "timeZone", required: true, unique: false });
    expect(datetimeField({ precision: "date", zoneField: "zone" })[KESTREL_FIELD]).toEqual({ type: "datetime", required: false, unique: false, options: { precision: "date", zoneField: "zone" } });
    expect(dateRangeField({ mode: "date", zoneField: "zone" })[KESTREL_FIELD]).toEqual({ type: "dateRange", required: false, unique: false, options: { mode: "date", zoneField: "zone" } });
  });

  it("refuses a zone field on a range of times of day and the precision time by its type", () => {
    // @ts-expect-error a range of times of day has no time zone
    dateRangeField({ mode: "time", zoneField: "zone" });
    // @ts-expect-error the precision time was replaced by timeField()
    datetimeField({ precision: "time" });
  });
});
