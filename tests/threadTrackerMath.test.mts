import test from 'node:test'
import assert from 'node:assert/strict'
import {
  clampScrollTop, isAtBottom, scrollProgress, thumbGeometry, tickTops, visibleRatio
} from '../src/renderer/src/features/oracle/threadTrackerMath'

test('scrollProgress: 0 at the top, 1 at the bottom, half in between, fits-all is 1, clamped', () => {
  assert.equal(scrollProgress(0, 1000, 500), 0)
  assert.equal(scrollProgress(500, 1000, 500), 1)
  assert.equal(scrollProgress(250, 1000, 500), 0.5)
  assert.equal(scrollProgress(0, 400, 500), 1)
  assert.equal(scrollProgress(-50, 1000, 500), 0)
  assert.equal(scrollProgress(9999, 1000, 500), 1)
})

test('visibleRatio: the viewport share of the content, never above 1', () => {
  assert.equal(visibleRatio(1000, 500), 0.5)
  assert.equal(visibleRatio(400, 500), 1)
  assert.equal(visibleRatio(0, 0), 1)
})

test('isAtBottom: true within the threshold, false beyond it, fits-all always true', () => {
  assert.ok(isAtBottom(500, 1000, 500))
  assert.ok(isAtBottom(480, 1000, 500))
  assert.ok(!isAtBottom(400, 1000, 500))
  assert.ok(isAtBottom(0, 400, 500))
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

test('thumbGeometry: proportional height with a floor, positioned by the progress', () => {
  const half = thumbGeometry(0.5, 0.5, 400)
  assert.equal(half.height, 200)
  assert.equal(half.top, 100)
  const tiny = thumbGeometry(1, 0.01, 400)
  assert.equal(tiny.height, 10)
  assert.equal(tiny.top, 390)
})
