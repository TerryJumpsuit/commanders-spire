export interface PreconOption {
  id: string;
  name: string;
  commander: string;
  setCode: string;
  colors: string[];
}

export const OFFICIAL_PRECONS: PreconOption[] = [
  { id: 'lcc-dino', name: 'Veloci-Ramp-Tor (Naya Dinosaurs)', commander: 'Pantlaza, Sun-Favored', setCode: 'lcc', colors: ['W', 'R', 'G'] },
  { id: 'lcc-merfolk', name: 'Explorers of the Deep (Simic Merfolk)', commander: 'Hakbal of the Surging Soul', setCode: 'lcc', colors: ['G', 'U'] },
  { id: 'cmm-eldrazi', name: 'Eldrazi Unbound (Colorless)', commander: 'Zhulodok, Void Gorger', setCode: 'cmm', colors: ['C'] },
  { id: 'blc-squirrel', name: 'Squirreled Away (Golgari Tokens)', commander: 'Hazel of the Rootbloom', setCode: 'blc', colors: ['B', 'G'] },
  { id: '40k-necron', name: 'Necron Dynasties (Mono-Black Artifacts)', commander: 'Szarekh, the Silent King', setCode: '40k', colors: ['B'] },
  { id: 'lcc-vamp', name: 'Blood Rites (Orzhov Vampires)', commander: 'Clavileño, First of the Blessed', setCode: 'lcc', colors: ['W', 'B'] },
];

export async function fetchPreconCards(precon: PreconOption): Promise<any[]> {
  const colorQuery = precon.colors.includes('C') ? 'id%3Dc' : `id%3C%3D${precon.colors.join('').toLowerCase()}`;
  const url = `https://scryfall.com{precon.setCode}+${colorQuery}+game%3Apaper&unique=cards&order=edhrec`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const json = await res.json();
  return (json.data || []).slice(0, 64);
}
