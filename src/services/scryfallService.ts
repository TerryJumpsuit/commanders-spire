import { db, type ScryfallCacheEntry, type CardRole, type MtgColor, type CurrencyCode } from '../db/ledgerDb';

const API = '/scryfall-api';
const DIRECT_API = 'https://' + ['api', 'scryfall', 'com'].join('.');
const EUR_TO_GBP = 0.85;

async function sfFetch(path: string, init?: RequestInit): Promise<Response> {
  try {
    const r = await fetch(`${API}${path}`, init);
    if (r.ok && (r.headers.get('content-type') || '').includes('json')) return r;
  } catch { /* fallback to direct Scryfall API */ }
  return fetch(`${DIRECT_API}${path}`, init);
}

const GAME_CHANGERS = new Set([
  "enlightened tutor", "jeska's will", "cyclonic rift", "fierce guardianship",
  "teferi's protection", "smothering tithe", "orcish bowmasters", "bolas's citadel",
  "underworld breach", "rhystic study", "demonic tutor", "vampiric tutor",
  "ancient tomb", "chrome mox", "mana vault", "the one ring"
]);

export interface CardPrintingOption {
  scryfallId: string;
  setCode: string;
  setName: string;
  collectorNumber: string;
  imageNormal: string;
  prices: { gbp: number; eur: number; usd: number };
  foilPrices: { gbp: number; eur: number; usd: number };
}

export function formatMoney(amount: number, currency: CurrencyCode): string {
  const symbol = currency === 'GBP' ? '£' : currency === 'EUR' ? '€' : '$';
  return `${symbol}${amount.toFixed(2)}`;
}

export function classifyRole(typeLine: string, oracleText: string): CardRole {
  const t = typeLine.toLowerCase();
  const o = oracleText.toLowerCase();
  if (t.includes('land')) return 'Lands';
  if (o.includes('search your library for a')) return 'Tutor';
  if (o.includes('add {') || o.includes('treasure token') || o.includes('search your library for a basic land')) return 'Ramp';
  if (o.includes('draw a card') || o.includes('draw two cards') || o.includes('exile the top')) return 'Card Draw';
  if (o.includes('destroy target') || o.includes('exile target') || (o.includes('deals') && o.includes('damage to each'))) return 'Removal';
  if (o.includes('indestructible') || o.includes('hexproof') || o.includes('phase out') || o.includes('counter target')) return 'Protection';
  if (o.includes('create a') && o.includes('token')) return 'Tokens';
  if (o.includes('return target') && o.includes('from your graveyard')) return 'Recursion';
  if (o.includes('copy target') || o.includes('triggers an additional time')) return 'Copy';
  if (o.includes('gain') && o.includes('life')) return 'Lifegain';
  if (o.includes('creatures you control get +')) return 'Anthem & Pump';
  return 'Other / Synergy';
}

function mapColor(colors: string[] | undefined, typeLine: string): MtgColor {
  if (typeLine.toLowerCase().includes('land')) return 'Land';
  if (!colors || colors.length === 0) return 'Colorless';
  if (colors.length > 1) return 'Multicolor';
  const map: Record<string, MtgColor> = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
  return map[colors.at(0) || ''] || 'Colorless';
}
export function parseScryfallCardToCache(card: any): ScryfallCacheEntry {
  const face = Array.isArray(card.card_faces) ? card.card_faces.at(0) : card;
  const faceImages = face?.image_uris || card.image_uris;
  const eur = parseFloat(card.prices?.eur || '0') || 0;
  const eurFoil = parseFloat(card.prices?.eur_foil || card.prices?.eur || '0') || 0;
  const usd = parseFloat(card.prices?.usd || '0') || 0;
  const usdFoil = parseFloat(card.prices?.usd_foil || card.prices?.usd || '0') || 0;
  const cleanName = (card.name.split('//').at(0) || card.name).trim().toLowerCase();

  return {
    name: cleanName,
    displayName: card.name,
    cmc: card.cmc ?? 0,
    typeLine: card.type_line || '',
    color: mapColor((face && face.colors) || card.colors, card.type_line || ''),
    colorIdentity: card.color_identity || [],
    producedMana: card.produced_mana || [],
    setCode: (card.set || '').toUpperCase(),
    setName: card.set_name || '',
    collectorNumber: card.collector_number || '',
    priceGbp: +(eur * EUR_TO_GBP).toFixed(2),
    priceFoilGbp: +(eurFoil * EUR_TO_GBP).toFixed(2),
    priceEur: +eur.toFixed(2),
    priceFoilEur: +eurFoil.toFixed(2),
    priceUsd: +usd.toFixed(2),
    priceFoilUsd: +usdFoil.toFixed(2),
    imageNormal: faceImages?.normal || '',
    imageLarge: faceImages?.large || faceImages?.normal || '',
    imageSmall: face?.image_uris?.small || card.image_uris?.small || '',
    power: face?.power || card.power,
    toughness: face?.toughness || card.toughness,
    oracleText: face?.oracle_text || card.oracle_text || '',
    isGameChanger: GAME_CHANGERS.has(card.name.toLowerCase()),
    updatedAt: Date.now(),
  };
}

