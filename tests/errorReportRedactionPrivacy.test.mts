import { test } from 'node:test'
import assert from 'node:assert/strict'
import { redactMessage } from '../src/shared/errorReport'
import { REDACTED_MESSAGE_RE } from '../src/shared/telemetry'

test('REGRESSION: multi-path POSIX redaction is safe (over-redaction, not leak)', () => {
  // THE PRIVACY CONTRACT: when two paths appear in one sentence, over-redaction is deliberate
  // and safe. Losing a few words is a cost; publishing a home directory fragment is a broken
  // promise. This pins the behavior documented in errorReport.ts:90-92.
  const message = 'store schema: invalid - /home/alice/Documents/report.txt was moved to /home/alice/quarantine/report.txt'
  const out = redactMessage(message)
  // The verdict survives.
  assert.ok(out.includes('store schema: invalid'), out)
  // No path fragments leak.
  for (const leak of ['alice', 'Documents', 'report', 'quarantine', '.txt']) {
    assert.equal(out.includes(leak), false, `${leak} survived: ${out}`)
  }
  // Idempotent: redacting twice is redacting once.
  assert.equal(redactMessage(out), out)
})

test('REGRESSION: POSIX path with spaces redacts completely, never partially', () => {
  // THE SPACE CASE: `/home/alice/Private Documents/secret.txt` must not leak 'Documents' or 'secret'.
  // The first draft of PATH_RE stopped at the first space and leaked the tail; this is why the
  // pattern is segment-based now. Safe over-redaction may consume text after the path.
  const cases = [
    'cannot open /home/alice/Private Documents/secret-report.txt',
    'EACCES: /Users/josh/My Documents/file.txt denied',
    'permission denied /root/.config/app data/settings.json'
  ]
  for (const raw of cases) {
    const out = redactMessage(raw)
    // The verdict part before the path survives.
    if (raw.startsWith('cannot open')) {
      assert.ok(out.startsWith('cannot open'), out)
    } else if (raw.startsWith('EACCES:')) {
      assert.ok(out.startsWith('EACCES:'), out)
    } else if (raw.startsWith('permission denied')) {
      assert.ok(out.startsWith('permission denied'), out)
    }
    // The path is replaced with <path>, with or without trailing text.
    assert.ok(out.includes('<path>'), out)
    // And specifically: no fragments of the original path survive.
    assert.equal(out.includes('alice'), false, out)
    assert.equal(out.includes('Private'), false, out)
    assert.equal(out.includes('Documents'), false, out)
    assert.equal(out.includes('secret'), false, out)
    assert.equal(out.includes('josh'), false, out)
    assert.equal(out.includes('root'), false, out)
    assert.equal(out.includes('.txt'), false, out)
    assert.equal(out.includes('.json'), false, out)
    // Idempotent.
    assert.equal(redactMessage(out), out, out)
  }
})

test('REGRESSION: Windows UNC path with backslashes redacts completely', () => {
  // THE BACKSLASH CASE: a Windows path with spaces and backslashes must not leak its tail.
  // `Program Files` is on every Windows machine; `EverQuest Legends` is this game's directory.
  const cases: [string, string][] = [
    [
      'Cannot find module \\\\NAS01\\games\\EverQuest Legends\\Logs\\file.txt',
      'Cannot find module <path>'
    ],
    [
      'spawn C:\\Program Files\\eqc\\out\\main\\presence.exe failed after 3 retries',
      'spawn <path> failed after 3 retries'
    ],
    [
      'ENOENT: C:\\Users\\jmoye\\AppData\\Roaming\\app\\config.json missing',
      'ENOENT: <path> missing'
    ]
  ]
  for (const [raw, want] of cases) {
    const out = redactMessage(raw)
    assert.equal(out, want, raw)
    // And specifically: no user names, drive letters, or directory names leak.
    for (const leak of ['NAS01', 'EverQuest', 'Program Files', 'jmoye', 'AppData', 'C:', 'eqc']) {
      assert.equal(out.includes(leak), false, `${leak} survived: ${out}`)
    }
    // Idempotent.
    assert.equal(redactMessage(out), out)
  }
})

test('REGRESSION: two POSIX paths in one message — safe over-redaction', () => {
  // The quarantine message carries two paths. Over-redaction can swallow everything between
  // them as one match; this is documented as correct (errorReport.ts:90-92). The test pins
  // that no matter what, no path fragment leaks.
  const message = 'store schema: torn - /home/bob/eqc/data.json moved to /home/bob/.eqc/corrupt.json'
  const out = redactMessage(message)
  // The verdict survives.
  assert.ok(out.includes('store schema: torn'), out)
  // No path fragments leak, in any output shape.
  for (const leak of ['bob', 'eqc', 'data.json', 'corrupt.json', '.json', '/home']) {
    assert.equal(out.includes(leak), false, `${leak} survived: ${out}`)
  }
  // The output is one of the two safe shapes (both acceptable):
  //   1. One <path> placeholder (over-redaction swallowed the text between paths)
  //   2. Two <path> placeholders (each path redacted separately)
  const onePath = 'store schema: torn - <path>'
  const twoPaths = 'store schema: torn - <path> moved to <path>'
  assert.ok(out === onePath || out === twoPaths, out)
  // Idempotent in both cases.
  assert.equal(redactMessage(out), out)
})

test('REGRESSION: redaction is idempotent for all path shapes', () => {
  // A redactor whose output its own validator rejects would silently lose every report.
  // The server re-runs this function and refuses the report if the output differs.
  const inputs = [
    'open /home/alice/Private Documents/secret.txt',
    'ENOENT: C:\\Users\\jmoye\\AppData\\config.json',
    'Cannot find module /usr/lib/node_modules/x/y.js',
    'moved /home/bob/a.json to /home/bob/b.json',
    'file:///C:/Users/josh/Documents/file.txt'
  ]
  for (const raw of inputs) {
    const once = redactMessage(raw)
    const twice = redactMessage(once)
    assert.equal(twice, once, JSON.stringify(raw).slice(0, 60))
    // And the output satisfies the wire regex (printable ASCII, no paths, no long numbers).
    assert.ok(REDACTED_MESSAGE_RE.test(once), `must satisfy wire regex: ${once}`)
  }
})
