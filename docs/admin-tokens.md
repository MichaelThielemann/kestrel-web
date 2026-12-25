# Admin tokens

The admin draws everything from one set of CSS custom properties, all named `--k-*`. Their values live in
`layers/admin/app/assets/scss/_tokens.scss`, and `_theme.scss` emits them. `_tokens.scss` is the only file in
`layers/admin` that may spell a colour as a hex value, a colour name or a colour function such as `rgb()`.
`no-hex-colours.test.ts` fails on any of these elsewhere in the admin's stylesheets and in a colour attribute of a
template (`fill`, `stroke`, `style`, …).

## Where the tokens apply

The tokens are declared on the admin roots, `:is(.admin, .admin-portal)`, never on `:root`, so the public site
never sees them. A project's custom properties on `:root` still inherit into the admin: a `--k-*` name there is
shadowed by the admin's own declaration, and any other name, such as the public stylesheet's `--color-*`, is
simply never read by the admin. A component under the admin roots must therefore read `--k-*` names only.

From 4.0 the `--k-*` token names are public for project components rendered under the admin roots, such as a field
component (`docs/field-types.md`): renaming or removing one is a breaking change and comes with a major version.
Their values are not part of that promise and change with the look of the admin. The tokens marked admin-internal
below are not for project components. `public-tokens.test.ts` lists the public names and fails when one disappears,
and when a new token is neither listed nor admin-internal.

| Mode | Selector |
|---|---|
| Light | the admin root |
| Dark | `data-theme="dark"` on the admin root or on `<html>`; the admin's theme switch (`useTheme`, cookie `kestrel-admin-theme`) sets both |
| Dark, no attribute | `prefers-color-scheme: dark` on an admin root without `data-theme` |
| More contrast | `prefers-contrast: more` |

More contrast changes six tokens only (`text-secondary`, `text-muted`, `accent`, `accent-hover`, `accent-active`,
`danger-text`); `text-muted` then equals `text-secondary`. A component needs no code of its own for it.

## Using tokens in a component

- Colours: only `var(--k-…)`. Text on a fill takes the matching `on-*` token (`on-accent`, `on-danger`,
  `on-success`, `on-warning`, `on-inverse`). Status text takes the `*-text` token (`danger-text`, `success-text`,
  `warning-text`, `info-text`); the plain `danger`, `success` and `warning-icon` are for fills, borders and icons.
  In the light theme `warning` is a fill only, never text or a line.
- `border` is decorative. A control's outline is `border-strong`; on `bg-active` use `text-muted` instead.
- `text-muted` is for placeholders and metadata on `bg-canvas`, `bg-surface`, `bg-subtle` and `accent-tint`. On
  any other tint use `text-secondary`.
- Sizes come from the scale: `--k-space-2` … `--k-space-24`, `--k-radius-sm|md|lg|full`, `--k-h-control` (30),
  `--k-h-control-sm` (26), `--k-h-target-min` (24, the smallest click target), `--k-h-row`, `--k-h-row-lg`,
  `--k-h-nav`, `--k-h-bar`, `--k-h-panel-head`, `--k-h-status`, icon sizes `--k-icon-xs|sm|md|lg`. Every value is
  an even pixel count, except the 1 px `--k-line`.
- Controls in one row have the same top and bottom edge. `KestrelUiControlRow`, or `@include mixins.control-line` on a
  row of your own, sets `--ui-control-h` to `--k-h-control`; small buttons with text and slim fields in it follow. No
  margin makes up for a height: `line-margins.test.ts` refuses a vertical margin calculated from one.
- Type: `--k-font`, sizes `--k-text-sm|md|lg|xl` with the matching `--k-leading-*`, weights
  `--k-weight-regular|medium|semibold|bold`. The admin root sets `text-md` on `leading-md` in regular weight.
  A rule that sets `font-size: var(--k-text-lg)` sets `line-height: var(--k-leading-lg)` in the same rule (or `1`
  for a single-line control), since an inherited leading clips a larger size; `type-pairs.test.ts` checks every rule.
- Motion: transitions take `--k-duration` (120 ms) and `--k-ease`. `_reset.scss` stops animations and
  transitions under `prefers-reduced-motion: reduce`.
- Layering: `--k-z-dropdown`, `--k-z-overlay`, `--k-z-dialog`, `--k-z-popover`, `--k-z-toast`.
- Layout: `--k-w-rail`, `--k-w-rail-collapsed`, `--k-w-rail-min`, `--k-w-rail-max`, `--k-w-structure`,
  `--k-w-inspector`, `--k-w-folders`, `--k-w-content`.

## States

- Write states with native pseudo-classes and ARIA attributes (`:disabled`, `[aria-selected="true"]`,
  `[aria-pressed="true"]`, `[aria-invalid="true"]`, `[aria-current]`). Own state classes are limited to
  `.is-dragging`, `.is-drop-target` and `.is-warning`.
