import type { Locator, Page } from "@playwright/test";
import { EXCEL, GOOGLE_SHEETS, SHEET_AS_TEXT } from "../../../layers/admin/app/utils/__fixtures__/clipboards.ts";
import { idOf, isRecord, type Api } from "../../support/api.ts";
import { paste } from "../../support/clipboard.ts";
import { save, treeBlock } from "../../support/editor.ts";
import { ADMIN_STATE } from "../../support/env.ts";
import { expect, test } from "../../support/fixtures.ts";

test.use({ storageState: ADMIN_STATE });

const HOURS = "<table><thead><tr><th></th><th>Halle 1</th><th>Halle 2</th></tr></thead><tbody><tr><td>Montag</td><td><p>9 Uhr</p><p>14 Uhr</p></td><td></td></tr><tr><td colspan=\"3\">Sonntag geschlossen</td></tr></tbody></table>";
const HOURS_AS_TEXT = "<p>| Halle 1 | Halle 2</p><p>Montag | 9 Uhr 14 Uhr</p><p>Sonntag geschlossen</p>";
const TABLE_NOTE = "Tabelle in Absätze umgewandelt: eine Zeile je Absatz, Zellen durch senkrechte Striche ( | ) getrennt. Keine Tabellen möglich.";
const PICTURE = "<img src=\"https://example.test/hafen.png\" alt=\"Hafen\" width=\"300\" height=\"200\">";

const field = (page: Page, name: string): Locator => page.locator(`[data-field-key="${name}"]`);
const editorIn = (scope: Locator): Locator => scope.locator(".ProseMirror");
const noteIn = (scope: Locator): Locator => scope.locator(".ui-note-line");

async function openTexts(page: Page, api: Api, slug: string, props: Record<string, unknown> = {}): Promise<string> {
  const id = idOf(await api.call("POST", "/pages", { locale: "de", slug, title: "Einfügen", status: "draft", body: [{ id: "t1", type: "texts", props: { short: "<p>Kurz</p>", ...props } }] }));
  await page.goto(`/admin/pages/${id}?locale=de`);
  await treeBlock(page, "Mehrere Texte").click();
  await expect(editorIn(field(page, "first"))).toBeVisible();
  return id;
}

async function storedProps(api: Api, id: string): Promise<Record<string, unknown>> {
  const { body } = await api.call("GET", `/admin/pages/${id}?locale=de`);
  const block: unknown = Array.isArray(body) ? body[0] : undefined;
  return isRecord(block) && isRecord(block.props) ? block.props : {};
}

async function empty(page: Page, editor: Locator): Promise<void> {
  await editor.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
}

async function type(page: Page, text: string): Promise<void> {
  for (const [at, line] of text.split("\n").entries()) {
    if (at > 0) await page.keyboard.press("Enter");
    if (line !== "") await page.keyboard.type(line);
  }
}

test("pasted text gives the same document as the same text typed, wherever the cursor stands", async ({ page, adminApi }) => {
  const id = await openTexts(page, adminApi, "einfuegen-text");
  const [typed, pasted] = [editorIn(field(page, "first")), editorIn(field(page, "second"))];
  const left = async (): Promise<void> => {
    await page.waitForTimeout(100);
    await page.keyboard.press("ArrowLeft");
    await page.waitForTimeout(100);
  };
  const bold = async (): Promise<void> => page.keyboard.press("Control+b");
  const cases: [name: string, before: string, move: (() => Promise<void>) | null, text: string][] = [
    ["empty lines", "", null, "Eins\n\n\nZwei"],
    ["spaces", "", null, "  Eins   zwei  \n   \n drei"],
    ["empty lines at the edges", "", null, "\n\nEins\n\n"],
    ["inside a word", "ab", left, "Eins\n\nZwei"],
    ["bold", "", bold, "Eins\n\nZwei"],
    ["at the end of a heading", "## Titel", null, " eins\nZwei\n\nDrei"],
    ["inside a heading", "## Titel", left, "Eins\n\nZwei"],
    ["a list", "- Punkt", null, " eins\nZwei\nDrei"],
    ["a list that an empty line ends", "- Punkt", null, "\nZwei\n\nDrei\n\nVier"],
    ["a quote", "> Zitat", null, " eins\nZwei\n\nDrei\n\nVier"],
  ];
  for (const [name, before, move, text] of cases) {
    for (const editor of [typed, pasted]) {
      await empty(page, editor);
      await page.keyboard.type(before);
      await move?.();
      if (editor === typed) await type(page, text);
      else await paste(page, { text });
    }
    expect(await pasted.innerHTML(), name).toBe(await typed.innerHTML());
  }

  await empty(page, pasted);
  await paste(page, { text: "  Eins  zwei\r\n\r\n\r\nDrei" });
  await save(page);
  expect((await storedProps(adminApi, id)).second).toBe("<p>  Eins  zwei</p><p></p><p></p><p>Drei</p>");
  await page.reload();
  await treeBlock(page, "Mehrere Texte").click();
  await expect(pasted.locator("p")).toHaveText(["  Eins  zwei", "", "", "Drei"], { useInnerText: false });
});

