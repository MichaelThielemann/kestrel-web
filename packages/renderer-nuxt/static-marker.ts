/** Attribute on `<html>` that names how a page is delivered; only the renderer writes it, into the exported HTML. */
export const DELIVERY_ATTRIBUTE = "data-kestrel-delivery";

/** Value of {@link DELIVERY_ATTRIBUTE} on a page exported for a static host. */
export const STATIC_DELIVERY = "static";

/** Attribute on `<html>` that names the build that rendered the page, on every public page, live or exported. */
export const BUILD_ATTRIBUTE = "data-kestrel-build";

/** Response header a public page carries when its server render left parts of the page out (a block that threw, a block type without a component, or data that failed to load); its value is the number of such parts. */
export const RENDER_PROBLEMS_HEADER = "x-kestrel-render-problems";

/** A block type or a request the server render left out of a page, or the page itself when its render failed outside the blocks. */
export interface RenderProblem {
  /** `error`: the block threw; `unknown`: the block type has no component; `request`: data failed to load; `page`: the render ended outside the blocks. */
  kind: "error" | "unknown" | "request" | "page";
  /** The block type, or what the request asked for, such as `media "m1"`; empty for `page`. */
  type: string;
  /** The block's id in the stored document. */
  id?: string;
  /** Where the block sits among the visible blocks, from 1; a block in a slot follows its parent and the slot, as in `2.left.1`. */
  position?: string;
  message?: string;
}

/** A block named by a reason from {@link renderProblemsReason}. */
export type FailedBlock = Pick<RenderProblem, "type" | "id" | "position"> & { kind: "error" | "unknown" };

/** What a stored reason says about the parts a page was refused for: the blocks it names, whether the page failed outside its blocks, and how many parts it does not name. */
export interface RenderFailure {
  blocks: FailedBlock[];
  outside: boolean;
  others: number;
}

const NAMED_PROBLEMS = 10;
const MESSAGE_LENGTH = 200;
const READ_LENGTH = 5 * MESSAGE_LENGTH;
const PLACES = /(?:file:\/\/)?(?:[A-Za-z]:)?(?:[\\/][^\s\\/:'"()?]+)+(?::\d+)*|(?<=")[A-Za-z][A-Za-z\d+.-]{0,15}:\/\/[^"]*(?=")|\b[A-Za-z][A-Za-z\d+.-]{0,15}:\/\/[^\s"<>]+/g;
const TO_SERVER_FILE = /^.*\.(?:[cm]?[jt]sx?|vue|json|sqlite|db)(?![A-Za-z\d])(?::\d+)*/;
const QUERY = /\?[^\s"=?]*=[^\s"]*/g;
const COUNTED_REASON = /^renderer\/nuxt: .* rendered without (\d+) (?:part\(s\) of the page|block\(s\) that threw or have no component in app\/blocks\/)[ ;]/;
const BLOCK_LINE = /^(?:\S+: )?Block ("(?:[^"\\]|\\.)*")(?: \(position ([^,()]+)(?:, id ([^()]+))?\))? (failed to render|has no component)/;
const PAGE_LINE = /^(?:\S+: )?Page failed to render outside its blocks/;
const REQUEST_LINE = /^(?:\S+: )?Request for .* failed/;
const MORE_LINE = /^(\d+) more$/;

function shortAddress(text: string): string {
  if (!URL.canParse(text)) return "[address]";
  const { protocol, host, pathname, username, password, search, hash } = new URL(text);
  return username + password + search + hash === "" ? text : `${protocol}//${host}${pathname}`;
}

function shortPlace(place: string): string {
  if (/^(?!file:)[^\\/]{2,}:\/\//i.test(place)) return shortAddress(place);
  return place.replace(TO_SERVER_FILE, "[server file]");
}

function firstWords(message: string): string {
  const line = message.split(/[\r\n]/, 1)[0] ?? "";
  if (line.length <= READ_LENGTH) return line;
  const head = line.slice(0, READ_LENGTH);
  return head.slice(0, head.lastIndexOf(" ") + 1) || head;
}

/** The first line of an error's message, shortened for a status: without paths of server files, and without the user info, query and fragment of addresses. */
export function shortMessage(message: string | undefined): string {
  const line = firstWords(message ?? "").replace(PLACES, shortPlace).replace(QUERY, "").trim();
  if (line === "") return "no message";
  return line.length > MESSAGE_LENGTH ? `${line.slice(0, MESSAGE_LENGTH - 1)}…` : line;
}

function problemText(problem: RenderProblem): string {
  if (problem.kind === "page") return `Page failed to render outside its blocks: ${shortMessage(problem.message)}; fix the layout or the component that throws`;
  if (problem.kind === "request") return `Request for ${problem.type} failed: ${shortMessage(problem.message)}; check the source if the next attempts fail too`;
  const place = problem.position === undefined ? "" : ` (position ${problem.position}${problem.id === undefined ? "" : `, id ${problem.id}`})`;
  const block = `Block ${JSON.stringify(problem.type)}${place}`;
  if (problem.kind === "unknown") return `${block} has no component in app/blocks/; add the component or remove the block`;
  return `${block} failed to render: ${shortMessage(problem.message)}; fix the block or remove it`;
}

/** The reason the renderer gives for a page it refuses because its render left parts out: one line for each of the first ten problems, with what failed, the cause and the fix. */
export function renderProblemsReason(path: string, problems: readonly RenderProblem[]): string {
  const lines = problems.slice(0, NAMED_PROBLEMS).map(problemText);
  if (problems.length > NAMED_PROBLEMS) lines.push(`${problems.length - NAMED_PROBLEMS} more`);
  return `${path}: ${lines.join("\n")}`;
}

/** The reason for a page whose response carries {@link RENDER_PROBLEMS_HEADER} while the target reported no problem. */
export function countedProblemsReason(path: string, count: string): string {
  return `renderer/nuxt: ${path} rendered without ${count} part(s) of the page (blocks that threw or have no component in app/blocks/, or data that failed to load); the server log names them`;
}

function blockOf(line: string): FailedBlock | undefined {
  const [, type, position, id, verb] = BLOCK_LINE.exec(line) ?? [];
  if (type === undefined) return undefined;
  const parsed: unknown = JSON.parse(type);
  return { kind: verb === "has no component" ? "unknown" : "error", type: String(parsed), ...(position === undefined ? {} : { position }), ...(id === undefined ? {} : { id }) };
}

/** What a reason from {@link renderProblemsReason} or {@link countedProblemsReason} names, `undefined` for any other reason. */
export function renderFailureOf(reason: string | null | undefined): RenderFailure | undefined {
  if (reason === null || reason === undefined) return undefined;
  const count = COUNTED_REASON.exec(reason)?.[1];
  if (count !== undefined) return { blocks: [], outside: false, others: Number(count) };
  const failure: RenderFailure = { blocks: [], outside: false, others: 0 };
  for (const line of reason.split("\n")) {
    const block = blockOf(line);
    if (block !== undefined) failure.blocks.push(block);
    else if (PAGE_LINE.test(line)) failure.outside = true;
    else if (REQUEST_LINE.test(line)) failure.others += 1;
    else failure.others += Number(MORE_LINE.exec(line)?.[1] ?? 0);
  }
  return failure.blocks.length > 0 || failure.outside || failure.others > 0 ? failure : undefined;
}
