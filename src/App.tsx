import { useState, useMemo, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Upload, Sparkles, ShieldAlert, Lock, Globe, FolderPlus, ExternalLink, ShieldCheck, Trash2 } from 'lucide-react';
import { db, type ScryfallCacheEntry, type CardRole, type CurrencyCode, type DeckRecord, type SiteConfig, type InventoryCard } from './db/ledgerDb';
import { importArchidektToTarget } from './services/workbookImporter';
import { hydrateCardsFromScryfall, formatMoney, classifyRole } from './services/scryfallService';
import { simulateDeck } from './engine/deckSimulator';
import { CodexHeader, type HubTab } from './components/CodexHeader';
import { ScryfallSearchBox } from './components/ScryfallSearchBox';
import { BattlePlanSimulator } from './components/BattlePlanSimulator';
import { BattlementsArenaView } from './components/BattlementsArenaView';
import { CameraScannerModal } from './components/CameraScannerModal';
import { CardStackBoard } from './components/CardStackBoard';
import { KeepGatesView, MultiverseDispatchView, AccountView, CommunityBlueprintsView, KeepFooter } from './components/KeepFooterAndModals';
import { ArchmagesLibraryView } from './components/ArchmagesLibraryView';


const GUEST_USER = '__guest__';
const BASIC_LANDS = new Set([
  'plains', 'island', 'swamp', 'mountain', 'forest', 'wastes',
  'snow-covered plains', 'snow-covered island', 'snow-covered swamp', 'snow-covered mountain', 'snow-covered forest'
]);

