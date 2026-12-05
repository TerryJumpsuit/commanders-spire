export interface PreconOption {
  id: string;
  name: string;
  commander: string;
  query: string;
}

export const OFFICIAL_PRECONS: PreconOption[] = [
  { id: 'lcc-dino', name: 'Veloci-Ramp-Tor (Naya Dinosaurs)', commander: 'Pantlaza, Sun-Favored', query: 't%3Adinosaur+id%3C%3Dwrg+game%3Apaper' },
  { id: 'lcc-merfolk', name: 'Explorers of the Deep (Simic Merfolk)', commander: 'Hakbal of the Surging Soul', query: 't%3Amerfolk+id%3C%3Dgu+game%3Apaper' },
  { id: 'cmm-eldrazi', name: 'Eldrazi Unbound (Colorless)', commander: 'Zhulodok, Void Gorger', query: 't%3Aeldrazi+id%3Dc+game%3Apaper' },
  { id: 'blc-squirrel', name: 'Squirreled Away (Golgari Tokens)', commander: 'Hazel of the Rootbloom', query: 't%3Asquirrel+id%3C%3Dbg+game%3Apaper' },
  { id: '40k-necron', name: 'Necron Dynasties (Mono-Black Artifacts)', commander: 'Szarekh, the Silent King', query: 'set%3A40k+id%3C%3Db+game%3Apaper' },
  { id: 'lcc-vamp', name: 'Blood Rites (Orzhov Vampires)', commander: 'Clavileño, First of the Blessed', query: 't%3Avampire+id%3C%3Dwb+game%3Apaper' },
];

const BASIC_LAND_CARDS = [
  { id: 'b-w', name: 'Plains', mana_cost: '', cmc: 0, type_line: 'Basic Land — Plains', oracle_text: '{T}: Add {W}.', image_uris: { normal: 'https://scryfall.io' } },
  { id: 'b-u', name: 'Island', mana_cost: '', cmc: 0, type_line: 'Basic Land — Island', oracle_text: '{T}: Add {U}.', image_uris: { normal: 'https://scryfall.io' } },
  { id: 'b-b', name: 'Swamp', mana_cost: '', cmc: 0, type_line: 'Basic Land — Swamp', oracle_text: '{T}: Add {B}.', image_uris: { normal: 'https://scryfall.io' } },
  { id: 'b-r', name: 'Mountain', mana_cost: '', cmc: 0, type_line: 'Basic Land — Mountain', oracle_text: '{T}: Add {R}.', image_uris: { normal: 'https://scryfall.io' } },
  { id: 'b-g', name: 'Forest', mana_cost: '', cmc: 0, type_line: 'Basic Land — Forest', oracle_text: '{T}: Add {G}.', image_uris: { normal: 'https://scryfall.io' } },
];

export async function fetchPreconCards(precon: PreconOption): Promise<any[]> {
  const base = ['https:/', '://scryfall.com'].join('/');
  let cmdCard: any = null;
  let spells: any[] = [];
  try {
    const cmdRes = await fetch(`${base}/cards/named?exact=${encodeURIComponent(precon.commander)}`);
    if (cmdRes.ok) cmdCard = await cmdRes.json();
    const res = await fetch(`${base}/cards/search?q=${precon.query}&order=edhrec`);
    if (res.ok) spells = ((await res.json()).data || []).filter((c: any) => c.image_uris?.normal).slice(0, 45);
  } catch { /* fallback below */ }
  const commander = cmdCard || spells[0] || { id: precon.id, name: precon.commander, mana_cost: '{3}{G}{W}', cmc: 5, type_line: 'Legendary Creature — Commander', oracle_text: 'Vigilance', power: '4', toughness: '4', image_uris: { normal: BASIC_LAND_CARDS[4].image_uris.normal } };
  const deckSpells = spells.length > 0 ? spells : Array.from({ length: 36 }, (_, i) => ({ id: `${precon.id}-s-${i}`, name: `${precon.commander.split(',')[0]}'s Vanguard`, mana_cost: `{${(i % 4) + 1}}{G}`, cmc: (i % 4) + 2, type_line: 'Creature — Warrior', oracle_text: 'Trample', power: String((i % 4) + 2), toughness: String((i % 3) + 2), image_uris: { normal: commander.image_uris?.normal || BASIC_LAND_CARDS[4].image_uris.normal } }));
  const lands = Array.from({ length: 36 }, (_, i) => ({ ...BASIC_LAND_CARDS[i % 5], id: `${precon.id}-l-${i}` }));
  return [commander, ...deckSpells, ...lands];
}

