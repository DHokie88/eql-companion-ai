// Routing vocabulary. The class and race tables are the upstream's OWN published
// data (domain.ts EQL_CLASSES / EQL_RACES at the pinned commit); the adapter
// needs them to turn a question into sanitized tool args, never to answer it.
//
// Class ids are the camelCase ids upstream's eql_builds_class description names
// (all 16). Race buildsIds are only the ones VERIFIED in upstream's own
// eql_builds_race description examples (human, barbarian, highElf, woodElf,
// darkElf, iksar, froglok, drakkin); a race with no verified builds id routes to
// eql_client_race by NAME - an id is never invented.

export interface ClassEntity {
  name: string
  abbrev: string
  id: string
}

export const CLASS_VOCAB: readonly ClassEntity[] = [
  { name: 'Bard', abbrev: 'BRD', id: 'bard' },
  { name: 'Beastlord', abbrev: 'BST', id: 'beastlord' },
  { name: 'Berserker', abbrev: 'BER', id: 'berserker' },
  { name: 'Cleric', abbrev: 'CLR', id: 'cleric' },
  { name: 'Druid', abbrev: 'DRU', id: 'druid' },
  { name: 'Enchanter', abbrev: 'ENC', id: 'enchanter' },
  { name: 'Magician', abbrev: 'MAG', id: 'magician' },
  { name: 'Monk', abbrev: 'MNK', id: 'monk' },
  { name: 'Necromancer', abbrev: 'NEC', id: 'necromancer' },
  { name: 'Paladin', abbrev: 'PAL', id: 'paladin' },
  { name: 'Ranger', abbrev: 'RNG', id: 'ranger' },
  { name: 'Rogue', abbrev: 'ROG', id: 'rogue' },
  { name: 'Shadow Knight', abbrev: 'SHD', id: 'shadowKnight' },
  { name: 'Shaman', abbrev: 'SHM', id: 'shaman' },
  { name: 'Warrior', abbrev: 'WAR', id: 'warrior' },
  { name: 'Wizard', abbrev: 'WIZ', id: 'wizard' },
]

export interface RaceEntity {
  name: string
  buildsId: string | null
}

export const RACE_VOCAB: readonly RaceEntity[] = [
  { name: 'Human', buildsId: 'human' },
  { name: 'Barbarian', buildsId: 'barbarian' },
  { name: 'Half-Elf', buildsId: null },
  { name: 'Wood Elf', buildsId: 'woodElf' },
  { name: 'High Elf', buildsId: 'highElf' },
  { name: 'Dark Elf', buildsId: 'darkElf' },
  { name: 'Dwarf', buildsId: null },
  { name: 'Gnome', buildsId: null },
  { name: 'Erudite', buildsId: null },
  { name: 'Halfling', buildsId: null },
  { name: 'Ogre', buildsId: null },
  { name: 'Troll', buildsId: null },
  { name: 'Kerran', buildsId: null },
  { name: 'Iksar', buildsId: 'iksar' },
  { name: 'Froglok', buildsId: 'froglok' },
  // Inactive on the builds planner, but its id is verified in the upstream
  // eql_builds_race description, so a Drakkin question may use it.
  { name: 'Drakkin', buildsId: 'drakkin' },
]

/** Question glue: never query material, never entity material. */
export const STOP_WORDS: ReadonlySet<string> = new Set(
  (
    'a an the is are was were be been being do does did done can could shall should would will ' +
    'may might must i me my mine we our ours you your yours he she it its they them theirs ' +
    'there here this that these those to of in on at by for from with without and or but if ' +
    'then than so not no yes please tell about gets get got gets have has had having how what ' +
    'which who whom whose when where why any all some more most other others same each every ' +
    'both few much many learn knows know using use used want needs need looking look looks ' +
    'see seen shows show shows list lists lists give gives given good best nice helps help ' +
    'working work works working search find finds up down out over under again more table ' +
    'tables named called exist exists exist plan plans make makes made lot lots kind kinds ' +
    'sort sorts thing things stuff info information data dataset question asking ask asked ' +
    'match matches key keys eq eql eql Legends everquest game ingame ingames client servers ' +
    'server map area areas ' +
    'com www net org token tokens url urls link links ' +
    'whats wheres whos whys hows theres its isnt arent wasnt werent doesnt dont cant wont ' +
    'shouldnt wouldnt couldnt im ill ive youre were theyre aint'
  ).split(' '),
)

/**
 * Routing signal words, stripped from query terms: a word that NAMED the domain
 * is not search content ("spells" in a spell question matches nothing useful).
 */
export const DOMAIN_WORDS: ReadonlySet<string> = new Set(
  (
    'aa aas ability abilities alternate advancement spell spells skill skills mode modes ' +
    'stance stances invocation invocations combo combos combination combinations comp comps ' +
    'class classes race races raceid racedata client npc model models zone zones poi pois ' +
    'landmark landmarks slash command commands provenance manifest'
  ).split(' '),
)