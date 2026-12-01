import { useState, useMemo } from 'react';
import { Plus, Search, FolderPlus, LayoutGrid, List, Eye, Layers, Clock, Upload } from 'lucide-react';
import { db, type DeckRecord, type InventoryCard, type ScryfallCacheEntry } from '../db/ledgerDb';

const SVG_BASE = 'https://' + ['svgs', 'scryfall', 'io'].join('.') + '/card-symbols';
const PIP_META = [
  { code: 'W', svg: `${SVG_BASE}/W.svg`, bg: 'bg-[#F8F6D8]/95 border-[#C9C18A]' },
  { code: 'U', svg: `${SVG_BASE}/U.svg`, bg: 'bg-[#0E68AB]/95 border-[#5EB0EF]' },
  { code: 'B', svg: `${SVG_BASE}/B.svg`, bg: 'bg-[#2B252C]/95 border-[#7E6B8A]' },
  { code: 'R', svg: `${SVG_BASE}/R.svg`, bg: 'bg-[#D3202A]/95 border-[#F57C82]' },
  { code: 'G', svg: `${SVG_BASE}/G.svg`, bg: 'bg-[#00733E]/95 border-[#5FD19B]' },
] as const;

interface DeckChamberLobbyProps {
  isSandbox: boolean;
  decks: DeckRecord[];
  allInventory: InventoryCard[];
  cacheMap: Map<string, ScryfallCacheEntry>;
  onOpenDeck: (deck: DeckRecord) => void;
  onNewDeck: () => void;
  onOpenPasteImport: () => void;
  onImportFile: (text: string, title: string) => Promise<void>;
}
export function DeckChamberLobby({ isSandbox, decks, allInventory, cacheMap, onOpenDeck, onNewDeck, onOpenPasteImport, onImportFile }: DeckChamberLobbyProps) {
  const [search, setSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState('ALL');
  const [extraFolders, setExtraFolders] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const folders = useMemo(() => Array.from(new Set([...decks.map((d) => d.folder).filter(Boolean) as string[], ...extraFolders])), [decks, extraFolders]);
  const filtered = useMemo(() => decks.filter((d) => {
    if (folderFilter !== 'ALL' && (d.folder || '') !== folderFilter) return false;
    return !search.trim() || `${d.name} ${d.commanderName} ${(d.tags || []).join(' ')}`.toLowerCase().includes(search.toLowerCase());
  }), [decks, folderFilter, search]);

  const getDeckSummary = (d: DeckRecord) => {
    const cards = allInventory.filter((c) => c.assignedDeck === d.name);
    const totalCards = cards.reduce((s, c) => s + Math.max(1, c.qty || 1), 0);
    const cmdCard = cards.find((c) => c.role === 'Commander') || cards.at(0);
    const cmdMeta = cacheMap.get(((cmdCard?.name || d.commanderName).split('//').at(0) || '').trim().toLowerCase());
       const rawImg = cmdCard?.customImageUrl || cmdMeta?.imageNormal || '';
    const bgImg = rawImg.includes('/normal/') ? rawImg.replace('/normal/', '/art_crop/') : rawImg;
    const counts: Record<string, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
    let gcCount = 0;
    for (const c of cards) {
      const m = cacheMap.get((c.name.split('//').at(0) || c.name).trim().toLowerCase());
      if (m?.isGameChanger) gcCount++;
      for (const col of m?.colorIdentity || []) if (col in counts) counts[col] += Math.max(1, c.qty || 1);
    }
    const colorSum = Object.values(counts).reduce((a, b) => a + b, 0);
    const bracket = gcCount >= 4 ? 'Bracket 4' : gcCount >= 1 ? 'Bracket 3' : totalCards >= 95 ? 'Bracket 2' : 'Bracket 1';
    const updated = new Date(d.updatedAt || d.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
    return { totalCards, bgImg, counts, colorSum, bracket, updated };
  };
  return (
    <div className="space-y-4">
      <div className="leather-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-codex text-lg font-bold text-[#F5C767]">{isSandbox ? 'The Proving Grounds' : 'Arcane War Room'}</h2>
          <p className="text-[11px] text-[#B5A692]">{isSandbox ? 'Experimental sandbox brews & testbeds' : 'Your physical Commander decks & active battle plans'}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative"><Search className="w-3.5 h-3.5 text-[#B5A692] absolute left-2.5 top-2.5" /><input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search decks or tags..." className="bg-[#120E0B] border border-[#4A3828] rounded-xl pl-8 pr-3 py-1.5 text-[#F3EAD8] outline-none" /></div>
          <select value={folderFilter} onChange={(e) => setFolderFilter(e.target.value)} className="bg-[#120E0B] border border-[#4A3828] rounded-xl px-2.5 py-1.5 text-[#F3EAD8]"><option value="ALL">All Folders</option>{folders.map((f) => <option key={f} value={f}>{f}</option>)}</select>
          <button type="button" onClick={() => { const f = prompt('New folder name:'); if (f?.trim()) { setExtraFolders((p) => [...p, f.trim()]); setFolderFilter(f.trim()); } }} className="px-2.5 py-1.5 rounded-xl bg-[#14100E] border border-[#7C643E] text-[#F5C767] inline-flex items-center gap-1 cursor-pointer"><FolderPlus className="w-3.5 h-3.5" /> Folder</button>
          <button type="button" onClick={onOpenPasteImport} className="px-2.5 py-1.5 rounded-xl bg-[#14100E] border border-[#7C643E] text-[#F3EAD8] cursor-pointer">Paste List</button>
          <label className="px-2.5 py-1.5 rounded-xl bg-[#14100E] border border-[#7C643E] text-[#F5C767] inline-flex items-center gap-1 cursor-pointer"><Upload className="w-3.5 h-3.5" /> CSV<input type="file" accept=".csv,.txt" onChange={async (e) => { const f = e.target.files?.item(0); if (f) await onImportFile(await f.text(), f.name.replace(/\.[^.]+$/, '')); }} className="hidden" /></label>
          <button type="button" onClick={() => setViewMode((v) => (v === 'grid' ? 'list' : 'grid'))} className="p-1.5 rounded-xl bg-[#14100E] border border-[#4A3828] text-[#F5C767] cursor-pointer">{viewMode === 'grid' ? <List className="w-4 h-4" /> : <LayoutGrid className="w-4 h-4" />}</button>
        </div>
      </div>
      <div className={viewMode === 'grid' ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4' : 'space-y-2.5'}>
        {filtered.map((d) => {
          const s = getDeckSummary(d);
          return (
            <button key={d.id || d.name} type="button" onClick={() => { if (d.id) db.decks.update(d.id, { views: (d.views || 0) + 1 }); onOpenDeck(d); }} className="group relative overflow-hidden rounded-2xl border border-[#7C643E]/80 hover:border-[#F5C767] bg-[#14100E] text-left transition shadow-xl min-h-[175px] p-4 flex flex-col justify-between cursor-pointer">
                           {s.bgImg && <img src={s.bgImg} alt={d.commanderName} className="absolute inset-0 w-full h-full object-cover object-center opacity-65 group-hover:opacity-80 group-hover:scale-105 transition duration-300" />}
              <div className="absolute inset-0 bg-gradient-to-t from-[#0D0A08]/95 via-[#0D0A08]/35 to-black/45" />
              <div className="relative flex items-start justify-between gap-2 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                <div><div className="font-codex text-base font-bold text-[#F5C767] line-clamp-1">{d.name}</div><div className="text-[11px] text-[#F3EAD8]/90">@{d.ownerUsername} {d.folder ? `• ${d.folder}` : ''}</div></div>
                <span className="px-2 py-0.5 rounded-full bg-black/75 border border-[#B5945B]/70 text-[10px] font-bold text-[#F5C767] shrink-0">{s.bracket}</span>
              </div>
              <div className="relative space-y-2">
                <div className="h-6 rounded-full overflow-hidden flex bg-black/70 border border-[#4A3828] shadow-inner">
                  {s.colorSum > 0 ? PIP_META.filter((p) => s.counts[p.code] > 0).map((p) => (
                    <div key={p.code} style={{ width: `${(s.counts[p.code] / s.colorSum) * 100}%` }} className={`${p.bg} flex items-center justify-center border-r border-black/30`}><img src={p.svg} alt={p.code} className="w-3.5 h-3.5 drop-shadow" /></div>
                  )) : <div className="w-full flex items-center justify-center text-[10px] text-[#B5A692]">Colorless</div>}
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#B5A692]">
                  <span className="inline-flex items-center gap-1"><Layers className="w-3 h-3 text-[#F5C767]" /> {s.totalCards} cards</span>
                  <span className="inline-flex items-center gap-1"><Eye className="w-3 h-3" /> {d.views || 0}</span>
                  <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" /> {s.updated}</span>
                </div>
              </div>
            </button>
          );
        })}
        <button type="button" onClick={onNewDeck} className="rounded-2xl border-2 border-dashed border-[#7C643E] hover:border-[#F5C767] bg-[#120E0B]/80 hover:bg-[#1B1410] min-h-[175px] flex flex-col items-center justify-center gap-2 text-[#F5C767] transition cursor-pointer">
          <Plus className="w-8 h-8" /><span className="font-codex text-sm font-bold">+ New Deck</span>
        </button>
      </div>
    </div>
  );
}