test("a pasted table becomes one paragraph per row, the field says so until the next change, and one undo takes it back", async ({ page, adminApi }) => {
  const id = await openTexts(page, adminApi, "einfuegen-tabelle", { first: "<p>Öffnungszeiten</p>" });
  const scope = field(page, "first");
  const editor = editorIn(scope);
  await expect(noteIn(scope)).toHaveCount(0);
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" ab Mai");
  await page.keyboard.press("Enter");
  await paste(page, { html: HOURS, text: "Halle 1\tHalle 2" });
  await expect(editor.locator("p")).toHaveText(["Öffnungszeiten ab Mai", "| Halle 1 | Halle 2", "Montag | 9 Uhr 14 Uhr", "Sonntag geschlossen"]);
  await expect(noteIn(scope)).toHaveText(TABLE_NOTE);
  await expect(editor).toHaveAccessibleDescription(TABLE_NOTE);
  await expect(scope.locator(".ui-live-status").filter({ hasText: /\S/ })).toHaveText(`Erster Text: ${TABLE_NOTE}`);

  await page.keyboard.press("Control+z");
  await expect(editor).not.toContainText("Halle");
  await expect(editor.locator("p")).toHaveText(["Öffnungszeiten ab Mai", ""]);
  await expect(noteIn(scope)).toHaveCount(0);

  await paste(page, { html: HOURS });
  await expect(noteIn(scope)).toHaveCount(1);
  await save(page);
  await expect(noteIn(scope)).toHaveCount(1);
  expect((await storedProps(adminApi, id)).first).toBe(`<p>Öffnungszeiten ab Mai</p>${HOURS_AS_TEXT}`);
  await editor.click();
  await expect(noteIn(scope)).toHaveCount(1);
  await page.keyboard.type("!");
  await expect(noteIn(scope)).toHaveCount(0);
});

test("cells copied in a spreadsheet keep their look, and shortcuts for typing stay text", async ({ page, adminApi }) => {
  const id = await openTexts(page, adminApi, "einfuegen-kalkulation");
  const [excel, sheets] = [editorIn(field(page, "first")), editorIn(field(page, "second"))];
  for (const [editor, html] of [[excel, EXCEL], [sheets, GOOGLE_SHEETS]] as const) {
    await editor.click();
    await paste(page, { html, text: "Tag\tZeiten" });
  }
  const row = editorIn(page.locator(".ui-repeater__row").first());
  await page.getByRole("button", { name: "Zeile hinzufügen" }).click();
  await row.click();
  await paste(page, { text: "# Tor **3**" });
  await save(page);
  const stored = await storedProps(adminApi, id);
  expect(stored.first).toBe(SHEET_AS_TEXT);
  expect(stored.second).toBe(SHEET_AS_TEXT);
  expect(stored.rows).toEqual([expect.objectContaining({ text: "<p># Tor **3**</p>" })]);
});

