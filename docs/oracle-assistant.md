# Ask EQ Oracle and Discord updates

The sidebar has **What’s New** for dated Discord updates and **Ask EQ Oracle** for
questions across the app’s saved EQL references. The Oracle tab is a chat: every
question continues the conversation, threads are saved and listed in the sidebar,
and each can be renamed, archived or deleted. The assistant searches items,
spells, quests, mobs, classes, Discord and a small application help entry. (The
Community tab keeps its one-shot question box; there each question is independent.)

The composer under the chat is ONE clean row: the question input takes the center with the
**model picker** and send button on the right (owner, 2026-12-17: "the input line clean one line
centers - like the posted example from hermes"). The "who to ask" scope picker lives in the
sidebar beside the New chat button. A pasted screenshot (Win+Shift+S, then Ctrl+V in the composer)
rides the turn to the model as image content - EPHEMERAL by design: the image serves its turn and
the thread stays text-only (owner, 2026-12-17: "lets add just screenshots for now - ability to
direct paste them in the chat box - no + needed"). A screenshot question that retrieves no
references is answered from the image itself - the image IS that turn's evidence. The model
picker chooses which saved model answers, and its dropdown ends with a manage-models
action (the way the Hermes app's model menu does) that opens Preferences, Assistant:
models are added, retyped, tested and removed there. The assistant names each thread
after its first exchange - a name you set yourself is never replaced. Each model is a
computer alias, an optional address override and a model name; the default is `aw` / `qwen4`.

A long thread carries a **thread tracker** rail at its right edge (owner request, 2026-12-17):
one tick per message - yours wider than the answers' - a thumb for your position, a faint accent
at the base that brightens at the latest turn, and a jump-to-latest pill once you scroll away from
it. Ticks jump within the thread itself; the tracker never moves the page.

The title, the messages and the composer share one centered content geometry, and the message list
spans the full pane width inside it: the faint scrollbar sits flush at the window edge (the tab's
right padding is 0 for exactly this - owner, 2026-12-17: "scroll bar isn't out on window edge like
yours") and the ticker is pinned near the edge, OUTSIDE the text column. The ticker is the Hermes
system exactly (owner: "the tick system still isn't the same as yours... they are massively
spaced. See how yours are nice and tight"): a fixed-spacing RULER of faint ticks ~12px apart,
longer major marks every fifth, and a single brightest mark riding the viewport position - not one
sparse mark per message. Each tick's row is the hover/click target and seeks to its position of the
conversation. No track line, no thumb capsule, no base accent, no down-arrow pill ("that odd down
arrow? why? you don't have one"). The text keeps a 40px side margin, so it never rides under the
bars.

Every answer carries a per-message action bar, RIGHT-JUSTIFIED to the text column's right edge
(owner, 2026-12-17: "the bar should be on thr right justify like yours is"): the timestamp, then
READ ALOUD (the system voice, markdown stripped), COPY ANSWER and COPY FULL THREAD (the app's one
clipboard hop; the thread copies as a You/Oracle transcript), REGENERATE (re-answers that answer in
place, replacing it and anything after it), and BRANCH (a new thread forked at that answer, selected
immediately, titled "<source> (branch)" so the sidebar can never mistake a fork for its parent
(four identical rows made "which thread am I in" unanswerable - owner, 2026-12-17; a small gold
fork glyph marks branched rows so the marker survives title truncation), with a transient
"Branched - you are in the new thread" notice because the fork of the LAST answer is
content-identical to the thread you were on: owner, 2026-12-17, "it doesn't take you to that
branch, it should"). Regenerate runs as a turn: it shares the busy guard and the Stop button. Both edits
are main-side (Ruling 4) over pure, unit-tested helpers (regenerationTarget / branchSlice). The
reference app's emoji-reaction picker was deliberately NOT copied - the owner: "I don't have a
'phone home' and way to track or handle good or bad responses so it's not needed."

Answers render as the markdown the model writes - headings, bold, lists, tables, code and
gold-quoted blockquotes - through react-markdown, which builds React elements and never renders
raw HTML (the repo's standing rule for untrusted rich text).

Behavior worth knowing: a short follow-up ("And what about that?") that carries
no searchable terms of its own is resolved against the thread’s recent questions,
so conversation context carries across dependent turns; a question that carries
its own terms and finds nothing is an honest miss and never inherits the thread’s
earlier evidence. Switching to another tab while an answer is generating cancels
that turn and discards the pending question - it is not saved anywhere. The thread
list keeps the 200 most recent conversations; over the cap, archived threads
are removed first and then the oldest open ones, and the sidebar says when that
happens. Deleting a thread while one of its answers is generating discards that
turn; the thread is never resurrected.

A pre-picker install’s single connection migrates into the model list once, on the
first launch after the update (preserving the SSH alias and address override). The
model list lives in `oracle-models.json` and the threads in `oracle-conversations.json`,
both outside the repository, beside the `oracle-connection.json` they were seeded
from (kept, never written again). The migration is marked consumed in the store
itself: deleting every model in Preferences deletes them for good, and a restart
never re-seeds a deleted list. The connection uses existing SSH authentication and
strict known-host checks. It sends the question, bounded reference excerpts and -
in a continuing thread - a bounded amount of recent chat text to the model on
aw’s loopback port 8002; naming a thread sends a short excerpt of the first
question in a separate call. No cloud AI key is needed. Andrew’s VPN may
require the verified LAN address override; no VPN or SSH configuration is changed
by EQO.

The model is a reference assistant, with no tools or write privileges. It does
not receive live character, combat, inventory, private chat or log files. The
reference adapter is shared and extensible; adding live character context later
requires an explicit data contract. JSON parsing and retrieval run lazily in a
worker thread, away from the thread that tails logs. Asking a question does not
refresh the source data. If the model is unavailable, matching excerpts remain
readable and the UI identifies them as reference search rather than an AI answer.

Answers must cite supplied source numbers. Unknown citation numbers and generated
URLs are discarded; uncited responses fall back to the evidence list. Citation
buttons open only allowed EQL wiki or Discord source URLs. These checks do not
prove the model’s interpretation: read the excerpts and dates for important game
decisions. Official-server origin does not make a community claim official.
Missing thread starters, unverified reply relationships, linked context and
historical guild prices retain those qualifications. Images have no OCR, and
unavailable channels and other coverage gaps are visible in What’s New.

## Refreshing Hermes’s data safely

Hermes’s source harvest remains separate from EQO. Its validated export is the
`eqo-import.zip` in Andrew’s EQL reference folder. Extract it to a review folder,
then, from this checkout, run:

```powershell
npm run import:discord -- C:\path\to\extracted-package
npm run build
npm test
npm run test:startup
```

The importer validates every schema-2 dataset and manifest count before replacing
any data. It retains the previous snapshot beside the data directory. Inspect and
remove that backup after review; do not commit it. Import data only: do not copy
the exporter’s generated loader over EQO’s factored loader/validation modules.
Restart EQO after a successful rebuild. Refreshes do not automatically change the
running app or turn Discord claims into verified facts.

Run `npm run verify:oracle -- --address <aw-address>` for an explicit live check of
both a catalog question and a Discord question. This invokes the local model.
The normal unit tests do not require a running model.
