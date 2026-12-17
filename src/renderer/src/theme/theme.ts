import { createTheme, alpha } from '@mui/material/styles'
import { FONTS, PALETTE } from '../../../shared/palette'

// Dark theme with an EQ-ish parchment/gold accent.
//
// Built in TWO steps on purpose: the scrollbar overrides below are expressed in
// PALETTE TOKENS (primary.main, common.white), so the palette has to exist as a
// resolved object before the components block can read it. `base` is that
// palette; `theme` is `base` + component overrides.
const base = createTheme({
  palette: {
    mode: 'dark',
    background: { default: PALETTE.bg, paper: PALETTE.paper },
    primary: { main: PALETTE.accent },
    secondary: { main: PALETTE.cyan },
    success: { main: PALETTE.green },
    warning: { main: PALETTE.amber },
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: FONTS.body,
    h6: { fontWeight: 700 },
  },
})

/**
 * App-wide scrollbars. Applied through CssBaseline (mounted in main.tsx).
 *
 * WHY THIS IS `::-webkit-scrollbar` ONLY, with NO `scrollbar-width` /
 * `scrollbar-color` — this is the whole fix, and it looks like a regression if
 * you don't know the rule:
 *
 *   In Blink, the standard properties and the legacy pseudo-elements are
 *   MUTUALLY EXCLUSIVE. The moment an element carries a non-initial
 *   `scrollbar-width` or `scrollbar-color`, Chromium switches that scroller to
 *   the native (Fluent, on Windows) scrollbar and IGNORES every
 *   `::-webkit-scrollbar-*` rule targeting it.
 *
 * This theme used to set BOTH on `*`, so the entire webkit block below was dead
 * code and every scroller got Chromium's native thin scrollbar instead.
 * MEASURED in Electron 33.4.11 / Chromium 130 (`offsetWidth - clientWidth` on a
 * 200px `overflow:auto` box): both properties set => 11px gutter and a gold
 * thumb (the `scrollbar-color` value); webkit-only => 10px, i.e. exactly the
 * width the rule asks for. Confirmed visually too: the native thin scrollbar
 * paints its thumb edge-to-edge across the gutter, with hover arrow buttons, so
 * a right-aligned value (the Leveling feed's dates) ends up flush against it —
 * the "scrollbar overlaps content" report.
 *
 * A custom webkit scrollbar is CLASSIC: it consumes layout width, so it can
 * never paint over content. The transparent border + `background-clip:
 * content-box` then insets the visible thumb inside that reserved gutter, which
 * is what puts real air between the content edge and the bar.
 *
 * Losing the standard properties costs nothing here: this renderer only ever
 * runs in Electron/Chromium. Do not "restore" them for Firefox parity — doing so
 * silently disables everything below.
 */
const SCROLLBAR_SIZE = 12
const THUMB_INSET = 3 // 12 - 2*3 => a 6px visible thumb, 3px clear on each side

const scrollbars = {
  // Same size on both axes, so the timeline chart's horizontal bar is treated
  // identically to a vertical list scrollbar.
  '*::-webkit-scrollbar': {
    width: SCROLLBAR_SIZE,
    height: SCROLLBAR_SIZE,
  },
  '*::-webkit-scrollbar-track': {
    background: 'transparent',
  },
  '*::-webkit-scrollbar-thumb': {
    backgroundColor: alpha(base.palette.common.white, 0.22),
    borderRadius: SCROLLBAR_SIZE,
    border: `${String(THUMB_INSET)}px solid transparent`,
    backgroundClip: 'content-box',
  },
  '*::-webkit-scrollbar-thumb:hover': {
    backgroundColor: alpha(base.palette.primary.main, 0.55),
  },
  '*::-webkit-scrollbar-corner': {
    background: 'transparent',
  },
  // Styling ::-webkit-scrollbar re-enables the stepper arrows on some builds;
  // this app never wants them (they eat the gutter and look nothing like the rest
  // of the UI).
  '*::-webkit-scrollbar-button': {
    display: 'none',
  },
  // NO document-scroller gutter reservation (2026-12-17, owner: "scroll bar isn't out on window
  // edge like yours"). This file used to pin `html, body { scrollbarGutter: 'stable' }`, reserving
  // the 12px classic-scrollbar gutter on EVERY tab for a document scrollbar that can never appear:
  // the App root is `height: 100vh` with `overflow: hidden`, so the document never overflows, and
  // every MUI popup is fixed-positioned. Measured on the owner's machine (CDP): the stable gutter
  // held the html content box at 1865.6px of a 1878px window, keeping the oracle tab's flush
  // message-list scrollbar 12.4px off the window edge; a live `scrollbarGutter: auto` override put
  // the list's right edge at exactly 1878. Removing the reservation reclaims the strip app-wide.
  // If the document ever did overflow, its scrollbar would appear the ordinary way - there is no
  // layout-shift case here for a stable gutter to protect.
}

/**
 * TOOLTIP ANCHORS (owner rule, 2026-08-04): anything wearing a tooltip shows the HAND.
 *
 * This is the whole app-wide mechanism, and it is three rules rather than ~130 `sx` props
 * because `lib/Tooltip.tsx` clones one class onto every anchor. See that file for why the
 * cursor cannot come from `MuiTooltip.styleOverrides` (those style the popper, which does not
 * exist until after the hover) nor from an attribute selector (`aria-describedby` only appears
 * once the tooltip is already open).
 *
 * The two exceptions are STRUCTURAL, so nobody has to remember them:
 *   - a disabled control keeps `not-allowed`. MUI's disabled buttons set `pointer-events: none`,
 *     which is why they must be wrapped in a `<span>` for a tooltip to fire at all — that span
 *     is the element the cursor is read from, so `:has()` is what makes the rule work at the
 *     level it is actually applied.
 *   - selectable text keeps its I-beam by never getting the class (`cursor="inherit"`).
 */
const tooltipAnchors = {
  '.eq-tip-anchor': { cursor: 'pointer' },
  '.eq-tip-anchor.Mui-disabled, .eq-tip-anchor:has(.Mui-disabled), .eq-tip-anchor:has(:disabled)': {
    cursor: 'not-allowed',
  },
}

export const theme = createTheme(base, {
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        ...scrollbars,
        ...tooltipAnchors,
        body: { fontVariantNumeric: 'tabular-nums' },
        '.eq-display-label': { fontWeight: 600, fontSize: 12 },
        '.eq-card-rule': { borderBottom: '1px solid rgba(255,255,255,0.12)' },
      },
    },
  },
})
