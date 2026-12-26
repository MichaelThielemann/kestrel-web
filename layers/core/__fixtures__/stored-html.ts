import { createValidator } from "@michaelthielemann/kestrel-validate-jsonschema/impl";
import { silentLogger } from "@michaelthielemann/kestrel/logger";

/** Answers with a rich text as the server stores it. */
export async function htmlStorage(): Promise<(html: string) => string> {
  const validator = await createValidator({ schemas: { "notes.text": { type: "string", format: "html" } }, maxDepth: 64, maxNodes: 1000 }, process.cwd(), silentLogger);
  return (html) => String(validator.sanitize("notes.text", html));
}
