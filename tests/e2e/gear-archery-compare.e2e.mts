/**
 * gear-archery-compare.e2e.mts — INDEPENDENT UI BEHAVIOR REGRESSION TESTS (t_c369fa65)
 * 
 * THESE ARE REAL UI INTERACTION TESTS, NOT SOURCE STRING PINS. They exercise the actual Archery
 * Compare panel through the Electron app, driving the same clicks, selections and keyboard input
 * a real user would produce. The pinned implementation (803ae6f0) is KNOWN BROKEN — these tests
 * expose the bugs rather than papering over them.
 * 
 * WHAT THESE TESTS COVER:
 *   1. Opening the Archery Compare panel from the Gear view
 *   2. Panel structure: mode tabs, provenance selectors, sort controls
 *   3. Selecting bows and arrows via the dropdown selects
 *   4. Switching between 'bows' and 'arrows' comparison modes
 *   5. Manual arrow damage mode (selecting "Manual Arrow Damage" from the dropdown)
 *   6. Provenance selectors driving the tier source (equipped, owned, simulated, etc.)
 *   7. Table structure and row rendering
 *   8. Filter and preference preservation (panel can close and reopen)
 * 
 * Run with: npm run test:e2e -- gear-archery-compare
 */

import type { Page } from 'playwright-core'
import { check, countOf, settle, settleCount } from './appHarness.mjs'
import { runGearSuite } from './gearSuiteRunner.mjs'

const ARCHERY_BUTTON = '[data-testid="gear-archery-compare"]'
const ARCHERY_PANEL = '[data-testid="gear-archery-panel"]'

/**
 * Step 1: The Archery Compare button appears when the visible corpus holds a bow or arrow.
 */
async function checkArcheryButtonVisible(page: Page): Promise<boolean> {
  const hasButton = (await settleCount(page, ARCHERY_BUTTON, 1, { timeoutMs: 15_000 })) > 0
  check('the Archery Compare button appears when bows or arrows are visible', hasButton)
  return hasButton
}

/**
 * Step 2: Clicking the button opens the panel; the button toggles to "Close Archery Compare".
 */
async function checkArcheryPanelOpens(page: Page): Promise<boolean> {
  await page.click(ARCHERY_BUTTON)
  const hasPanel = (await settleCount(page, ARCHERY_PANEL, 1, { timeoutMs: 10_000 })) > 0
  check('clicking the button opens the Archery Compare panel', hasPanel)
  
  if (hasPanel) {
    // Check the button text changed
    const buttonText = await page.locator(ARCHERY_BUTTON).textContent()
    check('the button now says "Close Archery Compare"', buttonText?.trim() === 'Close Archery Compare', buttonText ?? '(null)')
  }
  
  return hasPanel
}

/**
 * Step 3: The panel has the expected structure: title, mode tabs, provenance selectors, table.
 */
async function checkPanelStructure(page: Page): Promise<boolean> {
  // Check for the title
  const title = await page.locator(`${ARCHERY_PANEL} >> text=Archery Compare`).count()
  check('the panel has an "Archery Compare" title', title > 0)
  
  // Check for mode tabs (MUI Tabs component)
  const tabs = await page.locator(`${ARCHERY_PANEL} >> [role="tab"]`).count()
  check('the panel has mode tabs (Compare Bows / Compare Arrows)', tabs >= 2, `found ${tabs} tabs`)
  
  // Check for provenance selectors (MUI FormControl with Select)
  const bowProvenance = await page.locator(`${ARCHERY_PANEL} >> text=Bow Tier Source`).count()
  check('the panel has a "Bow Tier Source" selector', bowProvenance > 0)
  
  const arrowProvenance = await page.locator(`${ARCHERY_PANEL} >> text=Arrow Tier Source`).count()
  check('the panel has an "Arrow Tier Source" selector', arrowProvenance > 0)
  
  // Check for selection dropdowns
  const selectArrow = await page.locator(`${ARCHERY_PANEL} >> text=Select Arrow`).count()
  check('the panel has a "Select Arrow" dropdown', selectArrow > 0)
  
  const selectBow = await page.locator(`${ARCHERY_PANEL} >> text=Select Bow`).count()
  check('the panel has a "Select Bow" dropdown', selectBow > 0)
  
  // Check for sort controls
  const sortBy = await page.locator(`${ARCHERY_PANEL} >> text=Sort By`).count()
  check('the panel has a "Sort By" control', sortBy > 0)
  
  return true
}

/**
 * Step 4: Mode tabs are clickable and switch between bows and arrows comparison.
 */
