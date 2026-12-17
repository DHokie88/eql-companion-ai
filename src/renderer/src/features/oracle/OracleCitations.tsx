import type { JSX } from 'react'
import { Accordion, AccordionDetails, AccordionSummary, Button, Stack, Typography } from '@mui/material'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import type { OracleCitation } from '@shared/oracle'
import { scopeLabels, sourceDate } from './oracleUi'

/**
 * The citation list under an answer: one accordion per source, opened in the system browser. Shared
 * by the question box and the chat so a citation looks and opens the same everywhere. `onOpenError`
 * reports a failed link open to the caller's error surface rather than swallowing it.
 */
export function OracleCitations({ citations, onOpenError }: { citations: OracleCitation[]; onOpenError: (message: string) => void }): JSX.Element {
  return <>
    {citations.map(c => <Accordion key={c.number} disableGutters elevation={0} data-testid="oracle-citation" sx={{ borderTop: 1, borderColor: 'divider' }}>
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Stack>
          <Typography variant="subtitle2">[{c.number}] {c.title}</Typography>
          <Typography variant="caption" color="text.secondary">{scopeLabels[c.kind]} · {sourceDate(c.date)}</Typography>
        </Stack>
      </AccordionSummary>
      <AccordionDetails>
        <Typography variant="caption" color="text.secondary">{c.attribution}</Typography>
        <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', my: 1 }}>{c.text}</Typography>
        {c.url
          ? <Button size="small" onClick={() => void window.eq.openOracleSource(c.url ?? '').catch(() => onOpenError('The source link could not be opened.'))}>Open source</Button>
          : <Typography variant="caption">Source link unavailable</Typography>}
      </AccordionDetails>
    </Accordion>)}
  </>
}
