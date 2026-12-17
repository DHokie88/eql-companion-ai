import { useState, type JSX } from 'react'
import {
  Box,
  Chip,
  Divider,
  Drawer,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  IconButton,
  Button,
  Typography,
} from '@mui/material'
import StarIcon from '@mui/icons-material/Star'
import StarBorderIcon from '@mui/icons-material/StarBorder'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { RacesMark } from './railIcons'
import TokenIcon from '@mui/icons-material/Token'
import SettingsIcon from '@mui/icons-material/Settings'
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome'
import ShieldMoonIcon from '@mui/icons-material/ShieldMoon'
import BarChartIcon from '@mui/icons-material/BarChart'
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong'
import TrendingUpIcon from '@mui/icons-material/TrendingUp'
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents'
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive'
import TimerIcon from '@mui/icons-material/Timer'
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh'
import MenuBookIcon from '@mui/icons-material/MenuBook'
import PetsIcon from '@mui/icons-material/Pets'
import MapIcon from '@mui/icons-material/Map'
import SpaceDashboardIcon from '@mui/icons-material/SpaceDashboard'
import CheckroomIcon from '@mui/icons-material/Checkroom'
import FeedbackIcon from '@mui/icons-material/Feedback'
import AssignmentIcon from '@mui/icons-material/Assignment'
import TravelExploreIcon from '@mui/icons-material/TravelExplore'
import ArticleIcon from '@mui/icons-material/Article'
// Dev-only, and its import goes with it: MUI's icon packages declare `sideEffects: false`, so
// an icon whose only use sits inside a `false &&` branch is tree-shaken out with the branch.
import RuleFolderIcon from '@mui/icons-material/RuleFolder'
import UpdateChip from './UpdateChip'
// The Patch Notes row's unread count: a component of its own, so a push re-renders the badge and
// not the drawer.
import { PatchNotesBadge } from '../features/patchnotes/PatchNotesNotice'
import { OWNER_TOOLS } from '../devFlags'
import type { PrefsRouting } from '../appRouting'
import { SECTIONS, loadSidebar, saveSidebar, toggleFavorite, toggleSection } from '../sidebarState'
import { GEAR_AREA_VIEWS, VIEW_LABELS, loadGearTab, type View } from '../appViews'

export const DRAWER_WIDTH = 220

/** A row is a view + an icon. The LABEL is not a field: it comes from `VIEW_LABELS`, the one
 *  place a tab is named, because a drill's Back button now says those names too (navOrigin.ts). */
interface NavRow {
  view: View
  icon: JSX.Element
  /** trailing state chip, when a row has one to state */
  badge?: JSX.Element
  /**
   * ONE ROW, SEVERAL VIEWS (JOS-324). A row whose destination is an AREA rather than a single
   * view lists every view drawn inside it here, and reads `selected` while ANY of them is up —
   * so the drawer keeps agreeing with the screen when the in-area tab bar moves you sideways.
   * Absent ⇒ the ordinary rule, and the ordinary rule is still the one nearly every row follows.
   */
  area?: readonly View[]
  /**
   * Which view the row OPENS, when that is not simply `view`. The gear row opens the area at the
   * tab you last stood on (appViews.ts `loadGearTab`) — a function rather than a value because
   * that answer is read from localStorage at CLICK time, not at module load.
   */
  opens?: () => View
}

// Stable view IDs are shared by navigation, persistence and deep links.
const ROWS: NavRow[] = [
  { view: 'overview', icon: <SpaceDashboardIcon /> },
  { view: 'patchnotes', icon: <ArticleIcon />, badge: <PatchNotesBadge /> },
  { view: 'oracle', icon: <AutoAwesomeIcon /> },
  { view: 'alerts', icon: <NotificationsActiveIcon /> },
  { view: 'buffs', icon: <AutoFixHighIcon /> },
  { view: 'combat', icon: <BarChartIcon /> },
  { view: 'timers', icon: <TimerIcon /> },
  { view: 'aa', icon: <AutoAwesomeIcon /> },
  { view: 'levelguide', icon: <TravelExploreIcon /> },
  { view: 'leveling', icon: <TrendingUpIcon /> },
  { view: 'races', icon: <RacesMark /> },
  { view: 'spells', icon: <MenuBookIcon /> },
  { view: 'bazaar', icon: <TrendingUpIcon /> },
  { view: 'gear', icon: <CheckroomIcon />, area: GEAR_AREA_VIEWS, opens: loadGearTab },
  { view: 'items', icon: <ReceiptLongIcon /> },
  { view: 'loot', icon: <ReceiptLongIcon /> },
  { view: 'motes', icon: <TokenIcon /> },
  { view: 'zoneloot', icon: <TravelExploreIcon /> },
  { view: 'quests', icon: <AssignmentIcon /> },
  { view: 'epics', icon: <EmojiEventsIcon /> },
  { view: 'posky', icon: <ShieldMoonIcon /> },
  { view: 'maps', icon: <MapIcon /> },
  { view: 'mobs', icon: <PetsIcon /> },
  { view: 'bosses', icon: <EmojiEventsIcon /> },
  { view: 'travel', icon: <TravelExploreIcon /> },
]
const rowFor = (id: View): NavRow => {
  const row = ROWS.find((entry) => entry.view === id)
  if (!row) throw new Error(`Missing sidebar row: ${id}`)
  return row
}
const selected = (row: NavRow, view: View): boolean => row.area ? row.area.includes(view) : view === row.view || (view === 'spell' && row.view === 'spells')

