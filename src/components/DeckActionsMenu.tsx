import { useState, useRef } from 'react';
import { ChevronDown, Globe, Lock, FolderPlus, ArrowUpRight, Upload, FileText, Download, Trash2, Edit3, X, Check, Copy } from 'lucide-react';
import { db, type DeckRecord, type InventoryCard } from '../db/ledgerDb';

interface DeckActionsMenuProps {
  deck: DeckRecord;
  cards: InventoryCard[];
  onOpenPasteModal: () => void;
  onImportFile: (text: string, title: string) => Promise<void>;
  onPromoteToWarRoom?: () => Promise<void>;
  onDeleteDeck: () => Promise<void>;
  onRenameDeck: (nextName: string) => Promise<void>;
  onFlashStatus: (msg: string) => void;
}

export function DeckActionsMenu({ deck, cards, onOpenPasteModal, onImportFile, onPromoteToWarRoom, onDeleteDeck, onRenameDeck, onFlashStatus }: DeckActionsMenuProps) {
  const [open, setOpen] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [editName, setEditName] = useState(deck.name);
  const [editDesc, setEditDesc] = useState(deck.description || '');
  const [editCat, setEditCat] = useState(deck.category || 'Commander');
  const [editTags, setEditTags] = useState((deck.tags || []).join(', '));
  const [exportFmt, setExportFmt] = useState<'text' | 'moxfield' | 'csv'>('text');
  const fileRef = useRef<HTMLInputElement>(null);
  const buildExportText = () => {
    if (exportFmt === 'csv') {
      const rows = cards.map((c) => `${c.qty || 1},"${c.name.replace(/"/g, '""')}","${c.role}","${c.setCode || ''}","${c.collectorNumber || ''}",${c.foil ? 'Foil' : ''}`);
      return ['Quantity,Name,Category,Edition code,Collector number,Foil', ...rows].join('\n');
    }
    return cards.map((c) => exportFmt === 'moxfield'
      ? `${c.qty || 1} ${c.name}${c.setCode ? ` (${c.setCode.toLowerCase()}) ${c.collectorNumber || ''}` : ''}${c.foil ? ' *F*' : ''}`
      : `${c.qty || 1}x ${c.name}${c.setCode ? ` (${c.setCode.toLowerCase()}) ${c.collectorNumber || ''}` : ''} [${c.role}]`
    ).join('\n');
  };

  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} className="arcane-btn text-xs px-3 py-1.5 rounded-lg font-bold inline-flex items-center gap-1.5 cursor-pointer">
        Deck Actions <ChevronDown className="w-3.5 h-3.5" />
      </button>
      <input ref={fileRef} type="file" accept=".csv,.txt" onChange={async (e) => { const f = e.target.files?.item(0); if (f) { setOpen(false); await onImportFile(await f.text(), f.name.replace(/\.[^.]+$/, '')); } }} className="hidden" />
               {open && (
        <>
          <div onClick={() => setOpen(false)} className="fixed inset-0 bg-black/60 z-40 sm:hidden" />
          <div className="fixed inset-x-3 bottom-3 sm:inset-auto sm:absolute sm:right-0 sm:mt-1.5 sm:w-56 bg-[#17120E] border border-[#B5945B]/80 rounded-2xl sm:rounded-xl shadow-2xl py-2 sm:py-1.5 z-50 text-sm sm:text-xs text-[#F3EAD8] space-y-0.5 sm:space-y-0">
            <button type="button" onClick={() => { setOpen(false); setEditName(deck.name); setEditDesc(deck.description || ''); setEditCat(deck.category || 'Commander'); setEditTags((deck.tags || []).join(', ')); setShowDetails(true); }} className="w-full px-3 py-1.5 hover:bg-[#261D17] flex items-center gap-2 text-left cursor-pointer"><Edit3 className="w-3.5 h-3.5 text-[#F5C767]" /> Deck Details (Name &amp; Tags)</button>
            <button type="button" onClick={() => { setOpen(false); if (deck.id) db.decks.update(deck.id, { isPublic: deck.isPublic === false, updatedAt: Date.now() }); }} className="w-full px-3 py-1.5 hover:bg-[#261D17] flex items-center gap-2 text-left cursor-pointer">{deck.isPublic === false ? <><Lock className="w-3.5 h-3.5 text-amber-400" /> Make Public</> : <><Globe className="w-3.5 h-3.5 text-[#68B684]" /> Make Private</>}</button>
            <button type="button" onClick={() => { setOpen(false); const f = prompt('Folder name:', deck.folder || ''); if (f !== null && deck.id) db.decks.update(deck.id, { folder: f.trim() || undefined, updatedAt: Date.now() }); }} className="w-full px-3 py-1.5 hover:bg-[#261D17] flex items-center gap-2 text-left cursor-pointer"><FolderPlus className="w-3.5 h-3.5 text-[#B5945B]" /> Set Folder ({deck.folder || 'None'})</button>
            {onPromoteToWarRoom && <button type="button" onClick={async () => { setOpen(false); await onPromoteToWarRoom(); }} className="w-full px-3 py-1.5 hover:bg-[#1E3A2F] text-[#8EE4B5] font-semibold flex items-center gap-2 text-left cursor-pointer"><ArrowUpRight className="w-3.5 h-3.5" /> Promote to War Room</button>}
            <div className="my-1 border-t border-[#3A2D22]" />
            <button type="button" onClick={() => { setOpen(false); onOpenPasteModal(); }} className="w-full px-3 py-1.5 hover:bg-[#261D17] flex items-center gap-2 text-left cursor-pointer"><FileText className="w-3.5 h-3.5 text-[#F5C767]" /> Paste Raw CSV / Text</button>
            <button type="button" onClick={() => fileRef.current?.click()} className="w-full px-3 py-1.5 hover:bg-[#261D17] flex items-center gap-2 text-left cursor-pointer"><Upload className="w-3.5 h-3.5 text-[#F5C767]" /> Upload CSV / TXT File</button>
            <button type="button" onClick={() => { setOpen(false); setShowExport(true); }} className="w-full px-3 py-1.5 hover:bg-[#261D17] flex items-center gap-2 text-left cursor-pointer"><Download className="w-3.5 h-3.5 text-[#8EE4B5]" /> Export Deck...</button>
            <div className="my-1 border-t border-[#3A2D22]" />
            <button type="button" onClick={async () => { setOpen(false); await onDeleteDeck(); }} className="w-full px-3 py-1.5 hover:bg-rose-950/70 text-rose-300 flex items-center gap-2 text-left cursor-pointer"><Trash2 className="w-3.5 h-3.5" /> Delete Deck</button>
          </div>
        </>
      )}
      {showDetails && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <form onSubmit={async (e) => { e.preventDefault(); const clean = editName.trim() || deck.name; if (clean !== deck.name) await onRenameDeck(clean); if (deck.id) await db.decks.update(deck.id, { name: clean, description: editDesc.trim(), category: editCat.trim() || 'Commander', tags: editTags.split(',').map((t) => t.trim()).filter(Boolean), updatedAt: Date.now() }); setShowDetails(false); onFlashStatus('Saved deck details!'); }} className="leather-panel rounded-2xl max-w-md w-full p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b brass-divider pb-2"><h3 className="font-codex font-bold text-sm text-[#F5C767]">Deck Details</h3><button type="button" onClick={() => setShowDetails(false)} className="cursor-pointer"><X className="w-4 h-4" /></button></div>
            <input type="text" value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Deck Name" className="w-full bg-[#120E0B] border border-[#4A3828] rounded-lg px-3 py-1.5 text-[#F3EAD8]" />
            <input type="text" value={editCat} onChange={(e) => setEditCat(e.target.value)} placeholder="Category (e.g. Commander, cEDH, Budget)" className="w-full bg-[#120E0B] border border-[#4A3828] rounded-lg px-3 py-1.5 text-[#F3EAD8]" />
            <input type="text" value={editTags} onChange={(e) => setEditTags(e.target.value)} placeholder="Tags (comma-separated: Tokens, Artifacts, Ramp)" className="w-full bg-[#120E0B] border border-[#4A3828] rounded-lg px-3 py-1.5 text-[#F3EAD8]" />
            <textarea rows={3} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} placeholder="Deck primer / strategy notes..." className="w-full bg-[#120E0B] border border-[#4A3828] rounded-lg p-2.5 text-[#F3EAD8]" />
            <button type="submit" className="w-full arcane-btn py-2 rounded-xl font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"><Check className="w-4 h-4" /> Save Details</button>
          </form>
        </div>
      )}
      {showExport && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <div className="leather-panel rounded-2xl max-w-lg w-full p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b brass-divider pb-2"><h3 className="font-codex font-bold text-sm text-[#F5C767]">Export {deck.name}</h3><button type="button" onClick={() => setShowExport(false)} className="cursor-pointer"><X className="w-4 h-4" /></button></div>
            <select value={exportFmt} onChange={(e) => setExportFmt(e.target.value as 'text' | 'moxfield' | 'csv')} className="w-full bg-[#120E0B] border border-[#4A3828] rounded-lg px-3 py-1.5 text-[#F3EAD8]">
              <option value="text">Standard Decklist Text (1x Card [Role])</option>
              <option value="moxfield">Moxfield Plain Text (1 Card (set) #)</option>
              <option value="csv">Archidekt Full CSV (.csv)</option>
            </select>
            <textarea readOnly rows={8} value={buildExportText()} className="w-full bg-[#120E0B] border border-[#4A3828] rounded-lg p-2.5 font-mono text-[11px] text-[#F3EAD8]" />
            <div className="flex gap-2">
              <button type="button" onClick={() => { navigator.clipboard.writeText(buildExportText()); onFlashStatus('Copied decklist to clipboard!'); }} className="flex-1 bg-[#1E1712] border border-[#B5945B] text-[#F5C767] py-2 rounded-xl font-bold inline-flex items-center justify-center gap-1 cursor-pointer"><Copy className="w-3.5 h-3.5" /> Copy</button>
              <button type="button" onClick={() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buildExportText()], { type: 'text/plain' })); a.download = `${deck.name.replace(/[^a-z0-9]/gi, '_')}.${exportFmt === 'csv' ? 'csv' : 'txt'}`; a.click(); }} className="flex-1 arcane-btn py-2 rounded-xl font-bold inline-flex items-center justify-center gap-1 cursor-pointer"><Download className="w-3.5 h-3.5" /> Download File</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