- Put hover inside `@media (hover: hover)`: `@include mixins.hover { … }` from `_mixins.scss` does that.
- The focus ring is `--k-focus-width` in `--k-focus-ring`, `--k-focus-offset` away. `_base.scss` gives it to
  every link, button, field, summary and element with a `tabindex`; a component may move it, never remove it.
  Inside a container that clips its children (`overflow` other than `visible`), the ring is drawn inwards,
  `calc(-1 * var(--k-focus-width))`, so the clip cannot cut it off. The `focus-ring` mixin in `_mixins.scss` draws
  it inwards today, and so do the rows and items of scrolled lists: the block tree and its rows, the collection
  tree, the table rows and their sort buttons, the media table, the controls of a sortable list row, the reference
  chips, the menus and the account menu, the combobox options, the repeater rows, the insights graph and
  configuration table, the media viewer, the section labels, the slug input, the chip buttons of the combobox, the
  rail's brand link, which runs edge to edge, the bare button, the icon button inside a table cell or row, and the
  tiles of a tile tab list (drawn three ring widths in, so it stays apart from the selected border). Everything else
  takes the ring outside, the media grid's tiles and the rich text editor among them, and so do the text fields,
  selects, number input, date fields, checkboxes, switches, button groups and sliders. The scroll region of a wide
  table (`TableScroll.vue`) draws its ring inwards. A page container that clips its content (the record editor, the
  singleton editor, media, and the tab panels of system and insights) and the dialog body include the `focus-room`
  mixin, which pads it by the ring's reach and pulls it back by the same amount, so a ring at its edge stays whole.
  A page with the admin bar (the dashboard, the collection list, system and both insights pages) uses the
  `page-frame` mixin, which takes the page to the edges of the main region, and `page-body` for the part below the
  bar, whose 12 px padding holds the ring. A media grid tile draws its ring `--k-space-4` away, so
  the ring keeps room from the tile's name; the media library's item area, which scrolls inside the media page, is
  padded by that reach plus the selected tile's double border, without pulling back, so the ring of a tile at its edge
  stays whole. A focused media table row draws its ring with inset shadows on its cells, so the sticky checkbox cell
  is inside the ring.
- A selected item shows more than a tint: a mark in `accent` (bar, check or border) and text in semibold. The rail's
  current item draws a 4 × 24 px bar in `accent` at the rail's leading edge.
- A status, error or warning carries a word or an icon, never colour alone. The alert and the toast share one
  look for their four tones (`info`, `success`, `warning`, `error`): the tone's icon from `utils/notice-icon.ts`
  in the tone's colour, a `line-strong` bar on the leading edge, and, on the alert, the tone's tint as its ground.

## Tokens the shared palette lacks

`_tokens.scss` keeps these in their own maps, `$admin-light` and `$admin-dark`, apart from the palette and the
scale. A sync of the palette replaces `$light`, `$dark`, `$contrast-*` and `$scale` and leaves these two maps alone.

| Token | Use | For project components |
|---|---|---|
| `--k-font-mono` | code and identifiers | yes |
| `--k-duration`, `--k-ease` | transitions | yes |
| `--k-z-dropdown`, `--k-z-overlay`, `--k-z-dialog`, `--k-z-popover`, `--k-z-toast` | stacking | yes |
| `--k-w-content` | the widest a reading column grows | yes |
| `--k-media-scrim`, `--k-on-media`, `--k-media-edge`, `--k-media-edge-strong` | buttons and frames laid over an image; the same in both themes, because the image decides the background | admin-internal |
| `--k-preview-bg`, `--k-preview-text` | the block preview, which shows the public site and so stays light in both themes | admin-internal |
| `--k-qr-bg`, `--k-qr-fg` | the QR code of the second-factor setup; white and black in both themes, because authenticator apps read dark modules on a light ground | admin-internal |
| `--k-lane-1` … `--k-lane-6` | the branch lanes of the page history graph | admin-internal |

## Icons and the mark

`KestrelUiIcon` draws the Kestrel icon set (`utils/kestrel-icons.ts`: 24 px grid, `--k-icon-stroke`,
`currentColor`) and falls back to Lucide drawings for names the set does not cover, such as the rich-text
toolbar's. Names in the set: `panel`, `home`, `blocks`, `image`, `chart`, `settings`, `search`, `bell`, `plus`,
`chevron-right`, `chevron-down`, `grip`, `eye`, `eye-off`, `undo`, `redo`, `monitor`, `tablet`, `smartphone`,
`custom`, `copy`, `trash`, `upload`, `download`, `folder`, `file` (also `file-text`), `play`, `check`,
`external-link`, `refresh`, `list`, `type`, `cta`, `carousel`, `nav`, `footer`, `zap`, `more-horizontal`,
`ellipsis`, `help`, `info`, `triangle-alert`, `clock`, `history`, `calendar`, `arrow-up`, `arrow-down`,
`chevrons-left`, `chevrons-right`, `chevrons-up-down`, `minus`, `graph`, `x`, `filter`, `spin`, `save`.
A decorative icon stays `aria-hidden`; give it a `label` when it is the only content of a control.

`KestrelUiMark` draws the bird mark in `currentColor` and picks the cut for its `size`: 16 px, 24 px, or the
standard cut from 32 px up. `KestrelUiBrand` is the rail tile: the 24 px mark in `on-accent` on a 32 px `accent`
tile.

## Font

Schibsted Grotesk ships with the layer as variable WOFF2 files (Latin and Latin Extended, upright and italic) in
`layers/admin/app/assets/fonts/`, under the SIL Open Font License 1.1 (`OFL.txt` next to them). The admin loads
nothing from a font service.

Tabular figures (`font-variant-numeric: tabular-nums`) make the digits, `#` and `%` equally wide; comma, point, colon
and semicolon keep their own width. The upstream files widen these four too, so run
`uv run scripts/untabulate-punctuation.py layers/admin/app/assets/fonts/*.woff2` after replacing them.

## Review in Storybook

`pnpm storybook` shows every kit component and **Admin/Foundations** (colours, type, spacing, icons, mark). The
toolbar switches theme, contrast and language. The contrast switch sets a `data-contrast` attribute that only the
Storybook stylesheet answers; it is not part of the layer. `pnpm build-storybook && pnpm storybook:axe` checks every story in
light, dark and both more-contrast modes, emulating `prefers-contrast: more` the way the browser reports it; `STORYBOOK_AXE_THEMES=light,dark` limits the run.
`scripts/token-contrast.ts` measures the token pairs in all four modes, and `scripts/token-contrast.test.ts`
keeps them at their WCAG threshold.