/** Bottom-aligned, outside ROWS — it is not a feature view and never moves. */
const PREFERENCES: NavRow = { view: 'preferences', icon: <SettingsIcon /> }

/** One nav row. `data-testid="nav-<view>"` is the stable handle the e2e clicks. */
function NavRowButton({
  row,
  view,
  onSelect,
  favorite = false,
}: {
  row: NavRow
  view: View
  onSelect: (v: View) => void
  favorite?: boolean
}): JSX.Element {
  return (
    <ListItemButton
      data-testid={`${favorite ? 'favorite' : 'nav'}-${row.view}`}
      component="button"
      type="button"
      sx={{ width: '100%', textAlign: 'left' }}
      selected={selected(row, view)}
      onClick={() => onSelect(row.opens ? row.opens() : row.view)}
    >
      <ListItemIcon>{row.icon}</ListItemIcon>
      <ListItemText primary={VIEW_LABELS[row.view]} />
      {row.badge}
    </ListItemButton>
  )
}

function RootRows({ view, onSelect }: { view: View; onSelect: (v: View) => void }): JSX.Element {
  return <List dense disablePadding sx={{ flexShrink: 0 }}>
    {(['overview', 'patchnotes', 'oracle'] as const).map((id) =>
      <NavRowButton key={id} row={rowFor(id)} view={view} onSelect={onSelect} />)}
  </List>
}

function FeatureRow({ id, favorite = false, favorites, view, onSelect, pin }: {
  id: View; favorite?: boolean; favorites: View[]; view: View; onSelect: (v: View) => void; pin: (v: View) => void
}): JSX.Element {
  const row = rowFor(id)
  const pinned = favorites.includes(id)
  return <Box sx={{ display: 'flex', alignItems: 'center' }}>
    <Box sx={{ flex: '1 1 auto', minWidth: 0, '& .MuiListItemButton-root': { width: '100%', textAlign: 'left' } }}>
      <NavRowButton row={row} view={view} onSelect={onSelect} favorite={favorite} />
    </Box>
    <IconButton size="small" aria-label={`${pinned ? 'Unpin' : 'Pin'} ${VIEW_LABELS[id]} ${pinned ? 'from' : 'to'} favorites`} onClick={() => pin(id)} sx={{ mr: 0.5 }}>
      {pinned ? <StarIcon fontSize="small" /> : <StarBorderIcon fontSize="small" />}
    </IconButton>
  </Box>
}

/**
 * The permanent left nav: one row per destination — usually a view, and since JOS-324 once an
 * AREA of four (see `ROWS`) — with Preferences bottom-aligned and the ambient update chip beneath
 * it.
 *
 * Frameless: the drawer is a normal in-flow child (no fixed OS bar above it), so it fills
 * the space under the title bar — `position: relative` + `height: 100%` keeps it inside
 * the flex row.
 *
 * Fill-and-scroll (owner ruling, 2026-12-17 - "use the window space and only scroll if you need
 * it for a smaller window"): the paper is an EXPLICIT flex column, the row list fills the window
 * between the title bar and the pinned footer, and the rows are dense - so the nav uses the
 * window's height and a scrollbar appears only when destinations genuinely overflow it.
 */
