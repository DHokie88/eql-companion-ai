import type { QuestPin, QuestPins } from './questPins'

/** Preserve the pre-reconciliation pins if any hand tick would be removed. Never replace a backup. */
export function questPinsBackupIfNeeded(
  existing: Record<string, QuestPin[]> | undefined,
  build: string,
  before: QuestPins,
  after: QuestPins
): Record<string, QuestPin[]> | undefined {
  const lost = before.some((pin, i) => pin.ticks.some((tick) => !after[i]?.ticks.includes(tick)))
  if (!lost) return undefined
  const backups = existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {}
  if (Object.prototype.hasOwnProperty.call(backups, build)) return backups
  return { ...backups, [build]: before }
}
