// Pasted screenshots (owner, 2026-12-17: "lets add just screenshots for now - ability to direct
// paste them in the chat box - no + needed"): the shared validation rules, the provider's
// multimodal content format, and the image-evidence grounding path - pinned without Electron.
// The live probe that proved qwen4 accepts image_url content ran the same day: the model
// described a pasted red pixel from the exact data URL below.
import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_ATTACHMENT_BYTES, oracleChatAttachment, oracleChatRequest } from '../src/shared/oracleChat.ts'
import { groundedAnswer, oracleChatMessages } from '../src/main/oracle/prompt.ts'

// A real 1x1 red PNG - the exact data URL the live server probe sent.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

test('oracleChatAttachment: no attachment passes through', () => {
  assert.equal(oracleChatAttachment(undefined), undefined)
  assert.equal(oracleChatAttachment(null), undefined)
})

test('oracleChatAttachment: an allow-listed image passes and is normalized', () => {
  const a = oracleChatAttachment({ name: ' Shot.png ', mime: 'image/png', dataUrl: PNG })
  assert.deepEqual(a, { name: 'Shot.png', mime: 'image/png', dataUrl: PNG })
  const bare = oracleChatAttachment({ mime: 'image/png', dataUrl: PNG })
  assert.equal(bare?.name, 'Screenshot')
})

test('oracleChatAttachment: non-images and malformed data URLs are rejected', () => {
  assert.throws(() => oracleChatAttachment({ mime: 'image/bmp', dataUrl: PNG }), /images only/)
  assert.throws(() => oracleChatAttachment({ mime: 'text/plain', dataUrl: 'data:text/plain;base64,SGk=' }), /images only/)
  assert.throws(() => oracleChatAttachment({ mime: 'image/png', dataUrl: 'http://evil/x.png' }), /could not be read/)
  assert.throws(() => oracleChatAttachment({ mime: 'image/png', dataUrl: `${PNG}!!!` }), /could not be read/)
  assert.throws(() => oracleChatAttachment({ mime: 'image/png', dataUrl: 'data:image/jpeg;base64,AAAA' }), /could not be read/)
  assert.throws(() => oracleChatAttachment('nope'), /must be an image/)
})

test('oracleChatAttachment: the size cap rejects a huge image', () => {
  const big = `data:image/png;base64,${'A'.repeat(MAX_ATTACHMENT_BYTES * 2)}`
  assert.throws(() => oracleChatAttachment({ mime: 'image/png', dataUrl: big }), /limit/)
})

test('oracleChatRequest carries a validated attachment', () => {
  const req = oracleChatRequest({ conversationId: null, text: 'what is this?', scope: 'all', attachment: { mime: 'image/png', dataUrl: PNG } })
  assert.equal(req.text, 'what is this?')
  assert.equal(req.attachment?.mime, 'image/png')
})

test('oracleChatMessages: no attachment keeps the plain-string content', () => {
  const msgs = oracleChatMessages([], 'q', [])
  assert.equal(typeof msgs[1].content, 'string')
})

test('oracleChatMessages: an attachment makes the question turn multimodal - text first, image second', () => {
  const msgs = oracleChatMessages([], 'what color?', [], { name: 'Screenshot', mime: 'image/png', dataUrl: PNG })
  const content = msgs[1].content
  assert.ok(Array.isArray(content))
  const parts = content as { type: string; text?: string; image_url?: { url: string } }[]
  assert.equal(parts[0].type, 'text')
  assert.match(parts[0].text ?? '', /Question: what color\?/)
  assert.match(parts[0].text ?? '', /screenshot/i)
  assert.equal(parts[1].type, 'image_url')
  assert.equal(parts[1].image_url?.url, PNG)
})

test('groundedAnswer: an image turn with no retrieved citations stands on the screenshot', () => {
  const answer = groundedAnswer('The screenshot shows a red pixel.', [], 'qwen4', true)
  assert.equal(answer.mode, 'ai')
  assert.equal(answer.answer, 'The screenshot shows a red pixel.')
  assert.deepEqual(answer.citations, [])
  assert.match(answer.notice ?? '', /screenshot/)
})

test('groundedAnswer: without image evidence the citation gate still stands', () => {
  const answer = groundedAnswer('Some claim with no citation [9].', [], 'qwen4')
  assert.equal(answer.mode, 'sources')
})