const DEFAULT_SITE_CONFIG: SiteConfig = {
  id: 'main',
  cardmarketAffiliateTag: 'commanderskeep',
  tcgplayerAffiliateTag: 'https://tcgplayer.com',
  adBannerTitle: 'Upgrade Your Sleeves & Deck Boxes',
  adBannerBody: 'Protect your 100-card Commander decks with matte archival sleeves.',
  adBannerUrl: '',
  faqs: [
    { q: 'How do I import my existing Archidekt or Moxfield deck?', a: 'Upload your CSV file or paste raw CSV / decklist text directly in the Arcane War Room, Proving Grounds, or Quartermaster Inventory.' },
    { q: 'How are UK (£) prices calculated?', a: 'Live Cardmarket EUR prices are converted at 0.85 GBP/EUR alongside live TCGplayer USD market values.' }
  ]
};
export default function App() {
  const [currentUser, setCurrentUser] = useState<string | null>(() => localStorage.getItem('codex_user'));
  const activeOwner = currentUser || GUEST_USER;

  const [activeHub, setActiveHub] = useState<HubTab>(() => (sessionStorage.getItem('keep_hub') as HubTab) || 'home');
  const [currency, setCurrency] = useState<CurrencyCode>('GBP');
  const [selectedDeckName, setSelectedDeckName] = useState<string>(() => sessionStorage.getItem('keep_deck') || '');
    const [statusMsg, setStatusMsg] = useState<string>('');
  const [duplicateAlert, setDuplicateAlert] = useState<string>('');
  const [undoStack, setUndoStack] = useState<Array<{ card: InventoryCard; addedName: string }>>([]);

  const handleUndoCommit = async () => {
    const entry = undoStack[undoStack.length - 1];
    if (!entry || entry.card.id == null) return;
    setUndoStack((s) => s.slice(0, -1));
    await db.inventory.put(entry.card);
    setStatusMsg(`Undid ${entry.addedName} — restored ${entry.card.name} to Slot #${entry.card.slot}`);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && undoStack.length > 0) {
        e.preventDefault();
        handleUndoCommit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undoStack]);

  const [quickSearchQuery, setQuickSearchQuery] = useState('');
  const [gatesCard, setGatesCard] = useState<ScryfallCacheEntry | null>(null);
  const [showNewDeckModal, setShowNewDeckModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);

  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [authUsername, setAuthUsername] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');

  const [newDeckTitle, setNewDeckTitle] = useState('');
  const [newDeckFolder, setNewDeckFolder] = useState('');
  const [newDeckIsSandbox, setNewDeckIsSandbox] = useState(false);
  const [importTargetMode, setImportTargetMode] = useState<'deck' | 'sandbox' | 'spares'>('deck');
   const [pasteText, setPasteText] = useState('');

  useEffect(() => { sessionStorage.setItem('keep_hub', activeHub); }, [activeHub]);
  useEffect(() => { sessionStorage.setItem('keep_deck', selectedDeckName); }, [selectedDeckName]);

  useEffect(() => {
    if (!currentUser && !sessionStorage.getItem('keep_guest_active')) {
      db.decks.where('ownerUsername').equals(GUEST_USER).delete();
      db.inventory.where('ownerUsername').equals(GUEST_USER).delete();
    }
    sessionStorage.setItem('keep_guest_active', '1');
    const handleCloseSite = () => {
      if (!localStorage.getItem('codex_user')) {
        db.decks.where('ownerUsername').equals(GUEST_USER).delete();
        db.inventory.where('ownerUsername').equals(GUEST_USER).delete();
      }
    };
    window.addEventListener('beforeunload', handleCloseSite);
    return () => window.removeEventListener('beforeunload', handleCloseSite);
  }, [currentUser]);

  const userAccount = useLiveQuery(() => (currentUser ? db.users.get(currentUser) : undefined), [currentUser]);
  const isAdmin = Boolean(userAccount?.isAdmin);
  const allUsers = useLiveQuery(() => db.users.toArray(), []) || [];
  const decks = useLiveQuery(() => (isAdmin ? db.decks.toArray() : db.decks.where('ownerUsername').equals(activeOwner).toArray()), [activeOwner, isAdmin]) || [];
  const publicDecks = useLiveQuery(() => db.decks.filter((d) => d.isPublic !== false && !d.isSandbox).toArray(), []) || [];
  const allInventory = useLiveQuery(() => (isAdmin ? db.inventory.toArray() : db.inventory.where('ownerUsername').equals(activeOwner).toArray()), [activeOwner, isAdmin]) || [];
  const cacheRows = useLiveQuery(() => db.scryfallCache.toArray(), []) || [];
  const siteConfig = useLiveQuery(() => db.siteConfig.get('main'), []) || DEFAULT_SITE_CONFIG;
  const cacheMap = useMemo(() => {
    const map = new Map<string, ScryfallCacheEntry>();
    for (const entry of cacheRows) map.set(entry.name, entry);
    return map;
  }, [cacheRows]);

  const visibleDecks = useMemo(() => decks.filter((d) => (activeHub === 'sandbox' ? d.isSandbox : !d.isSandbox)), [decks, activeHub]);
  const activeDeck = visibleDecks.find((d) => d.name === selectedDeckName) || visibleDecks.at(0);
   const activeDeckCards = useMemo(
    () => (activeDeck ? allInventory.filter((c) => c.assignedDeck === activeDeck.name).sort((a, b) => (a.slot || 0) - (b.slot || 0)) : []),
    [allInventory, activeDeck]
  );
  useEffect(() => {
    const missing = activeDeckCards.map((c) => c.name).filter((n) => !cacheMap.has((n.split('//').at(0) || n).trim().toLowerCase()));
    if (missing.length > 0) hydrateCardsFromScryfall(missing).catch(() => {});
  }, [activeDeckCards, cacheMap]);
  const sim = useMemo(() => simulateDeck(activeDeckCards, allInventory, cacheMap), [activeDeckCards, allInventory, cacheMap]);

  const flashStatus = (msg: string) => { setStatusMsg(msg); setTimeout(() => setStatusMsg(''), 3500); };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const cleanUser = authUsername.trim().toLowerCase();
    if (cleanUser.length < 3 || authPassword.length < 4) { setAuthError('Username 3+ chars and password 4+ chars required.'); return; }
    if (authMode === 'register') {
      if (await db.users.get(cleanUser)) { setAuthError('Username already taken.'); return; }
      const adminFlag = cleanUser === 'thomas' || cleanUser === 'admin' || cleanUser.startsWith('tester');
      await db.users.add({ username: cleanUser, passwordHash: btoa(authPassword), isAdmin: adminFlag, createdAt: Date.now() });
      await db.decks.where('ownerUsername').equals(GUEST_USER).modify({ ownerUsername: cleanUser });
      await db.inventory.where('ownerUsername').equals(GUEST_USER).modify({ ownerUsername: cleanUser });
    } else {
      const account = await db.users.get(cleanUser);
      if (!account || account.passwordHash !== btoa(authPassword)) { setAuthError('Invalid username or password.'); return; }
    }
    localStorage.setItem('codex_user', cleanUser);
    setCurrentUser(cleanUser);
    setShowAuthModal(false);
    setAuthUsername('');
    setAuthPassword('');
    flashStatus(`Welcome Commander ${cleanUser} — your Keep is saved!`);
  };

  const handleAddCardToDeck = async (entry: ScryfallCacheEntry, autoRole: CardRole, foil: boolean) => {
    if (!activeDeck) return;
    const clean = (entry.displayName.split('//').at(0) || entry.displayName).trim().toLowerCase();
    const existing = activeDeckCards.find((c) => (c.name.split('//').at(0) || c.name).trim().toLowerCase() === clean);
    if (existing && !BASIC_LANDS.has(clean)) {
      setDuplicateAlert(`Singleton Rule: You already have "${entry.displayName}" in ${activeDeck.name} (Slot #${existing.slot}).`);
      setTimeout(() => setDuplicateAlert(''), 4500);
      return;
    }
    if (existing && BASIC_LANDS.has(clean) && existing.id) {
      await db.inventory.update(existing.id, { qty: (existing.qty || 1) + 1 });
      flashStatus(`Increased ${entry.displayName} count to ${(existing.qty || 1) + 1}`);
      return;
    }
    const nextSlot = activeDeckCards.length + 1;
    await db.inventory.add({ ownerUsername: activeOwner, uid: `${activeOwner}|${activeDeck.name}|${Date.now()}|${nextSlot}`, name: entry.displayName, qty: 1, setCode: entry.setCode, setName: entry.setName, collectorNumber: entry.collectorNumber, foil, role: autoRole, assignedDeck: activeDeck.name, slot: nextSlot });
    flashStatus(`Added ${entry.displayName} (${entry.setCode}) to ${activeDeck.name}`);
  };

  const canAddDeck = (toSandbox: boolean) => {
    if (userAccount?.isPatron || isAdmin) return true;
    const count = decks.filter((d) => (toSandbox ? d.isSandbox : !d.isSandbox)).length;
    const limit = toSandbox ? 2 : 3;
    if (count >= limit) {
      setDuplicateAlert(`Free Tier Limit: Up to ${limit} ${toSandbox ? 'Proving Grounds' : 'Arcane War Room'} decks. Upgrade to Guild Patron in Manage Account for unlimited slots!`);
      return false;
    }
    return true;
  };

  const handleImportContent = async (rawContent: string, titleInput: string | null, toSandbox: boolean) => {
    const clean = rawContent.trim();
    if (!clean) return;
    if (titleInput !== null && !canAddDeck(toSandbox)) return;
    const title = titleInput === null ? null : titleInput.trim() || 'Imported Deck';
    setStatusMsg(`Importing ${title || 'Spares'} & syncing Scryfall...`);

    const count = await importArchidektToTarget(clean, title, toSandbox, activeOwner, setStatusMsg);
    if (count > 0) {
      if (title) { setSelectedDeckName(title); setActiveHub(toSandbox ? 'sandbox' : 'decks'); }
      flashStatus(`Imported ${count} cards${title ? ` into "${title}"` : ' into Spares'}!`);
    } else {
      flashStatus('No valid cards found.');
    }
  };
   const handleCloneDeck = async (sourceDeck: DeckRecord, toSandbox: boolean) => {
    if (!canAddDeck(toSandbox)) return;
    const cloneTitle = `${sourceDeck.name} (Clone)`;
    await db.decks.add({ ownerUsername: activeOwner, name: cloneTitle, commanderName: sourceDeck.commanderName, isSandbox: toSandbox, isPublic: true, createdAt: Date.now() });
    const srcCards = await db.inventory.where({ ownerUsername: sourceDeck.ownerUsername, assignedDeck: sourceDeck.name }).toArray();
    for (const c of srcCards) {
      await db.inventory.add({ ...c, id: undefined, ownerUsername: activeOwner, assignedDeck: cloneTitle, uid: `${activeOwner}|${cloneTitle}|${Date.now()}|${c.slot}` });
    }
    setSelectedDeckName(cloneTitle);
    setActiveHub(toSandbox ? 'sandbox' : 'decks');
    flashStatus(`Cloned "${sourceDeck.name}"!`);
  };

  const manualRequisitions = useLiveQuery(() => db.studyBookmarks.where('ownerUsername').equals(activeOwner).filter((b) => b.folder === '__REQUISITION__').toArray(), [activeOwner]) || [];

  const allShoppingItems = useMemo(() => {
    const rate = currency === 'GBP' ? 1 : currency === 'EUR' ? 1 / 0.85 : 1.27;
    const list: { deck: string; cut: string; add: string; cost: number; reqId?: number }[] = [];
    for (const d of decks) {
      const dSim = simulateDeck(allInventory.filter((c) => c.assignedDeck === d.name), allInventory, cacheMap);
      for (const item of dSim.shoppingList) list.push({ deck: d.name, cut: item.cut, add: item.add, cost: item.costGbp * rate });
    }
    for (const r of manualRequisitions) {
      const cleanName = r.cardName.replace(/\s*\[Foil\]$/i, '').trim();
      const meta = cacheMap.get((cleanName.split('//').at(0) || cleanName).trim().toLowerCase());
      const gbp = meta?.priceGbp || 0;
      list.push({ deck: `Library Wish (${(r.setCode || 'ANY').toUpperCase()})`, cut: r.typeLine || 'Direct Addition', add: r.cardName, cost: gbp * rate, reqId: r.id });
    }
    return list;
  }, [decks, allInventory, manualRequisitions, cacheMap, currency]);


  const totalShoppingCost = allShoppingItems.reduce((sum, i) => sum + i.cost, 0);
  const spareCards = allInventory.filter((c) => c.assignedDeck === null);
  const invFolders = Array.from(new Set(allInventory.map((c) => c.folder).filter(Boolean))) as string[];

  const quickAddSlot = activeDeck ? (
    <div className="leather-panel rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
      <span className="font-codex text-xs font-bold text-[#F5C767] shrink-0">Quick-Add to {activeDeck.name}:</span>
      <div className="flex-1 min-w-[260px]">
        <ScryfallSearchBox placeholder="Type card name, press ↓ / Enter to add immediately (or pick edition & Foil)..." currency={currency} onSelectCard={handleAddCardToDeck} />
      </div>
    </div>
  ) : null;

  return (
    <div className="min-h-screen text-[#F3EAD8] pb-12">
      <CodexHeader currentUser={currentUser} userAccount={userAccount} onOpenAuthModal={() => setShowAuthModal(true)} onSignOut={() => { localStorage.removeItem('codex_user'); setCurrentUser(null); setActiveHub('home'); }} activeHub={activeHub} onSelectHub={setActiveHub} currency={currency} onChangeCurrency={setCurrency} quickSearchQuery={quickSearchQuery} onQuickSearchChange={setQuickSearchQuery} onQuickSearchSubmit={() => setActiveHub('library')} onOpenCameraScanner={() => setShowCameraModal(true)} onOpenNewDeck={() => { setNewDeckIsSandbox(activeHub === 'sandbox'); setShowNewDeckModal(true); }} onOpenImport={() => setShowImportModal(true)} decks={decks} activeDeckName={activeDeck?.name} onSelectDeck={setSelectedDeckName} onDeleteDeck={async (name) => { await db.decks.where({ ownerUsername: activeOwner, name }).delete(); await db.inventory.where({ ownerUsername: activeOwner, assignedDeck: name }).delete(); setSelectedDeckName(''); }} spareCount={spareCards.length} shoppingTotal={totalShoppingCost} />

      {isAdmin && (
        <div className="max-w-full mx-auto px-3 pt-2">
          <div className="bg-[#23192D] border border-[#B784F5]/60 text-[#E5C7FF] text-[11px] px-3 py-1.5 rounded-lg flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-semibold"><ShieldCheck className="w-3.5 h-3.5 text-[#F5C767]" /> Admin Stress-Test Mode Active — Full access to all chambers, public/test decks &amp; Admin Console.</span>
          </div>
        </div>
      )}

      {duplicateAlert && (
        <div className="max-w-full mx-auto px-3 pt-2">
          <div className="bg-rose-950 border border-rose-500 text-rose-100 text-xs px-4 py-2 rounded-xl flex items-center justify-between shadow-xl">
            <span className="flex items-center gap-2 font-semibold"><ShieldAlert className="w-4 h-4 text-rose-400" /> {duplicateAlert}</span>
            <button type="button" onClick={() => setDuplicateAlert('')} className="text-rose-300 underline text-[11px] cursor-pointer">Dismiss</button>
          </div>
        </div>
      )}

      {statusMsg && (
        <div className="max-w-full mx-auto px-3 pt-2">
          <div className="bg-[#1E3A2F] border border-[#4CA67A] text-[#C8E6D4] text-xs px-4 py-2 rounded-xl flex items-center gap-2 shadow-lg"><Sparkles className="w-4 h-4 text-[#F5C767]" /> {statusMsg}</div>
        </div>
      )}
      <main className="max-w-full mx-auto px-3 sm:px-5 pt-4 space-y-4">
              {activeHub === 'home' && <KeepGatesView onSelectHub={setActiveHub} currency={currency} allInventoryCount={allInventory.length} decksCount={decks.filter((d) => !d.isSandbox).length} shoppingTotal={totalShoppingCost} onQuickLookup={setGatesCard} gatesCard={gatesCard} />}
        {activeHub === 'dispatch' && <MultiverseDispatchView />}
        {activeHub === 'arena' && <BattlementsArenaView decks={decks} allInventory={allInventory} cacheMap={cacheMap} isPatron={Boolean(userAccount?.isPatron || isAdmin)} onOpenAccount={() => setActiveHub('account')} />}

        {(activeHub === 'decks' || activeHub === 'sandbox') && (
          visibleDecks.length === 0 ? (
            <div className="max-w-3xl mx-auto mt-6 p-6 leather-panel rounded-2xl space-y-4">
              <div className="text-center space-y-1.5">
                <h2 className="font-codex text-xl font-bold text-[#F5C767]">{activeHub === 'sandbox' ? 'The Proving Grounds' : 'Arcane War Room'}</h2>
                <p className="text-xs text-[#B5A692]">Summon a Commander, upload a CSV/TXT file, or paste raw CSV / standard decklist text below.</p>
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                <button type="button" onClick={() => { setNewDeckIsSandbox(activeHub === 'sandbox'); setShowNewDeckModal(true); }} className="arcane-btn text-xs px-4 py-2 rounded-xl inline-flex items-center gap-1.5 cursor-pointer"><Plus className="w-4 h-4" /> Create New Deck</button>
                <label className="bg-[#14100E] hover:bg-[#1E1712] border border-[#B5945B] text-[#F5C767] text-xs px-4 py-2 rounded-xl inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                  <Upload className="w-4 h-4" /> Upload CSV / TXT File
                  <input type="file" accept=".csv,.txt" onChange={async (e) => { const f = e.target.files?.item(0); if (f) await handleImportContent(await f.text(), f.name.replace(/\.[^.]+$/, ''), activeHub === 'sandbox'); }} className="hidden" />
                </label>
              </div>
              <div className="pt-3 border-t border-[#7C643E]/40 space-y-2">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input type="text" value={newDeckTitle} onChange={(e) => setNewDeckTitle(e.target.value)} placeholder="Deck Title (e.g. Thorin, King of Durin's Folk)..." className="flex-1 bg-[#14100E] border border-[#4A3828] rounded-xl px-3 py-2 text-xs text-[#F3EAD8] outline-none" />
                  <button type="button" onClick={async () => { await handleImportContent(pasteText, newDeckTitle, activeHub === 'sandbox'); setPasteText(''); setNewDeckTitle(''); }} className="arcane-btn text-xs px-4 py-2 rounded-xl font-bold cursor-pointer shrink-0">Import Pasted CSV / Text</button>
                </div>
                <textarea rows={4} value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder="Paste raw CSV rows or standard decklist text here (e.g. 1x Sol Ring (cmm) 217 [Ramp])..." className="w-full bg-[#14100E] border border-[#4A3828] rounded-xl p-2.5 text-xs text-[#F3EAD8] outline-none font-mono" />
              </div>
            </div>
          ) : (
            <>
                          <div className="leather-panel rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={activeDeck?.name || ''}
                    onChange={(e) => setSelectedDeckName(e.target.value)}
                    aria-label={activeHub === 'sandbox' ? 'Select Proving Grounds Deck' : 'Select War Room Deck'}
                    className="bg-[#14100E] border border-[#B5945B]/70 rounded-lg px-2.5 py-1 font-codex text-sm font-bold text-[#F5C767] outline-none cursor-pointer"
                  >
                    {visibleDecks.map((d) => (
                      <option key={d.name} value={d.name}>{d.name}</option>
                    ))}
                  </select>
                  {activeDeck?.id && (
                    <>
                      <button type="button" onClick={() => db.decks.update(activeDeck.id!, { isPublic: activeDeck.isPublic === false })} className="px-2 py-0.5 rounded bg-[#14100E] border border-[#4A3828] text-[11px] flex items-center gap-1 cursor-pointer">
                        {activeDeck.isPublic === false ? <><Lock className="w-3 h-3 text-amber-400" /> Private</> : <><Globe className="w-3 h-3 text-[#68B684]" /> Public</>}
                      </button>
                                        <button type="button" onClick={() => { const f = prompt('Folder name:', activeDeck.folder || ''); if (f !== null) db.decks.update(activeDeck.id!, { folder: f.trim() || undefined }); }} className="px-2 py-0.5 rounded bg-[#14100E] border border-[#4A3828] text-[11px] flex items-center gap-1 cursor-pointer">
                        <FolderPlus className="w-3 h-3 text-[#B5945B]" /> {activeDeck.folder || 'Set Folder'}
                      </button>
                                          {activeDeck.isSandbox && (
                        <button type="button" onClick={async () => { if (!canAddDeck(false)) return; await db.decks.update(activeDeck.id!, { isSandbox: false }); setActiveHub('decks'); flashStatus(`Promoted "${activeDeck.name}" to Arcane War Room!`); }} className="px-2.5 py-0.5 rounded bg-[#1E3A2F] border border-[#4CA67A]/60 text-[#8EE4B5] text-[11px] font-semibold cursor-pointer">
                          Promote to War Room →
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          if (!confirm(`Delete "${activeDeck.name}" and remove all its cards from this deck?`)) return;
                          await db.decks.where({ ownerUsername: activeOwner, name: activeDeck.name }).delete();
                          await db.inventory.where({ ownerUsername: activeOwner, assignedDeck: activeDeck.name }).delete();
                          setSelectedDeckName('');
                          flashStatus(`Deleted "${activeDeck.name}".`);
                        }}
                        className="px-2 py-0.5 rounded bg-rose-950/80 border border-rose-500/50 text-rose-300 hover:text-white text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" /> Delete Deck
                      </button>
                    </>
                  )}
                </div>
                                               <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => { setImportTargetMode(activeHub === 'sandbox' ? 'sandbox' : 'deck'); setShowImportModal(true); }} className="bg-[#14100E] hover:bg-[#1E1712] border border-[#7C643E] text-[#F3EAD8] text-[11px] px-2.5 py-1 rounded-lg inline-flex items-center gap-1.5 cursor-pointer font-semibold">

                    Paste Raw CSV / Text
                  </button>

                  <label className="bg-[#14100E] hover:bg-[#1E1712] border border-[#7C643E] text-[#F5C767] text-[11px] px-2.5 py-1 rounded-lg inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                    <Upload className="w-3.5 h-3.5" /> Upload CSV File
                    <input type="file" accept=".csv,.txt" onChange={async (e) => { const f = e.target.files?.item(0); if (f) await handleImportContent(await f.text(), f.name.replace(/\.[^.]+$/, ''), activeHub === 'sandbox'); }} className="hidden" />
                  </label>
                </div>
              </div>

                           <BattlePlanSimulator
                deckCards={activeDeckCards}
                allInventory={allInventory}
                cacheMap={cacheMap}
                sim={sim}
                currency={currency}
                middleSlot={quickAddSlot}
                               lastUndoName={undoStack[undoStack.length - 1]?.addedName}
                onUndoCommit={undoStack.length > 0 ? handleUndoCommit : undefined}
                onSwapCard={async (id, target) => {
                  if (!id) return;
                  const clean = target.trim();
                  if (!clean) { await db.inventory.update(id, { plannedUpgrade: undefined }); return; }
                  await hydrateCardsFromScryfall([clean]);
                  await db.inventory.update(id, { plannedUpgrade: { targetName: clean } });
                }}
                onAddCandidate={async (id, cand) => {
                  if (!id) return;
                  const card = await db.inventory.get(id);
                  const list = Array.from(new Set([...(card?.candidateUpgrades || []), cand]));
                  await db.inventory.update(id, { candidateUpgrades: list });
                }}
                               onCommitToDeck={async (id, newName) => {
                  if (!id) return;
                  const oldCard = await db.inventory.get(id);
                  if (!oldCard) return;
                  await hydrateCardsFromScryfall([newName]);
                  const meta = await db.scryfallCache.get((newName.split('//').at(0) || newName).trim().toLowerCase());
                  const finalName = meta?.displayName || newName.trim();
                  const isBasic = (meta?.typeLine || '').toLowerCase().includes('basic land');
                                   if (!isBasic && oldCard.assignedDeck) {
                    const dup = await db.inventory.where('assignedDeck').equals(oldCard.assignedDeck).filter((r) => r.id !== id && r.name.toLowerCase() === finalName.toLowerCase()).first();
                    if (dup) {
                      await db.inventory.update(id, { plannedUpgrade: undefined });
                      flashStatus(`${finalName} is already in this deck (Singleton) — kept ${oldCard.name} so deck stays 100/100.`);
                      return;
                    }
                  }
                                    setUndoStack((prev) => [...prev.slice(-9), { card: { ...oldCard }, addedName: finalName }]);
                  const nextRole = oldCard.role === 'Commander'
                    ? 'Commander'
                    : meta ? classifyRole(meta.typeLine, meta.oracleText) : oldCard.role;
                  await db.inventory.update(id, {
                    name: finalName,
                    qty: 1,
                    scryfallId: undefined,
                    setCode: meta?.setCode,
                    setName: meta?.setName,
                    collectorNumber: meta?.collectorNumber,
                    foil: false,
                    role: nextRole,
                    customImageUrl: undefined,
                    customPrices: undefined,
                    plannedUpgrade: undefined,
                  });
                  flashStatus(`Cut ${oldCard.name} → Added ${finalName}!`);
                }}

                onGoToRequisitions={() => setActiveHub('shopping')}
              />


              <CardStackBoard cards={activeDeckCards} allInventory={allInventory} cacheMap={cacheMap} currency={currency} onSwapCard={async (id, target) => { if (!id) return; const clean = target.trim(); if (!clean) { await db.inventory.update(id, { plannedUpgrade: undefined }); return; } await hydrateCardsFromScryfall([clean]); await db.inventory.update(id, { plannedUpgrade: { targetName: clean } }); }} onChangePrinting={async (id, opt, foil) => { if (id) await db.inventory.update(id, { scryfallId: opt.scryfallId, setCode: opt.setCode, setName: opt.setName, collectorNumber: opt.collectorNumber, foil, customImageUrl: opt.imageNormal, customPrices: foil ? opt.foilPrices : opt.prices }); }} onRemoveCard={async (id) => { if (id) await db.inventory.delete(id); }} onUpdateQty={async (id, delta) => { if (!id) return; const c = await db.inventory.get(id); if (!c) return; const next = (c.qty || 1) + delta; if (next <= 0) await db.inventory.delete(id); else await db.inventory.update(id, { qty: next }); }} onToggleFoil={async (id) => { if (!id) return; const c = await db.inventory.get(id); if (c) await db.inventory.update(id, { foil: !c.foil }); }} />
            </>
          )
        )}
              {activeHub === 'library' && (
          <ArchmagesLibraryView
            activeOwner={activeOwner}
            allInventory={allInventory}
            decks={decks}
            activeDeckName={selectedDeckName}
            activeDeckCards={activeDeckCards}
            cacheMap={cacheMap}
            currency={currency}
            invFolders={invFolders}
            onImportContent={handleImportContent}
            onFlashStatus={flashStatus}
          />
        )}

        {activeHub === 'community' && <CommunityBlueprintsView publicDecks={publicDecks} onCloneDeck={handleCloneDeck} />}
                     {activeHub === 'account' && <AccountView currentUser={currentUser} userAccount={userAccount} allUsers={allUsers} publicDecks={publicDecks} myDecks={decks} onSaveProfile={async (avatarUrl, bio, displayName) => { if (currentUser) { await db.users.update(currentUser, { avatarUrl, bio, displayName }); flashStatus('Profile updated!'); } }} onChangePassword={async (curPw, newPw) => { if (!currentUser || !userAccount) return 'Not signed in.'; if (userAccount.passwordHash !== btoa(curPw)) return 'Current password is incorrect.'; if (newPw.length < 4) return 'New password must be 4+ characters.'; await db.users.update(currentUser, { passwordHash: btoa(newPw) }); return 'Password updated!'; }} onTogglePatron={async () => { if (currentUser && userAccount) { const next = !userAccount.isPatron; await db.users.update(currentUser, { isPatron: next }); flashStatus(next ? 'Guild Patron Activated — Ad-Free, Unlimited Slots & 4-Pod AI!' : 'Switched to Free Commander Tier.'); } }} onToggleFollow={async (target) => { if (!currentUser || !userAccount) return; const cur = userAccount.following || []; const next = cur.includes(target) ? cur.filter((x) => x !== target) : [...cur, target]; await db.users.update(currentUser, { following: next }); }} onCloneDeck={handleCloneDeck} onSelectDeckAndGo={(name, sb) => { setSelectedDeckName(name); setActiveHub(sb ? 'sandbox' : 'decks'); }} onOpenAuthModal={() => setShowAuthModal(true)} />}

        {activeHub === 'shopping' && (
          <div className="leather-panel rounded-2xl p-4 space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <h2 className="font-codex text-sm font-bold text-[#F3EAD8]">Quartermaster&apos;s Requisitions</h2>
              <span className="text-sm font-bold text-rose-400 codex-num">Total: {formatMoney(totalShoppingCost, currency)}</span>
            </div>
            {allShoppingItems.length === 0 ? (
              <p className="text-xs text-[#B5A692]">No unowned upgrades queued.</p>
            ) : (
              <div className="divide-y divide-[#B5945B]/20 text-xs">
                {allShoppingItems.map((item, idx) => (
                  <div key={idx} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span><strong className="text-[#F5C767]">[{item.deck}]</strong> {item.add} <span className="text-[#B5A692]">(replaces {item.cut})</span></span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-rose-400 codex-num">{formatMoney(item.cost, currency)}</span>
                      <a href={`https://cardmarket.com{encodeURIComponent(item.add)}&utm_source=${encodeURIComponent(siteConfig.cardmarketAffiliateTag)}`} target="_blank" rel="noreferrer" className="px-2 py-0.5 rounded bg-[#1E3A2F] text-[#8EE4B5] border border-[#4CA67A]/50 text-[10px] inline-flex items-center gap-1">Cardmarket <ExternalLink className="w-2.5 h-2.5" /></a>
                      <a href={`${siteConfig.tcgplayerAffiliateTag}${encodeURIComponent(item.add)}`} target="_blank" rel="noreferrer" className="px-2 py-0.5 rounded bg-[#241B17] text-[#F5C767] border border-[#7C643E] text-[10px] inline-flex items-center gap-1">TCGplayer <ExternalLink className="w-2.5 h-2.5" /></a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
      {showAuthModal && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleAuthSubmit} className="leather-panel rounded-2xl max-w-md w-full p-6 space-y-4">
                       <h2 className="font-codex text-base font-bold text-[#F5C767]">{authMode === 'register' ? 'Claim Your Spire Account' : "Enter Commander's Spire"}</h2>
            <p className="text-[11px] text-[#B5A692]">Tip: Registering with <strong className="text-[#F5C767]">thomas</strong>, <strong className="text-[#F5C767]">admin</strong>, or <strong className="text-[#F5C767]">tester...</strong> unlocks full Admin Stress-Test Mode.</p>
            <div className="flex gap-2 text-xs">
              <button type="button" onClick={() => setAuthMode('register')} className={`flex-1 py-1.5 rounded-lg font-bold cursor-pointer ${authMode === 'register' ? 'arcane-active' : 'bg-[#14100E] text-[#B5A692]'}`}>Create Account</button>
              <button type="button" onClick={() => setAuthMode('login')} className={`flex-1 py-1.5 rounded-lg font-bold cursor-pointer ${authMode === 'login' ? 'arcane-active' : 'bg-[#14100E] text-[#B5A692]'}`}>Sign In</button>
            </div>
            <input type="text" value={authUsername} onChange={(e) => setAuthUsername(e.target.value)} placeholder="Username (min 3 chars)..." className="w-full bg-[#14100E] border border-[#4A3828] rounded-xl px-3.5 py-2 text-xs text-[#F3EAD8] outline-none" />
            <input type="password" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} placeholder="Password (min 4 chars)..." className="w-full bg-[#14100E] border border-[#4A3828] rounded-xl px-3.5 py-2 text-xs text-[#F3EAD8] outline-none" />
            {authError && <div className="text-xs text-rose-400">{authError}</div>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAuthModal(false)} className="px-3.5 py-1.5 rounded-lg text-xs bg-[#14100E] text-[#B5A692]">Cancel</button>
              <button type="submit" className="arcane-btn px-4 py-1.5 rounded-lg text-xs cursor-pointer">{authMode === 'register' ? 'Register & Save' : 'Sign In'}</button>
            </div>
          </form>
        </div>
      )}

      {showNewDeckModal && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <div className="leather-panel rounded-2xl max-w-2xl w-full p-5 space-y-4">
            <h2 className="font-codex text-base font-bold text-[#F5C767]">Inscribe New {newDeckIsSandbox ? 'Proving Grounds Brew' : 'War-Room Deck'}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input type="text" value={newDeckTitle} onChange={(e) => setNewDeckTitle(e.target.value)} placeholder="Deck Title (defaults to Commander)..." className="bg-[#14100E] border border-[#4A3828] rounded-xl px-3.5 py-2 text-xs text-[#F3EAD8] outline-none" />
              <input type="text" value={newDeckFolder} onChange={(e) => setNewDeckFolder(e.target.value)} placeholder="Folder (optional, e.g. Bracket 3)..." className="bg-[#14100E] border border-[#4A3828] rounded-xl px-3.5 py-2 text-xs text-[#F3EAD8] outline-none" />
            </div>
                      <ScryfallSearchBox placeholder="Search Scryfall for your Commander (type & press ↓ / Enter)..." commandersOnly={true} currency={currency} onSelectCard={async (entry, _r, foil) => {
              if (!canAddDeck(newDeckIsSandbox)) return;
              const title = newDeckTitle.trim() || entry.displayName;
              await db.decks.add({ ownerUsername: activeOwner, name: title, commanderName: entry.displayName, isSandbox: newDeckIsSandbox, isPublic: true, folder: newDeckFolder.trim() || undefined, createdAt: Date.now() });
              await db.inventory.add({ ownerUsername: activeOwner, uid: `${activeOwner}|${title}|${Date.now()}|1`, name: entry.displayName, qty: 1, setCode: entry.setCode, setName: entry.setName, collectorNumber: entry.collectorNumber, foil, role: 'Commander', assignedDeck: title, slot: 1 });
              setSelectedDeckName(title); setActiveHub(newDeckIsSandbox ? 'sandbox' : 'decks'); setShowNewDeckModal(false); setNewDeckTitle(''); setNewDeckFolder(''); flashStatus(`Inscribed "${title}"!`);
            }} />
            <div className="flex justify-end"><button type="button" onClick={() => setShowNewDeckModal(false)} className="px-3.5 py-1.5 rounded-lg text-xs bg-[#14100E] text-[#B5A692] cursor-pointer">Close</button></div>
          </div>
        </div>
      )}

      {showImportModal && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <div className="leather-panel rounded-2xl max-w-lg w-full p-5 space-y-4">
            <h2 className="font-codex text-base font-bold text-[#F5C767]">1-Click CSV / Decklist Transfer</h2>
            <div className="flex gap-2 text-xs">
              {(['deck', 'sandbox', 'spares'] as const).map((m) => (
                <button key={m} type="button" onClick={() => setImportTargetMode(m)} className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${importTargetMode === m ? 'arcane-active' : 'bg-[#14100E] text-[#B5A692]'}`}>
                  {m === 'deck' ? 'Arcane War Room' : m === 'sandbox' ? 'Proving Grounds' : 'Inventory Spares'}
                </button>
              ))}
            </div>
            {importTargetMode !== 'spares' && <input type="text" value={newDeckTitle} onChange={(e) => setNewDeckTitle(e.target.value)} placeholder="Deck Title..." className="w-full bg-[#14100E] border border-[#4A3828] rounded-xl px-3 py-2 text-xs text-[#F3EAD8] outline-none" />}
            <label className="w-full cursor-pointer bg-[#14100E] hover:bg-[#1F1813] border border-dashed border-[#7C643E] rounded-xl p-4 flex flex-col items-center gap-1 text-xs">
              <Upload className="w-5 h-5 text-[#F5C767]" />
              <span className="font-semibold">Select Archidekt / Moxfield / ManaBox CSV</span>
              <input type="file" accept=".csv,.txt" onChange={async (e) => { const f = e.target.files?.item(0); if (f) { await handleImportContent(await f.text(), importTargetMode === 'spares' ? null : newDeckTitle.trim() || f.name.replace(/\.[^.]+$/, ''), importTargetMode === 'sandbox'); setShowImportModal(false); } }} className="hidden" />
            </label>
            <textarea rows={3} value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder="Or paste raw CSV or decklist text (1x Sol Ring)..." className="w-full bg-[#14100E] border border-[#4A3828] rounded-xl p-2.5 text-xs text-[#F3EAD8] outline-none font-mono" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowImportModal(false)} className="px-3.5 py-1.5 rounded-lg text-xs bg-[#14100E] text-[#B5A692]">Cancel</button>
              <button type="button" onClick={async () => { await handleImportContent(pasteText, importTargetMode === 'spares' ? null : newDeckTitle, importTargetMode === 'sandbox'); setPasteText(''); setNewDeckTitle(''); setShowImportModal(false); }} className="arcane-btn px-4 py-1.5 rounded-lg text-xs cursor-pointer">Import Pasted Text</button>
            </div>
          </div>
        </div>
      )}

       <CameraScannerModal
        isOpen={showCameraModal}
        onClose={() => setShowCameraModal(false)}
        currency={currency}
        decks={decks}
        activeDeckName={activeDeck?.name}
        onSaveScannedCard={async (entry, pr, isFoil, count, deckTarget) => {
          const role = classifyRole(entry.typeLine, entry.oracleText);
          await db.inventory.add({
            ownerUsername: activeOwner,
            uid: `${activeOwner}|scan|${Date.now()}`,
            name: entry.displayName,
            qty: count,
            scryfallId: pr?.scryfallId,
            setCode: pr?.setCode || entry.setCode,
            setName: pr?.setName || entry.setName,
            collectorNumber: pr?.collectorNumber || entry.collectorNumber,
            foil: isFoil,
            role,
            assignedDeck: deckTarget,
            customImageUrl: pr?.imageNormal,
            customPrices: pr ? (isFoil ? pr.foilPrices : pr.prices) : undefined,
          });
          flashStatus(`Registered ${count}x ${entry.displayName} into ${deckTarget || "The Archmage's Library"}!`);
        }}
      />


            <KeepFooter siteConfig={siteConfig} isAdmin={isAdmin} isPatron={Boolean(userAccount?.isPatron)} onSaveConfig={(cfg) => db.siteConfig.put(cfg)} onFlash={flashStatus} />
    </div>
  );
}
