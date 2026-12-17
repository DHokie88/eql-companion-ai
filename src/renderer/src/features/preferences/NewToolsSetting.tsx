import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome'
import WorthView from '../worth/WorthView'
import type { PrefSection } from './PreferencesView'

/** The existing New tools surface, available from the Preferences rail. */
export function newToolsSection(): PrefSection {
  return {
    id: 'new-tools', label: 'New tools', icon: <AutoAwesomeIcon fontSize="small" />,
    items: [{ id: 'new-tools', label: 'New tools', keywords: 'tools planning', content: <WorthView /> }]
  }
}
