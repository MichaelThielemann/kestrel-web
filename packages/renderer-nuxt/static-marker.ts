/** Attribute on `<html>` that names how a page is delivered; only the renderer writes it, into the exported HTML. */
export const DELIVERY_ATTRIBUTE = "data-kestrel-delivery";

/** Value of {@link DELIVERY_ATTRIBUTE} on a page exported for a static host. */
export const STATIC_DELIVERY = "static";

/** Attribute on `<html>` that names the build that rendered the page, on every public page, live or exported. */
export const BUILD_ATTRIBUTE = "data-kestrel-build";

/** Response header a public page carries when its server render left blocks out (a block that threw, or a block type without a component); its value is the number of such blocks. */
export const RENDER_PROBLEMS_HEADER = "x-kestrel-render-problems";
