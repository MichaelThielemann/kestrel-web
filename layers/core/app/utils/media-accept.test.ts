import { describe, expect, it } from "vitest";
import { isMediaTypePattern, matchesMediaAccept, mediaAcceptPatterns, mediaAcceptProblem } from "./media-accept";

describe("media accept", () => {
  it("reads a media type and a wildcard over a top-level type as patterns, in any case", () => {
    expect(isMediaTypePattern("video/mp4")).toBe(true);
    expect(isMediaTypePattern("Video/*")).toBe(true);
    expect(isMediaTypePattern("image/svg+xml")).toBe(true);
  });

  it("refuses a bare type, a file extension, a wildcard type and a pattern with parameters", () => {
    for (const value of ["video", ".mp4", "*/*", "*/mp4", "video/mp4; codecs=avc1", ""]) expect(isMediaTypePattern(value)).toBe(false);
  });

  it("keeps the two shorthands and an absent value valid", () => {
    expect(mediaAcceptProblem(undefined)).toBeUndefined();
    expect(mediaAcceptProblem("any")).toBeUndefined();
    expect(mediaAcceptProblem("image")).toBeUndefined();
    expect(mediaAcceptProblem(["video/*", "image/png"])).toBeUndefined();
  });

  it("names the problem of an empty list, a bad entry and another shorthand", () => {
    expect(mediaAcceptProblem([])).toMatch(/at least one/);
    expect(mediaAcceptProblem(["video/*", ".mov"])).toMatch(/"\.mov"/);
    expect(mediaAcceptProblem("video")).toMatch(/"any", "image" or a list/);
  });

  it("turns the shorthands into patterns: every file for any, image wildcard for image", () => {
    expect(mediaAcceptPatterns(undefined)).toBeNull();
    expect(mediaAcceptPatterns("any")).toBeNull();
    expect(mediaAcceptPatterns("image")).toEqual(["image/*"]);
    expect(mediaAcceptPatterns([" Video/MP4 ", "video/webm"])).toEqual(["video/mp4", "video/webm"]);
  });

  it("matches a file by its exact type or the wildcard of its top-level type, ignoring parameters and case", () => {
    expect(matchesMediaAccept("video/mp4", ["video/*"])).toBe(true);
    expect(matchesMediaAccept("VIDEO/WebM", ["video/webm"])).toBe(true);
    expect(matchesMediaAccept("text/plain; charset=utf-8", ["text/plain"])).toBe(true);
    expect(matchesMediaAccept("image/jpeg", ["video/*"])).toBe(false);
    expect(matchesMediaAccept("video/quicktime", ["video/mp4", "video/webm"])).toBe(false);
  });

  it("matches every file without patterns and no file of an unknown type with them", () => {
    expect(matchesMediaAccept("", null)).toBe(true);
    expect(matchesMediaAccept("", ["video/*"])).toBe(false);
  });
});