test("the note names what a paste dropped and stays away when only styling is gone", async ({ page, adminApi, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openTexts(page, adminApi, "einfuegen-hinweis", { first: "<p>Hafen</p>" });
  const scope = field(page, "first");
  const editor = editorIn(scope);
  const note = noteIn(scope);
  await empty(page, editor);
  const rules = "<style>@namespace o \"urn:schemas-microsoft-com:office:office\"; o|p { font-weight: 700 }</style>";
  await paste(page, { html: `${rules}<h1>Hafen</h1><p>Vor ${PICTURE}</p><p>${PICTURE}</p><iframe src="https://example.test/karte" width="400" height="300">Karte</iframe>${HOURS}` });
  await expect(editor.locator("h1")).toHaveText("Hafen");
  await expect(note).toContainText("Nicht übernommen: 2 Bilder, 1 eingebetteter Inhalt. Nur Text möglich.");
  await expect(note).toContainText(TABLE_NOTE);
  await expect(note).toContainText("Lösung:");
  await expect(editor).not.toContainText("Karte");

  await paste(page, { html: "<!-- x --><p id=\"a\" style=\"color:red;font-size:30px\"><span style=\"font-family:serif\">Rot</span></p><script>1</script>" });
  await expect(editor).toContainText("Rot");
  await expect(note).toHaveCount(0);

  await page.keyboard.press("Control+a");
  const before = await editor.innerHTML();
  await paste(page, { html: PICTURE });
  await expect(note).toContainText("Nicht übernommen: 1 Bild.");
  expect(await editor.innerHTML()).toBe(before);

  await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    const blob = await new Promise<Blob | null>((resolve) => { canvas.toBlob(resolve, "image/png"); });
    if (blob) await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
  });
  await editor.press("End");
  await page.keyboard.type("!");
  await expect(note).toHaveCount(0);
  await page.keyboard.press("Control+v");
  await expect(note).toContainText("Nicht übernommen: 1 Bild.");

  const short = field(page, "short");
  await empty(page, editorIn(short));
  await paste(page, { html: "<h1>Groß</h1><h2>Klein</h2><ul><li>Punkt</li></ul><p><b>Fett</b> <i>schräg</i></p>" });
  await expect(editorIn(short)).toHaveText("GroßKleinPunktFett schräg");
  await expect(noteIn(short)).toHaveText("Als einfacher Text eingefügt: Überschrift 1, Aufzählungsliste. Das Feld bietet diese Formate nicht an.");
});

test("full screen, a row and an entry of a collection take a paste the same way", async ({ page, adminApi }) => {
  await openTexts(page, adminApi, "einfuegen-orte", { first: "<p></p>", rows: [{ text: "" }] });
  await field(page, "first").getByRole("button", { name: "Vollbild" }).click();
  const dialog = page.getByRole("dialog");
  await expect(editorIn(dialog)).toBeFocused();
  await paste(page, { html: HOURS });
  await expect(editorIn(dialog)).toContainText("Montag | 9 Uhr 14 Uhr");
  await expect(noteIn(dialog)).toHaveText(TABLE_NOTE);
  await expect(dialog.locator(".ui-live-status").filter({ hasText: TABLE_NOTE })).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(noteIn(field(page, "first"))).toHaveText(TABLE_NOTE);

  const row = page.locator(".ui-repeater__row").first();
  const person = idOf(await adminApi.call("POST", "/team", { locale: "de", name: "Mara Beispiel", status: "draft" }));
  for (const scope of [row, field(page, "bio")]) {
    if (scope !== row) await page.goto(`/admin/team/${person}?locale=de`);
    const editor = editorIn(scope);
    await editor.click();
    await paste(page, { text: "Eins\n\nZwei\n" });
    await expect(editor.locator("p")).toHaveCount(4);
    await expect(noteIn(scope)).toHaveCount(0);
    await paste(page, { html: HOURS });
    await expect(editor).toContainText("Montag | 9 Uhr 14 Uhr");
    await expect(noteIn(scope)).toHaveText(TABLE_NOTE);
  }
});

test("text copied in the editor comes back as it was, formatted and as plain text", async ({ page, adminApi }) => {
  const content = "<h2>Titel</h2><p>  Eins  zwei</p><p></p><p>Drei<br />vier</p><ul><li><p>Punkt</p></li><li><p>Punkt zwei</p></li></ul>";
  const id = await openTexts(page, adminApi, "einfuegen-selbst", { first: content });
  const second = editorIn(field(page, "second"));
  await editorIn(field(page, "first")).click();
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+c");
  await second.click();
  await page.keyboard.press("Control+v");
  await expect(second.locator("li")).toHaveCount(2);
  await save(page);
  expect((await storedProps(adminApi, id)).second).toBe(content);
  await empty(page, second);
  await page.keyboard.press("Control+Shift+v");
  await expect(second.locator("p")).toHaveText(["Titel", "  Eins  zwei", "", "Drei", "vier", "Punkt", "Punkt zwei"], { useInnerText: false });
  await expect(noteIn(field(page, "second"))).toHaveCount(0);
});
