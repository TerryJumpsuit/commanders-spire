import React, { useState, useEffect } from 'react';
import { Upload, Sparkles, Layers, Plus, Folder, Trash2, ShoppingBag } from 'lucide-react';
import { db, type InventoryCard, type ScryfallCacheEntry, type CurrencyCode, type CardRole, type DeckRecord } from '../db/ledgerDb';
import { formatMoney, fetchCardPrintings, type CardPrintingOption } from '../services/scryfallService';
import { ScryfallSearchBox } from './ScryfallSearchBox';
import { TactileCard } from './TactileCard';
import { getCardPrice } from './CardStackBoard';

interface Props {
  activeOwner: string;
  allInventory: InventoryCard[];
  decks: DeckRecord[];
  activeDeckName: string;
  activeDeckCards: InventoryCard[];
  cacheMap: Map<string, ScryfallCacheEntry>;
  currency: CurrencyCode;
  invFolders: string[];
  onImportContent: (raw: string, deckName: string | null, isSandbox: boolean) => Promise<void>;
  onFlashStatus: (msg: string) => void;
}
export const ArchmagesLibraryView: React.FC<Props> = ({
  activeOwner, allInventory, decks, activeDeckName, activeDeckCards, cacheMap, currency, invFolders, onImportContent, onFlashStatus
}) => {
  const [inspectedCard, setInspectedCard] = useState<ScryfallCacheEntry | null>(null);
  const [inspectedRole, setInspectedRole] = useState<CardRole>('Ramp');
  const [printings, setPrintings] = useState<CardPrintingOption[]>([]);
  const [selectedPrintIdx, setSelectedPrintIdx] = useState(0);
  const [isFoil, setIsFoil] = useState(false);
  const [addQty, setAddQty] = useState(1);
  const [targetDeck, setTargetDeck] = useState(activeDeckName || decks[0]?.name || '');
  const [simSlotId, setSimSlotId] = useState<number | undefined>(() => activeDeckCards[0]?.id);
  const [sparePasteText, setSparePasteText] = useState('');
  const [libraryFilter, setLibraryFilter] = useState('');
  const [libraryFolderFilter, setLibraryFolderFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'all' | 'spares' | 'assigned'>('all');

  useEffect(() => {
    if (!inspectedCard) { setPrintings([]); return; }
    let cancelled = false;
    fetchCardPrintings(inspectedCard.displayName).then((list) => {
      if (cancelled) return;
      setPrintings(list);
      const idx = list.findIndex((p) => p.setCode.toLowerCase() === inspectedCard.setCode.toLowerCase() && p.collectorNumber === inspectedCard.collectorNumber);
      setSelectedPrintIdx(idx >= 0 ? idx : 0);
    });
    return () => { cancelled = true; };
  }, [inspectedCard]);
  const activePrint = printings[selectedPrintIdx];
  const displaySetCode = (activePrint?.setCode || inspectedCard?.setCode || '').toUpperCase();
  const displaySetName = activePrint?.setName || inspectedCard?.setName || '';
  const displayCollector = activePrint?.collectorNumber || inspectedCard?.collectorNumber || '';
  const displayImage = activePrint?.imageNormal || inspectedCard?.imageNormal || '';
  const unitPrice = inspectedCard
    ? activePrint
      ? (isFoil ? activePrint.foilPrices[currency.toLowerCase() as 'gbp' | 'eur' | 'usd'] : activePrint.prices[currency.toLowerCase() as 'gbp' | 'eur' | 'usd']) || getCardPrice({ foil: isFoil } as InventoryCard, inspectedCard, currency)
      : getCardPrice({ foil: isFoil } as InventoryCard, inspectedCard, currency)
    : 0;

  const ownedMatches = inspectedCard ? allInventory.filter((c) => c.name.toLowerCase() === inspectedCard.displayName.toLowerCase()) : [];
  const totalOwnedQty = ownedMatches.reduce((s, c) => s + Math.max(1, c.qty || 1), 0);
  const spareOwnedQty = ownedMatches.filter((c) => !c.assignedDeck).reduce((s, c) => s + Math.max(1, c.qty || 1), 0);
  const assignedDecksList = ownedMatches.filter((c) => Boolean(c.assignedDeck));

  const filteredLibrary = allInventory.filter((c) => {
    if (libraryFolderFilter !== 'ALL' && c.folder !== libraryFolderFilter) return false;
    if (statusFilter === 'spares' && c.assignedDeck) return false;
    if (statusFilter === 'assigned' && !c.assignedDeck) return false;
    const q = libraryFilter.trim().toLowerCase();
    return !q || c.name.toLowerCase().includes(q) || (c.setCode || '').toLowerCase().includes(q) || (c.assignedDeck || 'spare').toLowerCase().includes(q);
  });
  return (
    <div className="space-y-4">
      <div className="leather-panel rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-codex text-sm font-bold text-[#F5C767]">The Archmage&apos;s Library — Multiverse Search &amp; Spell Vault</h2>
            <p className="text-[11px] text-[#B5A692]">Search any Magic card, switch edition &amp; foil finish, check your owned copies, or add directly to a Deck, Sim, or your Library.</p>
          </div>
          <label className="bg-[#14100E] hover:bg-[#1E1712] border border-[#7C643E] text-[#F5C767] text-[11px] px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer font-semibold">
            <Upload className="w-3.5 h-3.5" /> Import Spares CSV / TXT
            <input type="file" accept=".csv,.txt" onChange={async (e) => { const f = e.target.files?.[0]; if (f) await onImportContent(await f.text(), null, false); }} className="hidden" />
          </label>
        </div>

        <ScryfallSearchBox
          placeholder="Search any Magic card in history (type & press ↓ / Enter)..."
          currency={currency}
          onSelectCard={(entry, role, foil) => { setInspectedCard(entry); setInspectedRole(role); setIsFoil(foil); setAddQty(1); }}
        />
        {inspectedCard && (
          <div className="deck-mat-felt rounded-xl p-4 grid grid-cols-1 md:grid-cols-[190px_1fr] gap-4 items-start">
            <div className="w-44 mx-auto md:mx-0">
              <TactileCard name={inspectedCard.displayName} imageUrl={displayImage} priceLabel={formatMoney(unitPrice, currency)} setBadge={displaySetCode} isFoil={isFoil} draggable={false} />
            </div>
            <div className="text-xs text-[#231910] space-y-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#9E7B44]/40 pb-2">
                <div>
                  <h3 className="font-codex text-base font-bold text-[#5C3A10]">{inspectedCard.displayName} <span className="font-mono text-xs text-[#6E5638]">{inspectedCard.manaCost}</span></h3>
                  <div className="text-[11px] font-semibold text-[#4A3828]">{inspectedCard.typeLine} • {displaySetName} ({displaySetCode} #{displayCollector})</div>
                </div>
                <span className="font-mono font-bold text-sm text-[#1B5E3A] bg-[#F8F1E3] px-2.5 py-1 rounded-lg border border-[#9E7B44]">
                  {formatMoney(unitPrice, currency)} {isFoil ? '(Foil)' : ''}
                </span>
              </div>
              <p className="whitespace-pre-line text-[11px] leading-relaxed bg-[#F8F1E3]/80 border border-[#9E7B44]/40 rounded-lg p-2.5">{inspectedCard.oracleText || 'No oracle text.'}</p>
              <div className="flex flex-wrap items-center gap-2 bg-[#EFE4CE] border border-[#9E7B44]/50 rounded-lg p-2">
                <span className="font-codex text-[10px] font-bold uppercase text-[#5C3A10]">Edition / Finish:</span>
                {printings.length > 0 && (
                  <select value={selectedPrintIdx} onChange={(e) => setSelectedPrintIdx(Number(e.target.value))} className="bg-[#F8F1E3] border border-[#9E7B44] rounded px-2 py-1 text-[11px] text-[#231910] max-w-[240px]">
                    {printings.map((p, idx) => (
                      <option key={p.scryfallId} value={idx}>{p.setName} ({p.setCode.toUpperCase()} #{p.collectorNumber})</option>
                    ))}
                  </select>
                )}
                <button type="button" onClick={() => setIsFoil((f) => !f)} className={`px-2.5 py-1 rounded text-[11px] font-bold border cursor-pointer flex items-center gap-1 ${isFoil ? 'bg-[#5C3A10] text-[#F5C767] border-[#5C3A10]' : 'bg-[#F8F1E3] text-[#231910] border-[#9E7B44]'}`}>
                  <Sparkles className="w-3 h-3" /> {isFoil ? 'Foil Finish' : 'Non-Foil'}
                </button>
              </div>
              <div className="bg-[#1C1511] text-[#F3EAD8] rounded-lg p-2.5 flex flex-wrap items-center gap-3 text-[11px]">
                <span>Owned in Library: <strong className="text-[#F5C767]">{totalOwnedQty}</strong></span>
                <span>Unassigned Spares: <strong className="text-[#68B684]">{spareOwnedQty}</strong></span>
                <span>Assigned Decks: <strong className="text-amber-300">{assignedDecksList.length > 0 ? assignedDecksList.map((d) => `${d.assignedDeck} (×${d.qty || 1})`).join(', ') : 'None'}</strong></span>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <div className="flex items-center gap-1 bg-[#F8F1E3] border border-[#9E7B44] rounded-lg p-1">
                  <select value={targetDeck} onChange={(e) => setTargetDeck(e.target.value)} className="bg-transparent text-[11px] text-[#231910] font-semibold px-1.5 outline-none max-w-[150px]">
                    {decks.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
                  </select>
                  <button type="button" onClick={async () => {
                    if (!targetDeck) return;
                    const count = await db.inventory.where('assignedDeck').equals(targetDeck).count();
                    await db.inventory.add({ ownerUsername: activeOwner, uid: `${activeOwner}|${targetDeck}|${Date.now()}`, name: inspectedCard.displayName, qty: 1, scryfallId: activePrint?.scryfallId, setCode: displaySetCode.toLowerCase(), setName: displaySetName, collectorNumber: displayCollector, foil: isFoil, customImageUrl: displayImage, customPrices: activePrint ? (isFoil ? activePrint.foilPrices : activePrint.prices) : undefined, role: inspectedRole, assignedDeck: targetDeck, slot: count + 1 });
                    onFlashStatus(`Added ${inspectedCard.displayName} (${displaySetCode}) to ${targetDeck}!`);
                  }} className="px-2.5 py-1 rounded bg-[#1E3A2F] text-[#8EE4B5] text-[11px] font-bold cursor-pointer">+ Deck</button>
                </div>
                {activeDeckCards.length > 0 && (
                  <div className="flex items-center gap-1 bg-[#F8F1E3] border border-[#9E7B44] rounded-lg p-1">
                    <select value={simSlotId || activeDeckCards[0]?.id || ''} onChange={(e) => setSimSlotId(Number(e.target.value))} className="bg-transparent text-[11px] text-[#231910] px-1.5 outline-none max-w-[150px]">
                      {activeDeckCards.map((c) => <option key={c.uid} value={c.id}>Cut: {c.name}</option>)}
                    </select>
                    <button type="button" onClick={async () => {
                      const slotId = simSlotId || activeDeckCards[0]?.id;
                      if (!slotId) return;
                      await db.inventory.update(slotId, { plannedUpgrade: { targetName: inspectedCard.displayName } });
                      onFlashStatus(`Staged ${inspectedCard.displayName} in War Room Simulator!`);
                    }} className="arcane-btn px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer">+ Sim</button>
                  </div>
                )}
                <div className="flex items-center gap-1 bg-[#F8F1E3] border border-[#9E7B44] rounded-lg p-1">
                  <span className="text-[10px] font-bold text-[#5C3A10] pl-1">Qty:</span>
                  <input type="number" min={1} max={99} value={addQty} onChange={(e) => setAddQty(Math.max(1, Number(e.target.value) || 1))} className="w-11 bg-white border border-[#9E7B44]/60 rounded px-1 py-0.5 text-center text-[11px] font-mono font-bold text-[#231910]" />
                  <button type="button" onClick={async () => {
                    await db.inventory.add({ ownerUsername: activeOwner, uid: `${activeOwner}|SPARE|${Date.now()}`, name: inspectedCard.displayName, qty: addQty, scryfallId: activePrint?.scryfallId, setCode: displaySetCode.toLowerCase(), setName: displaySetName, collectorNumber: displayCollector, foil: isFoil, customImageUrl: displayImage, customPrices: activePrint ? (isFoil ? activePrint.foilPrices : activePrint.prices) : undefined, role: inspectedRole, assignedDeck: null });
                    onFlashStatus(`Added ${addQty}× ${inspectedCard.displayName} (${displaySetCode}${isFoil ? ' Foil' : ''}) to Library!`);
                                  }} className="px-2.5 py-1 rounded bg-[#5C3A10] text-[#F5C767] text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"><Plus className="w-3 h-3" /> Library</button>
                </div>

                <button type="button" onClick={async () => {
                  await db.studyBookmarks.add({
                    ownerUsername: activeOwner,
                    folder: '__REQUISITION__',
                    cardName: `${inspectedCard.displayName}${isFoil ? ' [Foil]' : ''}`,
                    setCode: displaySetCode.toLowerCase(),
                    color: inspectedCard.color,
                    typeLine: `${displaySetName} #${displayCollector}`,
                    addedAt: Date.now()
                  });
                  onFlashStatus(`Added ${inspectedCard.displayName} (${displaySetCode}${isFoil ? ' Foil' : ''}) to Quartermaster's Requisitions!`);
                }} className="px-3 py-1.5 rounded-lg bg-rose-950 hover:bg-rose-900 text-rose-200 border border-rose-500/60 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1.5">
                  <ShoppingBag className="w-3.5 h-3.5" /> + Requisitions
                </button>
              </div>
            </div>
          </div>
        )}
        <div className="pt-2 border-t border-[#7C643E]/30 flex flex-col sm:flex-row gap-2">
          <textarea rows={2} value={sparePasteText} onChange={(e) => setSparePasteText(e.target.value)} placeholder="Or paste bulk Library spares list here (e.g. 1x Arcane Signet, 2x Path to Exile)..." className="flex-1 bg-[#14100E] border border-[#4A3828] rounded-xl p-2 text-xs text-[#F3EAD8] outline-none font-mono" />
          <button type="button" onClick={async () => { await onImportContent(sparePasteText, null, false); setSparePasteText(''); }} className="arcane-btn px-4 py-2 rounded-xl text-xs font-bold cursor-pointer shrink-0">Import Pasted Spares</button>
        </div>
      </div>
      <div className="deck-mat-felt rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap justify-between items-center gap-2">
          <h2 className="font-codex text-sm font-bold text-[#231910] flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-[#5C3A10]" /> Owned Library Ledger ({allInventory.reduce((s, c) => s + Math.max(1, c.qty || 1), 0)} Total Cards)
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg overflow-hidden border border-[#9E7B44] text-[11px] font-semibold">
              {(['all', 'spares', 'assigned'] as const).map((st) => (
                <button key={st} type="button" onClick={() => setStatusFilter(st)} className={`px-2.5 py-1 cursor-pointer ${statusFilter === st ? 'bg-[#5C3A10] text-[#F5C767]' : 'bg-[#F8F1E3] text-[#231910]'}`}>
                  {st === 'all' ? 'All Owned' : st === 'spares' ? 'Spares Only' : 'In Decks'}
                </button>
              ))}
            </div>
            <select value={libraryFolderFilter} onChange={(e) => setLibraryFolderFilter(e.target.value)} className="bg-[#F8F1E3] border border-[#9E7B44] rounded-lg px-2 py-1 text-xs text-[#231910]">
              <option value="ALL">All Folders</option>
              {invFolders.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
            <input type="text" value={libraryFilter} onChange={(e) => setLibraryFilter(e.target.value)} placeholder="Filter name, set, or deck..." className="bg-[#F8F1E3] border border-[#9E7B44] rounded-lg px-3 py-1 text-xs text-[#231910] outline-none" />
          </div>
        </div>
        <div className="overflow-x-auto max-h-[480px]">
          <table className="w-full text-left border-collapse text-xs text-[#231910]">
            <thead className="sticky top-0 bg-[#E6D7BC] border-b border-[#9E7B44] text-[10px] font-codex uppercase text-[#5C3A10]">
              <tr>
                <th className="py-2 px-2.5">Card Name</th>
                <th className="py-2 px-2">Version (Set)</th>
                <th className="py-2 px-2">Card #</th>
                <th className="py-2 px-2">Foil?</th>
                <th className="py-2 px-2">Type / Role</th>
                <th className="py-2 px-2">Qty &amp; Assignment</th>
                <th className="py-2 px-2 text-right">Current Value</th>
                <th className="py-2 px-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#9E7B44]/30">
              {filteredLibrary.map((c) => {
                const meta = cacheMap.get((c.name.split('//').at(0) || c.name).trim().toLowerCase());
                const qty = Math.max(1, c.qty || 1);
                const unit = getCardPrice(c, meta, currency);
                const setCode = (c.setCode || meta?.setCode || '—').toUpperCase();
                const colNum = c.collectorNumber || meta?.collectorNumber || '—';
                return (
                  <tr key={c.uid} className="hover:bg-[#EFE4CE]/80">
                    <td className="py-2 px-2.5">
                      <button type="button" onClick={() => meta && setInspectedCard(meta)} className="font-bold text-[#231910] hover:text-[#7C4D12] text-left cursor-pointer">{c.name}</button>
                      {c.folder && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#D7C6A5] text-[10px] text-[#4A3828]">[{c.folder}]</span>}
                    </td>
                    <td className="py-2 px-2 font-mono text-[11px]">{c.setName ? `${c.setName} (${setCode})` : setCode}</td>
                    <td className="py-2 px-2 font-mono text-[11px] text-[#6E5638]">#{colNum}</td>
                    <td className="py-2 px-2">{c.foil ? <span className="px-1.5 py-0.5 rounded bg-[#5C3A10] text-[#F5C767] text-[10px] font-bold">Foil</span> : <span className="text-[10px] text-[#6E5638]">Regular</span>}</td>
                    <td className="py-2 px-2 text-[11px] text-[#4A3828]"><div>{meta?.typeLine?.split('—').at(0)?.trim() || c.role}</div><div className="text-[10px] text-[#6E5638]">{c.role}</div></td>
                    <td className="py-2 px-2"><span className="font-mono font-bold mr-1.5">{qty}×</span>{c.assignedDeck ? <span className="px-2 py-0.5 rounded bg-[#E6D2B5] text-[#7C4D12] font-bold text-[10px]">In: {c.assignedDeck}</span> : <span className="px-2 py-0.5 rounded bg-[#D6E8DC] text-[#1B5E3A] font-bold text-[10px]">Spare</span>}</td>
                    <td className="py-2 px-2 text-right font-mono font-bold text-[#1B5E3A]"><div>{formatMoney(unit * qty, currency)}</div>{qty > 1 && <div className="text-[10px] font-normal text-[#6E5638]">{formatMoney(unit, currency)} ea</div>}</td>
                    <td className="py-2 px-2 text-right space-x-1.5">
                      <button type="button" onClick={() => { const f = prompt('Assign folder:', c.folder || ''); if (f !== null && c.id) db.inventory.update(c.id, { folder: f.trim() || undefined }); }} title="Set Folder" className="text-[10px] text-[#5C3A10] hover:underline cursor-pointer inline-flex items-center gap-0.5"><Folder className="w-3 h-3" /> Folder</button>
                      {!c.assignedDeck && c.id && <button type="button" onClick={() => db.inventory.delete(c.id!)} title="Remove Spare" className="text-rose-700 hover:text-rose-900 cursor-pointer inline-flex items-center"><Trash2 className="w-3 h-3" /></button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