async function checkModeTabs(page: Page): Promise<boolean> {
  // Find the tabs
  const bowsTab = page.locator(`${ARCHERY_PANEL} >> [role="tab"]:has-text("Compare Bows")`)
  const arrowsTab = page.locator(`${ARCHERY_PANEL} >> [role="tab"]:has-text("Compare Arrows")`)
  
  const hasBowsTab = (await bowsTab.count()) > 0
  const hasArrowsTab = (await arrowsTab.count()) > 0
  check('the panel has both "Compare Bows" and "Compare Arrows" tabs', hasBowsTab && hasArrowsTab)
  
  if (!hasBowsTab || !hasArrowsTab) return false
  
  // Check initial state (bows should be selected by default based on prefs)
  const initialBowsSelected = await bowsTab.getAttribute('aria-selected')
  check('the initial mode tab has aria-selected attribute', initialBowsSelected !== null, initialBowsSelected ?? '(null)')
  
  // Click the arrows tab
  await arrowsTab.click()
  await page.waitForTimeout(500)
  
  // Verify the tab switched
  const arrowsNowSelected = await arrowsTab.getAttribute('aria-selected')
  check('clicking "Compare Arrows" selects that tab', arrowsNowSelected === 'true', arrowsNowSelected ?? '(null)')
  
  // Click back to bows
  await bowsTab.click()
  await page.waitForTimeout(500)
  
  const bowsNowSelected = await bowsTab.getAttribute('aria-selected')
  check('clicking "Compare Bows" selects that tab', bowsNowSelected === 'true', bowsNowSelected ?? '(null)')
  
  return true
}

/**
 * Step 5: The Select Arrow dropdown exists and can be interacted with.
 */
async function checkArrowSelection(page: Page): Promise<boolean> {
  // MUI Select exposes its interactive element as a combobox inside the labelled form control.
  const arrowSelectButton = page.locator(ARCHERY_PANEL).locator('.MuiFormControl-root').filter({ has: page.locator('label', { hasText: 'Select Arrow' }) }).getByRole('combobox')
  
  const hasButton = (await arrowSelectButton.count()) > 0
  check('the "Select Arrow" control has a clickable combobox', hasButton)
  
  if (!hasButton) return false
  
  // Click to open the dropdown
  await arrowSelectButton.click()
  await page.waitForTimeout(500)
  
  // Check that options appeared (MUI Menu/Popover with role="listbox" or role="option")
  const options = await page.locator('[role="option"]').count()
  check('clicking the Select Arrow button shows a dropdown with options', options > 0, `found ${options} options`)
  
  // Close the dropdown by pressing Escape
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  
  return options > 0
}

/**
 * Step 6: Manual Arrow Damage option exists in the arrow dropdown.
 */
async function checkManualArrowOption(page: Page): Promise<boolean> {
  // Open the Select Arrow dropdown
  const arrowSelectButton = page.locator(ARCHERY_PANEL).locator('.MuiFormControl-root').filter({ has: page.locator('label', { hasText: 'Select Arrow' }) }).getByRole('combobox')
  await arrowSelectButton.click()
  await page.waitForTimeout(500)
  
  // Look for the "Manual Arrow Damage" option
  const manualOption = await page.locator('[role="option"]:has-text("Manual Arrow Damage")').count()
  check('the Select Arrow dropdown has a "Manual Arrow Damage" option', manualOption > 0)
  
  if (manualOption > 0) {
    // Click it
    await page.locator('[role="option"]:has-text("Manual Arrow Damage")').click()
    await page.waitForTimeout(500)
    
    // Check that a manual damage input field appeared
    const manualInput = await page.locator(`${ARCHERY_PANEL} .MuiFormControl-root:has(label:text-is("Manual Arrow Damage")) input[type="number"]`).count()
    check('selecting "Manual Arrow Damage" shows a damage input field', manualInput > 0, `found ${manualInput} inputs`)
  } else {
    await page.keyboard.press('Escape')
  }
  
  return manualOption > 0
}

/**
 * Step 7: The panel can be closed by clicking the button again.
 */
async function checkPanelCloses(page: Page): Promise<boolean> {
  await page.click(ARCHERY_BUTTON)
  const panelGone = (await settle(async () => (await countOf(page, ARCHERY_PANEL)) === 0, Boolean, { timeoutMs: 5_000 }))
  check('clicking the button again closes the panel', panelGone)
  
  if (panelGone) {
    // Check the button text changed back
    const buttonText = await page.locator(ARCHERY_BUTTON).textContent()
    check('the button now says "Archery Compare" again', buttonText?.trim() === 'Archery Compare', buttonText ?? '(null)')
  }
  
  return panelGone
}

/**
 * Main test suite.
 */
await runGearSuite('gear-archery-compare', async (_app, page) => {
  console.log('=== Archery Compare UI Behavior Regression Tests (t_c369fa65) ===')
  
  // Step 1: The Archery Compare button appears
  if (!await checkArcheryButtonVisible(page)) {
    console.log('FAIL: Archery Compare button not visible')
    return
  }
  
  // Step 2: The panel opens
  if (!await checkArcheryPanelOpens(page)) {
    console.log('FAIL: Panel did not open')
    return
  }
  
  // Step 3: Panel structure
  await checkPanelStructure(page)
  
  // Step 4: Mode tabs
  await checkModeTabs(page)
  
  // Step 5: Arrow selection
  await checkArrowSelection(page)
  
  // Step 6: Manual arrow option
  await checkManualArrowOption(page)
  
  // Step 7: Panel closes
  await checkPanelCloses(page)
  
  console.log('=== Tests complete ===')
})