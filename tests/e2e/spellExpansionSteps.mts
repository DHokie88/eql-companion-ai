import type { Page } from 'playwright-core'
import type { SpellExpansionFilter } from '../../src/shared/spellExpansion'

export async function chooseSpellExpansion(page: Page, expansion: SpellExpansionFilter): Promise<void> {
  await page.getByTestId('spell-expansion').getByRole('combobox').click()
  await page.getByTestId(`spell-expansion-${expansion}`).click()
}
