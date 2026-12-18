# Admin tokens

The admin draws everything from one set of CSS custom properties, all named `--k-*`. They live in
`layers/admin/app/assets/scss/_tokens.scss`, the only file in `layers/admin` that may spell a colour as a hex
value. `no-hex-colours.test.ts` fails on a hex colour anywhere else in the admin's stylesheets and in a colour
attribute of a template (`fill`, `stroke`, `style`, …).

## Where the tokens apply

The tokens are declared on the admin roots, `:is(.admin, .admin-portal)`, never on `:root`. The public site
never sees them, and a project's own `--k-*` or `--color-*` properties on `:root` do not reach the admin.

| Mode | Selector |
|---|---|
| Light | the admin root |
| Dark | `data-theme="dark"` on the admin root or on `<html>`; the admin's theme switch (`useTheme`, cookie `kestrel-admin-theme`) sets both |
| Dark, no attribute | `prefers-color-scheme: dark` on an admin root without `data-theme` |
| More contrast | `prefers-contrast: more`, or `data-contrast="more"` on the admin root (Storybook's contrast toolbar sets it) |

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
- Type: `--k-font`, sizes `--k-text-sm|md|lg|xl` with the matching `--k-leading-*`, weights
  `--k-weight-regular|medium|semibold|bold`. The admin root sets `text-md` on `leading-md` in regular weight.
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
- A selected item shows more than a tint: a mark in `accent` (bar, check or border) and text in semibold.
- A status, error or warning carries a word or an icon, never colour alone.

## Tokens for admin-only surfaces

A few tokens serve admin surfaces the shared palette does not cover:

| Token | Use |
|---|---|
| `--k-media-scrim`, `--k-on-media`, `--k-media-edge`, `--k-media-edge-strong` | buttons and frames laid over an image; the same in both themes, because the image decides the background |
| `--k-preview-bg`, `--k-preview-text` | the block preview, which shows the public site and so stays light in both themes |
| `--k-lane-1` … `--k-lane-6` | the branch lanes of the page history graph |
| `--k-font-mono` | code and identifiers |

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

## Review in Storybook

`pnpm storybook` shows every kit component and **Admin/Foundations** (colours, type, spacing, icons, mark). The
toolbar switches theme, contrast and language. `pnpm build-storybook && pnpm storybook:axe` checks every story in
light, dark and both more-contrast modes; `STORYBOOK_AXE_THEMES=light,dark` limits the run.
`scripts/token-contrast.ts` measures the token pairs in all four modes, and `scripts/token-contrast.test.ts`
keeps them at their WCAG threshold.