export default function NavDrawer({
  view,
  onSelect,
  onSendFeedback,
  prefs,
}: {
  view: View
  onSelect: (v: View) => void
  /** Opens the feedback DIALOG (Task #65). Feedback is not a view — appViews.ts is untouched —
   *  so this row carries a callback instead of a `View`, and never shows a selected state. */
  onSendFeedback: () => void
  /** The Preferences SECTION router (JOS-254), for the patch-notes icon beside the version
   *  number in the chip below. A section is not a view, so it cannot travel through `onSelect`
   *  — and the drawer names its own destination the way `BottomStrips` does in App.tsx rather
   *  than taking one opaque callback per section a future row might want. */
  prefs: PrefsRouting
}): JSX.Element {
  const [sidebar, setSidebar] = useState(loadSidebar); const [message, setMessage] = useState('')
  const update = (next: typeof sidebar): void => { setSidebar(next); saveSidebar(next) }
  const pin = (id: View): void => {
    const next = toggleFavorite(sidebar, id)
    if (next === sidebar) { setMessage('You can pin up to three favorites. Unpin one first.'); return }
    setMessage('')
    update(next)
  }
  return (
    <Drawer
      variant="permanent"
      sx={{
        width: DRAWER_WIDTH,
        flexShrink: 0,
        '& .MuiDrawer-paper': {
          width: DRAWER_WIDTH,
          boxSizing: 'border-box',
          position: 'relative',
          height: '100%',
          borderTop: 'none',
          overflow: 'hidden',
          // Explicit, not leaned-on from MUI's paper defaults (owner, 2026-12-17 - "use the window
          // space and only scroll if you need it for a smaller window"): the column layout is what
          // lets the row list fill the window between the title bar and the pinned footer, so the
          // list scrolls ONLY when the destinations genuinely do not fit.
          display: 'flex',
          flexDirection: 'column',
        },
        // Denser rows (owner, same review): the shorter minimum buys ~20% more destinations per
        // screen, so a maximized window shows every row without scrolling and a small one scrolls
        // less. The list still fills the full height - density, not dead space, is the fix.
        '& .MuiListItemButton-root': { minHeight: 40 },
        '& .Mui-focusVisible': { outline: '2px solid', outlineColor: 'warning.main', outlineOffset: '-2px' },
      }}
    >
      <RootRows view={view} onSelect={onSelect} />
        {message && <Typography role="status" variant="caption" sx={{ display: 'block', px: 2, color: 'warning.main' }}>{message}</Typography>}
      <List dense sx={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto' }}>
        {sidebar.favorites.map((id) => <FeatureRow key={id} id={id} favorite favorites={sidebar.favorites} view={view} onSelect={onSelect} pin={pin} />)}
        {SECTIONS.map((section) => {
          const active = section.views.map(rowFor).find((row) => selected(row, view))
          const expanded = sidebar.expanded[section.id]
          return <Box key={section.id}>
            <Button fullWidth aria-expanded={expanded} aria-controls={`sidebar-${section.id}`} onClick={() => update(toggleSection(sidebar, section.id))}
              sx={{ justifyContent: 'space-between', color: 'warning.main', px: 2, fontSize: 11, fontWeight: 700 }}>
              <span>{section.label}{!expanded && active ? ` · ${VIEW_LABELS[active.view]}` : ''}</span>
              {expanded ? <ExpandMoreIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
            </Button>
            <Box id={`sidebar-${section.id}`} hidden={!expanded}>
              {section.views.map((id) => <FeatureRow key={id} id={id} favorites={sidebar.favorites} view={view} onSelect={onSelect} pin={pin} />)}
            </Box>
          </Box>
        })}
        {/* OWNER-ONLY: the feedback-triage tab. `OWNER_TOOLS` (JOS-72) is `DEV_TOOLS` AND the
            `EQ_OWNER_TOOLS=1` opt-in, so this row is absent from a fresh checkout's `npm run
            dev` as well as from every build — the tab reads the owner's AWS backlog, and a
            self-compiled copy of this public repo used to show it. `DEV_TOOLS` is still the
            left-hand term, so in `electron-vite build` this reads `false && …` and rollup
            deletes the branch: the row, its label, its chip and its icon are not in the shipped
            bundle at all. Built INSIDE the branch rather than hoisted to a module const on
            purpose: a top-level `jsx()` call is not something rollup can prove is side-effect
            free, and it would keep the strings alive. The e2e suite asserts `nav-triage` is
            ABSENT in a production-shaped build. */}
        {OWNER_TOOLS && (
          <NavRowButton
            row={{
              view: 'triage',
              icon: <RuleFolderIcon />,
              badge: (
                <Chip
                  size="small"
                  label="owner only"
                  variant="outlined"
                  color="warning"
                  sx={{ height: 18, fontSize: 10, '& .MuiChip-label': { px: 0.75 } }}
                />
              ),
            }}
            view={view}
            onSelect={onSelect}
          />
        )}
      </List>

      {/* Bottom-aligned Preferences (Task #55) — replaces the old update-channel block. */}
      <Box sx={{ mt: 'auto', flexShrink: 0 }}>
        <Divider />
        <List dense disablePadding>
          {/* Send feedback (Task #65): a dialog, so it is a plain action row — no `selected`
              state to own, because nothing in the nav stays "on" while it is open. */}
          <ListItemButton component="button" type="button" sx={{ width: '100%', textAlign: 'left' }} data-testid="nav-feedback" onClick={onSendFeedback}>
            <ListItemIcon>
              <FeedbackIcon />
            </ListItemIcon>
            <ListItemText primary="Send feedback" />
          </ListItemButton>
          <NavRowButton row={PREFERENCES} view={view} onSelect={onSelect} />
        </List>
        {/* …and directly beneath it, the AMBIENT update affordance (Task #60):
            a gold "Restart to update" chip when a build is downloaded and
            staged, otherwise a muted "checked 2h ago" line. Never a nag —
            ignoring it just means apply-on-quit does the work silently.
            That muted line is also where the app states the version you are
            running, so it carries the patch-notes icon (JOS-254). */}
        <UpdateChip onWhatsNew={() => prefs.openSection('whatsnew')} />
      </Box>
    </Drawer>
  )
}
