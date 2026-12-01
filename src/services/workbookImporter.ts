import Papa from 'papaparse';
import { db, type InventoryCard, type CardRole } from '../db/ledgerDb';
import { hydrateCardsFromScryfall, classifyRole } from './scryfallService';

const VALID_ROLES = new Set<CardRole>([
  'Commander', 'Lands', 'Ramp', 'Card Draw', 'Removal', 'Protection',
  'Tokens', 'Anthem & Pump', 'Tutor', 'Recursion', 'Copy', 'Lifegain', 'Other / Synergy'
]);

const BASIC_LANDS = new Set([
  'plains', 'island', 'swamp', 'mountain', 'forest', 'wastes',
  'snow-covered plains', 'snow-covered island', 'snow-covered swamp', 'snow-covered mountain', 'snow-covered forest'
]);

function normalizeRole(raw?: string): CardRole {
  if (!raw) return 'Other / Synergy';
  const clean = raw.trim();
  if (clean === 'Land') return 'Lands';
  if (clean === 'Draw') return 'Card Draw';
  if (clean === 'Anthem' || clean === 'Pump' || clean === 'Finisher' || clean === 'Counters') return 'Anthem & Pump';
  if (VALID_ROLES.has(clean as CardRole)) return clean as CardRole;
  return 'Other / Synergy';
}
export async function importArchidektToTarget(
  rawText: string,
  targetDeckName: string | null,
  isSandbox: boolean,
  ownerUsername: string,
  onProgress?: (msg: string) => void
): Promise<number> {
  const items: InventoryCard[] = [];
  const basicIndex = new Map<string, InventoryCard>();
  const namesToFetch: string[] = [];
  let commanderName = '';
  let slotCounter = 1;

  const pushCard = (name: string, qty: number, setCode: string, collectorNumber: string, foil: boolean, role: CardRole) => {
    const clean = (name.split('//').at(0) || name).trim().toLowerCase();
    if (BASIC_LANDS.has(clean)) {
      const key = `${clean}|${setCode.toLowerCase()}|${foil ? 'F' : 'N'}`;
      const existing = basicIndex.get(key);
      if (existing) { existing.qty = (existing.qty || 1) + qty; return; }
      const entry: InventoryCard = {
        ownerUsername, uid: `${ownerUsername}|${targetDeckName || 'SPARE'}|${Date.now()}|${slotCounter}`,
        name, qty, setCode, collectorNumber, foil, role: 'Lands', assignedDeck: targetDeckName, slot: targetDeckName ? slotCounter : undefined
      };
      basicIndex.set(key, entry);
      items.push(entry);
      slotCounter++;
      return;
    }
    for (let q = 0; q < qty; q++) {
      items.push({
        ownerUsername, uid: `${ownerUsername}|${targetDeckName || 'SPARE'}|${Date.now()}|${slotCounter}`,
        name, qty: 1, setCode, collectorNumber, foil, role, assignedDeck: targetDeckName, slot: targetDeckName ? slotCounter : undefined
      });
      slotCounter++;
    }
  };
  const parsed = Papa.parse<Record<string, string>>(rawText, { header: true, skipEmptyLines: true });
  const hasArchidektHeaders = parsed.meta.fields && parsed.meta.fields.includes('Name');

  if (hasArchidektHeaders) {
    for (const row of parsed.data) {
      const name = (row.Name || '').trim();
      if (!name) continue;
      const qty = Math.max(1, parseInt(row.Quantity || '1', 10) || 1);
      const role = normalizeRole((row.Category || row.Categories || '').split(',').at(0) || '');
      if (role === 'Commander') commanderName = name;
      const foil = (row.Foil || '').toLowerCase() === 'foil' || (row.Foil || '').toLowerCase() === 'true';
      pushCard(name, qty, (row['Edition code'] || '').trim(), (row['Collector number'] || '').trim(), foil, role);
      namesToFetch.push(name);
    }
  } else {
    for (const line of rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
      const match = line.match(/^(\d+)x?\s+([^(|\[\n]+)(?:\(([^)]+)\)\s*([^\s\[]+))?(?:.*\[([^\]]+)\])?/i);
      if (!match) continue;
      const qty = Math.max(1, parseInt(match.at(1) || '1', 10));
      const name = (match.at(2) || '').trim();
      const role = normalizeRole((match.at(5) || '').replace(/\{top\}/i, '').trim());
      if (role === 'Commander') commanderName = name;
      pushCard(name, qty, (match.at(3) || '').trim(), (match.at(4) || '').trim(), line.includes('*F*'), role);
      namesToFetch.push(name);
    }
  }
  if (items.length === 0) return 0;
  await hydrateCardsFromScryfall(namesToFetch, onProgress);

  for (const item of items) {
    if (item.role === 'Other / Synergy') {
      const clean = (item.name.split('//').at(0) || item.name).trim().toLowerCase();
      const cached = await db.scryfallCache.get(clean);
      if (cached) item.role = classifyRole(cached.typeLine, cached.oracleText);
    }
  }

  if (targetDeckName) {
    const existing = await db.decks.where({ ownerUsername, name: targetDeckName }).first();
    if (!existing) {
      await db.decks.add({
        ownerUsername, name: targetDeckName, commanderName: commanderName || 'Commander',
        isSandbox, isPublic: true, createdAt: Date.now()
      });
    } else if (existing.id) {
      await db.decks.update(existing.id, { isSandbox, commanderName: commanderName || existing.commanderName });
    }
    await db.inventory.where({ ownerUsername, assignedDeck: targetDeckName }).delete();
  }

  await db.inventory.bulkAdd(items);
  return items.reduce((sum, i) => sum + Math.max(1, i.qty || 1), 0);
}