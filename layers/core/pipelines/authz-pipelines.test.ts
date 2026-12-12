import { describe, expect, it } from "vitest";
import { presetAuthzPipelines } from "./authz-pipelines";

describe("presetAuthzPipelines", () => {
  it("lists login as the public write and keeps the module's default permissionless pipelines next to the own-account ones", () => {
    expect(presetAuthzPipelines(["ratelimit"])).toEqual({
      publicWrites: ["login"],
      permissionlessPipelines: ["me", "logout", "changePassword", "confirmPassword"],
    });
  });

  it("adds the second-factor setup under mfa", () => {
    expect(presetAuthzPipelines(["mfa"]).publicWrites).toEqual(["login", "setupSecondFactor"]);
  });

  it("leaves out an excluded pipeline and keeps an overridden one", () => {
    const lists = presetAuthzPipelines(["mfa"], { exclude: ["setupSecondFactor", "confirmPassword"], overrides: { login: ["authn.login"] } });
    expect(lists).toEqual({ publicWrites: ["login"], permissionlessPipelines: ["me", "logout", "changePassword"] });
  });
});
