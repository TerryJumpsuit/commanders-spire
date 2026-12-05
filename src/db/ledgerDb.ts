import Dexie, { type Table } from 'dexie';

export type CurrencyCode = 'GBP' | 'EUR' | 'USD';

export type CardRole =

  | 'Commander' | 'Lands' | 'Ramp' | 'Card Draw' | 'Removal'
  | 'Protection' | 'Tokens' | 'Anthem & Pump' | 'Tutor'
  | 'Recursion' | 'Copy' | 'Lifegain' | 'Other / Synergy';

export type MtgColor = 'White' | 'Blue' | 'Black' | 'Red' | 'Green' | 'Multicolor' | 'Colorless' | 'Land';

export interface UserAccount {
  username: string;
  displayName?: string;
  passwordHash: string;
  avatarUrl?: string;
  bio?: string;
  following?: string[];
  isAdmin?: boolean;
  isPatron?: boolean;
  createdAt: number;
}

export interface DeckRecord {
  id?: number;
  ownerUsername: string;
  name: string;
  commanderName: string;
  isSandbox: boolean;
  isPublic?: boolean;
  folder?: string;
  description?: string;
  category?: string;
  tags?: string[];
  views?: number;
  updatedAt?: number;
  createdAt: number;
}

export interface InventoryCard {
  id?: number;
  ownerUsername: string;
  uid: string;
  name: string;
  qty?: number;
  folder?: string;
  scryfallId?: string;
  setCode?: string;
  setName?: string;
  collectorNumber?: string;
  foil: boolean;
  role: CardRole;
  assignedDeck: string | null;
  slot?: number;
  customImageUrl?: string;
  customPrices?: { gbp: number; eur: number; usd: number };
  plannedUpgrade?: {
    targetName: string;
    manualCostGbp?: number;
    notes?: string;
  };
  candidateUpgrades?: string[];
}
export interface ScryfallCacheEntry {
  name: string;
  displayName: string;
  manaCost?: string;
  cmc: number;
  typeLine: string;
  color: MtgColor;
  colorIdentity: string[];
  producedMana: string[];
  setCode: string;
  setName: string;
  collectorNumber: string;
  priceGbp: number;
  priceFoilGbp: number;
  priceEur: number;
  priceFoilEur: number;
  priceUsd: number;
  priceFoilUsd: number;
  imageNormal: string;
  imageLarge?: string;
  imageSmall: string;
  power?: string;
  toughness?: string;
  oracleText: string;
  isGameChanger: boolean;
  updatedAt: number;
}

export interface StudyBookmark {
  id?: number;
  ownerUsername: string;
  folder: string;
  cardName: string;
  setCode?: string;
  color?: MtgColor;
  typeLine?: string;
  addedAt: number;
}

export interface SiteConfig {
  id: string;
  cardmarketAffiliateTag: string;
  tcgplayerAffiliateTag: string;
  adBannerTitle: string;
  adBannerBody: string;
  adBannerUrl: string;
  faqs: Array<{ q: string; a: string }>;
}

class LedgerDatabase extends Dexie {
  users!: Table<UserAccount, string>;
  decks!: Table<DeckRecord, number>;
  inventory!: Table<InventoryCard, number>;
  scryfallCache!: Table<ScryfallCacheEntry, string>;
  studyBookmarks!: Table<StudyBookmark, number>;
  siteConfig!: Table<SiteConfig, string>;

  constructor() {
    super('CommandersCodexDB_v4');
    this.version(2).stores({
      users: 'username',
      decks: '++id, ownerUsername, name, isSandbox, isPublic, folder',
      inventory: '++id, ownerUsername, uid, name, assignedDeck, slot, role, folder',
      scryfallCache: 'name, updatedAt',
      studyBookmarks: '++id, ownerUsername, folder, cardName',
      siteConfig: 'id'
    });
  }
}

export const db = new LedgerDatabase();
