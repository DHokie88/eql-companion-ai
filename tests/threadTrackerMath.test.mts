import test from 'node:test'
import assert from 'node:assert/strict'
import { clampScrollTop, scrollProgress, tickTops } from '../src/renderer/src/features/oracle/threadTrackerMath'

test('scrollProgress: 0 at the top, 1 at the bottom, half in between, fits-all is 1, clamped', () => {
  assert.equal(scrollProgress(0, 1000, 500), 0)
  assert.equal(scrollProgress(500, 1000, 500), 1)
  assert.equal(scrollProgress(250, 1000, 500), 0.5)
  assert.equal(scrollProgress(0, 400, 500), 1)
  assert.equal(scrollProgress(-50, 1000, 500), 0)
  assert.equal(scrollProgress(9999, 1000, 500), 1)
})

test('tickTops: evenly spaced centers across the track, empty for no messages', () => {
  assert.deepEqual(tickTops(4, 400), [50, 150, 250, 350])
  assert.deepEqual(tickTops(0, 400), [])
  assert.deepEqual(tickTops(4, 0), [])
})

test('clampScrollTop: a jump target kept inside the scrollable range', () => {
  assert.equal(clampScrollTop(-10, 500), 0)
  assert.equal(clampScrollTop(9999, 500), 500)
  assert.equal(clampScrollTop(250, 500), 250)
  assert.equal(clampScrollTop(250, 0), 0)
})
