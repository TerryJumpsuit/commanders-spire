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
  { id: 'b-w', name: 'Plains', mana_cost: '', cmc: 0, type_line: 'Basic Land — Plains', oracle_text: '{T}: Add {W}.', image_uris: { normal: '' } },
  { id: 'b-u', name: 'Island', mana_cost: '', cmc: 0, type_line: 'Basic Land — Island', oracle_text: '{T}: Add {U}.', image_uris: { normal: '' } },
  { id: 'b-b', name: 'Swamp', mana_cost: '', cmc: 0, type_line: 'Basic Land — Swamp', oracle_text: '{T}: Add {B}.', image_uris: { normal: '' } },
  { id: 'b-r', name: 'Mountain', mana_cost: '', cmc: 0, type_line: 'Basic Land — Mountain', oracle_text: '{T}: Add {R}.', image_uris: { normal: '' } },
  { id: 'b-g', name: 'Forest', mana_cost: '', cmc: 0, type_line: 'Basic Land — Forest', oracle_text: '{T}: Add {G}.', image_uris: { normal: '' } },
];

export async function fetchPreconCards(precon: PreconOption): Promise<any[]> {
  const apiBase = 'https://api.scryfall.com';
  let cmdCard: any = null;
  let spells: any[] = [];
  try {
    const cmdRes = await fetch(`${apiBase}/cards/named?exact=${encodeURIComponent(precon.commander)}`);
    if (cmdRes.ok) cmdCard = await cmdRes.json();
    const res = await fetch(`${apiBase}/cards/search?q=${precon.query}&order=edhrec`);
    if (res.ok) {
      const data = (await res.json()).data || [];
      spells = data
        .map((c: any) => {
          const images = c.image_uris || c.card_faces?.[0]?.image_uris;
          return { ...c, image_uris: images ? { normal: images.normal || images.large || '', large: images.large || images.normal || '' } : undefined };
        })
        .filter((c: any) => c.image_uris?.large && c.name !== precon.commander)
        .slice(0, 62);
    }
  } catch { /* fallback below */ }
  const resolvedBasicLands = await Promise.all(BASIC_LAND_CARDS.map(async (land) => {
    try {
      const response = await fetch(`${apiBase}/cards/named?exact=${encodeURIComponent(land.name)}`);
      if (!response.ok) return land;
      const card = await response.json();
      const images = card.image_uris || card.card_faces?.[0]?.image_uris;
      return { ...land, image_uris: { normal: images?.normal || '', large: images?.large || images?.normal || '' } };
    } catch {
      return land;
    }
  }));
  const commanderImages = cmdCard ? (cmdCard.image_uris || cmdCard.card_faces?.[0]?.image_uris) : null;
  const commander = cmdCard
    ? { ...cmdCard, image_uris: commanderImages ? { normal: commanderImages.normal || commanderImages.large || '', large: commanderImages.large || commanderImages.normal || '' } : undefined }
    : { id: precon.id, name: precon.commander, mana_cost: '{3}{G}{W}', cmc: 5, type_line: 'Legendary Creature — Commander', oracle_text: 'Vigilance', power: '4', toughness: '4', image_uris: { normal: BASIC_LAND_CARDS[4].image_uris.normal, large: BASIC_LAND_CARDS[4].image_uris.normal } };
  const deckSpells = spells.length > 0 ? spells : Array.from({ length: 62 }, (_, i) => ({
    id: `${precon.id}-s-${i}`, name: `${precon.commander.split(',')[0]}'s Vanguard`, mana_cost: `{${(i % 4) + 1}}{G}`,
    cmc: (i % 4) + 2, type_line: 'Creature — Warrior', oracle_text: 'Trample', power: String((i % 4) + 2), toughness: String((i % 3) + 2),
    image_uris: { normal: commander.image_uris?.normal || BASIC_LAND_CARDS[4].image_uris.normal },
  }));
  const landCount = Math.max(37, 99 - deckSpells.length);
  const lands = Array.from({ length: landCount }, (_, i) => ({ ...resolvedBasicLands[i % 5], id: `${precon.id}-l-${i}` }));
  return [commander, ...deckSpells.slice(0, 99 - lands.length), ...lands];
}

