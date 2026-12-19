import { describe, expect, it } from "vitest";
import { parsePreviewMessage, readyMessage, selectMessage, selectedMessage, zoomMessage } from "./preview-messages";

const ORIGIN = "https://example.test";

function messageEvent(data: unknown, origin = ORIGIN): MessageEvent {
  return new MessageEvent("message", { data, origin });
}

describe("build helpers", () => {
  it("builds a select message", () => {
    expect(selectMessage("b1")).toEqual({ type: "kestrel-preview:select", id: "b1" });
    expect(selectMessage(null)).toEqual({ type: "kestrel-preview:select", id: null });
  });

  it("builds a selected message", () => {
    expect(selectedMessage("b1")).toEqual({ type: "kestrel-preview:selected", id: "b1" });
    expect(selectedMessage(null)).toEqual({ type: "kestrel-preview:selected", id: null });
  });

  it("builds a selected message with the label of the frame", () => {
    expect(selectedMessage("b1", "Hero")).toEqual({ type: "kestrel-preview:selected", id: "b1", label: "Hero" });
  });


  it("builds a zoom message", () => {
    expect(zoomMessage(0.27)).toEqual({ type: "kestrel-preview:zoom", scale: 0.27 });
  });

  it("builds a ready message", () => {
    expect(readyMessage()).toEqual({ type: "kestrel-preview:ready" });
  });
});

describe("parsePreviewMessage", () => {
  it("parses a select message from the expected origin", () => {
    expect(parsePreviewMessage(messageEvent(selectMessage("b1")), ORIGIN)).toEqual(selectMessage("b1"));
  });

  it("parses a selected message from the expected origin", () => {
    expect(parsePreviewMessage(messageEvent(selectedMessage(null)), ORIGIN)).toEqual(selectedMessage(null));
  });



  it("parses a selected message with a label and rejects one whose label is no string", () => {
    expect(parsePreviewMessage(messageEvent(selectedMessage("b1", "Hero")), ORIGIN)).toEqual(selectedMessage("b1", "Hero"));
    expect(parsePreviewMessage(messageEvent({ type: "kestrel-preview:selected", id: "b1", label: 4 }), ORIGIN)).toBeNull();
  });

  it("parses a zoom message with a positive finite scale", () => {
    expect(parsePreviewMessage(messageEvent(zoomMessage(0.5)), ORIGIN)).toEqual(zoomMessage(0.5));
  });

  it("rejects a zoom message with a non-positive or non-numeric scale", () => {
    expect(parsePreviewMessage(messageEvent({ type: "kestrel-preview:zoom", scale: 0 }), ORIGIN)).toBeNull();
    expect(parsePreviewMessage(messageEvent({ type: "kestrel-preview:zoom", scale: "1" }), ORIGIN)).toBeNull();
    expect(parsePreviewMessage(messageEvent({ type: "kestrel-preview:zoom", scale: Number.NaN }), ORIGIN)).toBeNull();
  });

  it("parses a ready message from the expected origin", () => {
    expect(parsePreviewMessage(messageEvent(readyMessage()), ORIGIN)).toEqual(readyMessage());
  });

  it("rejects a message from a different origin", () => {
    expect(parsePreviewMessage(messageEvent(selectMessage("b1"), "https://evil.test"), ORIGIN)).toBeNull();
  });

  it("rejects a malformed payload", () => {
    expect(parsePreviewMessage(messageEvent(null), ORIGIN)).toBeNull();
    expect(parsePreviewMessage(messageEvent("a string"), ORIGIN)).toBeNull();
    expect(parsePreviewMessage(messageEvent({ type: "kestrel-preview:select", id: 42 }), ORIGIN)).toBeNull();
    expect(parsePreviewMessage(messageEvent({ type: "unknown" }), ORIGIN)).toBeNull();
  });
});
