/** Attribute on `<html>` that names how a page is delivered; only the renderer writes it, into the exported HTML. */
export const DELIVERY_ATTRIBUTE = "data-kestrel-delivery";

/** Value of {@link DELIVERY_ATTRIBUTE} on a page exported for a static host. */
export const STATIC_DELIVERY = "static";

/** Attribute on `<html>` that names the build that rendered the page, on every public page, live or exported. */
export const BUILD_ATTRIBUTE = "data-kestrel-build";

/** Response header a public page carries when its server render left parts of the page out (a block that threw, a block type without a component, or data that failed to load); its value is the number of such parts. */
export const RENDER_PROBLEMS_HEADER = "x-kestrel-render-problems";

const RENDER_PROBLEMS_REASON = /^renderer\/nuxt: .* rendered without (\d+) (?:part\(s\) of the page|block\(s\) that threw or have no component in app\/blocks\/)[ ;]/;

/** The reason the renderer gives for a page refused because of {@link RENDER_PROBLEMS_HEADER}. */
export function renderProblemsReason(path: string, count: string): string {
  return `renderer/nuxt: ${path} rendered without ${count} part(s) of the page (blocks that threw or have no component in app/blocks/, or data that failed to load); the server log names them`;
}

/** The number of parts named by a reason from {@link renderProblemsReason}, `undefined` for any other reason. */
export function renderProblemsCount(reason: string | null | undefined): number | undefined {
  const count = reason === null || reason === undefined ? undefined : RENDER_PROBLEMS_REASON.exec(reason)?.[1];
  return count === undefined ? undefined : Number(count);
}