export async function autocompleteCards(query: string): Promise<string[]> {
  if (query.trim().length < 2) return [];
  const res = await sfFetch(`/cards/autocomplete?q=${encodeURIComponent(query.trim())}`);
  if (!res.ok) return [];
  const json = await res.json();
  return Array.isArray(json.data) ? json.data.slice(0, 8) : [];
}

export async function fetchCardByName(name: string): Promise<ScryfallCacheEntry | null> {
  const key = (name.split('//').at(0) || name).trim().toLowerCase();
  const cached = await db.scryfallCache.get(key);
  if (cached && cached.priceUsd !== undefined && Date.now() - cached.updatedAt < 86_400_000) return cached;
  const res = await sfFetch(`/cards/named?fuzzy=${encodeURIComponent(name)}`);
  if (!res.ok) return cached || null;
  const entry = parseScryfallCardToCache(await res.json());
  await db.scryfallCache.put(entry);
  return entry;
}

export async function hydrateCardsFromScryfall(cardNames: string[], onProgress?: (msg: string) => void): Promise<void> {
  const unique = Array.from(new Set(cardNames.map((n) => (n.split('//').at(0) || '').trim()).filter(Boolean)));
  const missing: string[] = [];
  for (const name of unique) {
    const cached = await db.scryfallCache.get(name.toLowerCase());
    if (!cached || cached.priceUsd === undefined || Date.now() - cached.updatedAt > 86_400_000) missing.push(name);
  }
  for (let i = 0; i < missing.length; i += 75) {
    if (onProgress) onProgress(`Syncing Scryfall prices & art (${Math.min(i + 75, missing.length)}/${missing.length})...`);
    const batch = missing.slice(i, i + 75).map((name) => ({ name }));
     const res = await sfFetch('/cards/collection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifiers: batch }),
    });
    if (!res.ok) continue;
    const json = await res.json();
    await db.scryfallCache.bulkPut((json.data || []).map(parseScryfallCardToCache));
    await new Promise((r) => setTimeout(r, 100));
  }
}

export async function searchScryfallLive(query: string, commandersOnly = false): Promise<ScryfallCacheEntry[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  const filter = commandersOnly ? `${trimmed} is:commander` : trimmed;
  const res = await sfFetch(`/cards/search?order=edhrec&q=${encodeURIComponent(filter)}`);
  if (!res.ok) return [];
  const json = await res.json();
  const entries: ScryfallCacheEntry[] = (json.data || []).slice(0, 12).map(parseScryfallCardToCache);
  if (entries.length > 0) await db.scryfallCache.bulkPut(entries);
  return entries;
}

export async function fetchCardPrintings(cardName: string): Promise<CardPrintingOption[]> {
  const clean = (cardName.split('//').at(0) || cardName).trim();
  const q = encodeURIComponent(`!"${clean}" unique:prints`);
  const res = await sfFetch(`/cards/search?order=released&q=${q}`);
  if (!res.ok) return [];
  const json = await res.json();
  return (json.data || []).map((c: any) => {
    const p = parseScryfallCardToCache(c);
    return {
      scryfallId: c.id,
      setCode: p.setCode,
      setName: p.setName,
      collectorNumber: p.collectorNumber,
      imageNormal: p.imageNormal,
      prices: { gbp: p.priceGbp, eur: p.priceEur, usd: p.priceUsd },
      foilPrices: { gbp: p.priceFoilGbp, eur: p.priceFoilEur, usd: p.priceFoilUsd },
    };
  });
}
