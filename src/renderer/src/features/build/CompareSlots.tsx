import { useState, type JSX } from 'react'
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Link, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import type { GearPick } from '@shared/worth'
import type { SlotLeaders } from './slotPicks'

export function CompareSlots({ leaders, onOpenLoot }: {
  leaders: SlotLeaders
  onOpenLoot: (item?: string) => void
}): JSX.Element {
  const [open, setOpen] = useState(false)
  const close = (): void => setOpen(false)
  const item = (pick: GearPick | undefined): JSX.Element | string => pick ? (
    <Link component="button" type="button" textAlign="left" onClick={() => { close(); onOpenLoot(pick.name) }}>
      {pick.name} · {Number(pick.score.toFixed(2))}
    </Link>
  ) : 'None found'
  return (
    <>
      <Button onClick={() => setOpen(true)} data-testid="build-compare-slots">Compare slots</Button>
      <Dialog open={open} onClose={close} maxWidth="md" fullWidth aria-labelledby="slot-title">
        <DialogTitle id="slot-title">Top items by slot</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            Each slot uses your filters, classes and strategy independently. An item can lead in multiple slots.
            Owned items come from the current inventory export. A past loot entry alone does not count.
          </Typography>
          <Table size="small" data-testid="slot-comparison">
            <TableHead><TableRow>
              <TableCell>Slot</TableCell><TableCell>Highest score</TableCell><TableCell>Highest owned</TableCell>
            </TableRow></TableHead>
            <TableBody>
              {leaders.comparison.map(({ slot, leader, owned }) => (
                <TableRow key={slot}>
                  <TableCell component="th" scope="row">{slot}</TableCell>
                  <TableCell>{item(leader)}</TableCell>
                  <TableCell>{item(owned)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {!leaders.comparison.length && <Typography sx={{ mt: 2 }}>No eligible items match your filters.</Typography>}
        </DialogContent>
        <DialogActions><Button onClick={close}>Close</Button></DialogActions>
      </Dialog>
    </>
  )
}
