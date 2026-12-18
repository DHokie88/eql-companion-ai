// ============================================================================
// tests/oraclePersonalIntegration4.test.mts — Integration tests for personalEvidence (part 4)
// ============================================================================

import { describe, it } from 'node:test'
import { ok, strictEqual } from 'assert'
import { personalEvidence } from '../src/main/oracle/personal/index'

// ============================================================================
// INTEGRATION TEST — personalEvidence function (part 4)
// ============================================================================

describe('personal/index.ts — personalEvidence integration (part 4)', () => {
  it('returns empty for irrelevant question without injected sources (cheap path)', async () => {
    const controller = new AbortController()
    const start = Date.now()
    // Call without sources - should classify as 'general' and return [] immediately
    const records = await personalEvidence('What is the meaning of life?', controller.signal)

    const elapsed = Date.now() - start
    ok(Array.isArray(records))
    strictEqual(records.length, 0)
    ok(elapsed < 50) // Should be nearly instant, no Electron imports
  })
})
