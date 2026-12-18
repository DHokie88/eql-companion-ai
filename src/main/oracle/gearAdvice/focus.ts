// ============================================================================
// gearAdvice focus — the cheap relevance gate. A question that names no gear,
// progression, epic, Sky, AA or quest-item subject at all gets an empty []
// with no note, no blocklist and no echo of the question. The gate is a
// lowercase substring/word scan: nothing here loads data or touches a dep.
// ============================================================================

export type StepId =
  | 'character'
  | 'equipped'
  | 'plans'
  | 'upgrades'
  | 'epic'
  | 'questItems'
  | 'sky'
  | 'progression'
  | 'aa'

interface Stem {
  /** plain lowercase substrings; any hit admits the step */
  readonly words?: readonly string[]
  /** for short stems where substring matching would over-fire ('aa') */
  readonly re?: RegExp
}

const STEP_STEMS: Readonly<Record<StepId, readonly Stem[]>> = {
  character: [
    { words: ['character', 'who am i', 'my name', 'my class', 'my level', 'am i level', 'my server'] }
  ],
  equipped: [
    { words: ['inventory', 'equip', 'worn', 'wearing', 'wear', 'bags', 'owned', 'dump', 'gear', 'equipped', 'outputfile'] }
  ],
  plans: [
    { words: ['plan', 'wishlist', 'wish list', 'wish', 'exalt', 'gear set', 'gearsets', 'saved set', 'save a set'] }
  ],
  upgrades: [
    { words: [
      'upgrade', 'better', 'best', 'swap', 'slot', 'bis', 'farm', 'drop', 'proc', 'stat',
      'weapon', 'armor', 'armour', 'item', 'replace', 'gains', 'gained', 'worth', 'tier'
    ] }
  ],
  epic: [{ words: ['epic'] }],
  questItems: [
    { words: ['quest item', 'questitems', 'keep', 'duplicate', 'required item', 'turn-in', 'turnin', 'quest'] }
  ],
  sky: [{ words: ['sky', 'plane of sky'] }],
  progression: [
    { words: ['progression', 'progress', 'level', 'kill', 'exp', 'zone', 'aaxp'] },
    { re: /\bhp\b/ }
  ],
  aa: [
    { words: ['ability point', 'advancement', 'alternative advancement', 'aas', 'rank'] },
    { re: /\baa\b/ }
  ]
}

/** The steps a question admits, in run order. Empty means irrelevant: []. */
export function questionFocus(question: string): StepId[] {
  const q = question.toLowerCase()
  if (q.trim().length === 0) return []
  const hits: StepId[] = []
  for (const step of Object.keys(STEP_STEMS) as StepId[]) {
    if (STEP_STEMS[step].some((stem) => admits(stem, q))) hits.push(step)
  }
  return hits
}

function admits(stem: Stem, q: string): boolean {
  if (stem.re?.test(q)) return true
  // A stem admits when it starts at a word boundary; inflected forms still
  // admit ('drop' -> 'drops'/'dropped', 'upgrade' -> 'upgrades'), but 'gain'
  // never fires inside 'against' because it does not start a word there.
  return (stem.words ?? []).some((word) => {
    if (!/^[a-z]+$/.test(word)) return q.includes(word)
    return new RegExp(`(?:^|[^a-z])${word}`, 'u').test(q)
  })
}

/**
 * The steps a focused question actually runs: the focus itself, plus the
 * steps whose evidence the focused ones read (character always anchors;
 * upgrades/epic/questItems read the equipped set; sky/aa/plans read classes).
 */
export function expandSteps(focus: readonly StepId[]): StepId[] {
  const wanted = new Set<StepId>(focus)
  wanted.add('character')
  const SUPPORT: Readonly<Partial<Record<StepId, readonly StepId[]>>> = {
    upgrades: ['equipped', 'plans'],
    epic: ['equipped', 'plans'],
    questItems: ['equipped'],
    sky: ['plans'],
    aa: ['plans'],
    equipped: ['plans']
  }
  for (const step of focus) {
    for (const support of SUPPORT[step] ?? []) wanted.add(support)
  }
  const ORDER: readonly StepId[] = [
    'character', 'equipped', 'plans', 'upgrades', 'epic', 'questItems', 'sky', 'progression', 'aa'
  ]
  return ORDER.filter((step) => wanted.has(step))
}