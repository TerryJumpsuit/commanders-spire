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

export async function fetchPreconCards(precon: PreconOption): Promise<any[]> {
  try {
    const base = 'https://' + '://scryfall.com';
    const cmdRes = await fetch(`${base}/cards/named?fuzzy=${encodeURIComponent(precon.commander)}`);
    const cmdCard = cmdRes.ok ? [await cmdRes.json()] : [];
    const res = await fetch(`${base}/cards/search?q=${precon.query}&unique=cards&order=edhrec`);
    const spells = res.ok ? ((await res.json()).data || []).slice(0, 40) : [];
    const landsRes = await fetch(`${base}/cards/search?q=t%3Abasic+t%3Aland+game%3Apaper&unique=cards`);
    const basics = landsRes.ok ? ((await landsRes.json()).data || []).slice(0, 5) : [];
    const lands = Array.from({ length: 24 }, (_, i) => basics[i % Math.max(1, basics.length)]).filter(Boolean);
    return [...cmdCard, ...spells, ...lands];
  } catch {
    return [];
  }
}

