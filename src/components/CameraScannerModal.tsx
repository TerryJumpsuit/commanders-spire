import React, { useState, useRef, useEffect } from 'react';
import { Camera, X, Check, Upload, RefreshCw, Loader2, Search } from 'lucide-react';
import { createWorker } from 'tesseract.js';
import type { CurrencyCode, DeckRecord, ScryfallCacheEntry } from '../db/ledgerDb';
import { ScryfallSearchBox } from './ScryfallSearchBox';
import { fetchCardPrintings, formatMoney, hydrateCardsFromScryfall, type CardPrintingOption } from '../services/scryfallService';
import { db } from '../db/ledgerDb';

interface CameraScannerProps {
  isOpen: boolean;
  onClose: () => void;
  currency: CurrencyCode;
  decks: DeckRecord[];
  activeDeckName?: string;
  onSaveScannedCard: (entry: ScryfallCacheEntry, printing: CardPrintingOption | null, foil: boolean, qty: number, targetDeck: string | null) => Promise<void>;
}

export const CameraScannerModal: React.FC<CameraScannerProps> = ({
  isOpen, onClose, currency, decks, activeDeckName, onSaveScannedCard,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [scanningStatus, setScanningStatus] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [snapshotUrl, setSnapshotUrl] = useState('');
  const [showManualSearch, setShowManualSearch] = useState(false);
  const [matchedCard, setMatchedCard] = useState<ScryfallCacheEntry | null>(null);
  const [printings, setPrintings] = useState<CardPrintingOption[]>([]);
  const [selectedPrinting, setSelectedPrinting] = useState<CardPrintingOption | null>(null);
  const [foil, setFoil] = useState(false);
  const [qty, setQty] = useState(1);
  const [targetDeck, setTargetDeck] = useState<string>(activeDeckName || '');
  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [cameraActive]);

  useEffect(() => {
    if (!isOpen) { stopCamera(); setSnapshotUrl(''); setMatchedCard(null); setScanningStatus(''); setShowManualSearch(false); }
  }, [isOpen]);

  const startCamera = async () => {
    setCameraError(''); setMatchedCard(null); setShowManualSearch(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      streamRef.current = stream;
      setCameraActive(true);
    } catch {
      setCameraError('Camera permission blocked — tap "Snap / Upload Photo" below.');
    }
  };

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraActive(false);
  };

  const recognizeFromImage = async (imgSrc: string) => {
    setScanningStatus('Reading card title bar...'); setCameraError(''); setMatchedCard(null);
    try {
      const img = new Image();
      await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(); img.src = imgSrc; });
          const cropX = Math.round(img.width * 0.14);
      const cropY = Math.round(img.height * 0.05);
      const cropW = Math.round(img.width * 0.62);
      const cropH = Math.round(img.height * 0.16);
      const canvas = document.createElement('canvas');
      canvas.width = cropW * 2;
      canvas.height = cropH * 2;
      const ctx = canvas.getContext('2d');
      if (ctx) { ctx.filter = 'grayscale(1) contrast(1.8) brightness(1.1)'; ctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, canvas.width, canvas.height); }
      const worker = await createWorker('eng');
      const { data } = await worker.recognize(canvas);
      await worker.terminate();
      const rawLine = data.text.split('\n').map((l) => l.replace(/[^a-zA-Z0-9,'\- ]/g, '').trim()).filter((l) => l.length >= 3).at(0) || '';
      if (!rawLine) throw new Error('Could not read title');
      setScanningStatus(`Detected "${rawLine}" — matching Scryfall...`);
      const sfRes = await fetch(`/scryfall-api/cards/named?fuzzy=${encodeURIComponent(rawLine)}`).then((r) => r.json());
      if (sfRes.object === 'error' || !sfRes.name) throw new Error(`No match for "${rawLine}"`);
      await hydrateCardsFromScryfall([sfRes.name]);
      const cached = await db.scryfallCache.get((sfRes.name.split('//').at(0) || sfRes.name).trim().toLowerCase());
      if (cached) await handleSelectMatchedCard(cached);
      setScanningStatus('');
    } catch {
      setScanningStatus('');
      setCameraError('Could not clearly read the card title — try brighter lighting or search manually below.');
      setShowManualSearch(true);
    }
  };
  const captureFrame = () => {
    if (!videoRef.current) return;
     const vw = videoRef.current.videoWidth || 1280;
    const vh = videoRef.current.videoHeight || 720;
    const targetW = Math.min(vw, Math.round(vh * (5 / 7)));
    const sx = Math.round((vw - targetW) / 2);
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = vh;
    canvas.getContext('2d')?.drawImage(videoRef.current, sx, 0, targetW, vh, 0, 0, targetW, vh);
    const url = canvas.toDataURL('image/jpeg', 0.92);
    setSnapshotUrl(url);
    stopCamera();
    recognizeFromImage(url);
  };

  const handleSelectMatchedCard = async (entry: ScryfallCacheEntry) => {
    setMatchedCard(entry);
    const opts = await fetchCardPrintings(entry.displayName);
    setPrintings(opts);
    setSelectedPrinting(opts.at(0) || null);
  };

  if (!isOpen) return null;
  const activeImg = selectedPrinting?.imageNormal || matchedCard?.imageNormal || '';
  const unitPrice = selectedPrinting
    ? (foil ? selectedPrinting.foilPrices[currency.toLowerCase() as 'gbp' | 'eur' | 'usd'] : selectedPrinting.prices[currency.toLowerCase() as 'gbp' | 'eur' | 'usd'])
    : (currency === 'GBP' ? (foil ? matchedCard?.priceFoilGbp : matchedCard?.priceGbp) : currency === 'EUR' ? (foil ? matchedCard?.priceFoilEur : matchedCard?.priceEur) : (foil ? matchedCard?.priceFoilUsd : matchedCard?.priceUsd)) || 0;

  return (
    <div className="fixed inset-0 bg-black/85 z-50 flex items-center justify-center p-4">
      <div className="leather-panel rounded-2xl max-w-xl w-full p-5 space-y-4 text-xs max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b brass-divider pb-2.5">
          <h2 className="font-codex text-base font-bold text-[#F5C767] flex items-center gap-2"><Camera className="w-4 h-4" /> Spire Card Scanner</h2>
          <button type="button" onClick={onClose} className="text-[#B5A692] hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
        </div>

        <div className="bg-[#120E0B] border border-[#4A3828] rounded-xl p-3 space-y-2.5 text-center">
                  {cameraActive ? (
            <div className="space-y-2.5">
              <div className="relative mx-auto w-64 aspect-[5/7] rounded-2xl overflow-hidden border-2 border-[#B5945B] shadow-xl bg-black">
                <video ref={videoRef} autoPlay className="w-full h-full object-cover" playsInline muted />
                <div className="absolute inset-2 rounded-xl border border-[#F5C767]/40 pointer-events-none" />
                <div className="absolute left-[8%] right-[22%] top-[5%] h-[11%] border-2 border-dashed border-[#F5C767] rounded-md pointer-events-none flex items-center justify-center text-[9px] font-bold text-[#F5C767] bg-black/45">Card Name Here</div>
              </div>
              <button type="button" onClick={captureFrame} className="arcane-btn px-5 py-2.5 rounded-xl font-bold cursor-pointer">Capture &amp; Identify Card</button>
            </div>
          ) : snapshotUrl ? (
            <div className="space-y-2">
              <img src={snapshotUrl} alt="Captured card" className="max-h-40 mx-auto rounded-lg border border-[#B5945B]" />
              <button type="button" onClick={() => { setSnapshotUrl(''); startCamera(); }} className="px-3 py-1 rounded-lg bg-[#241B17] text-[#F5C767] inline-flex items-center gap-1 cursor-pointer"><RefreshCw className="w-3 h-3" /> Scan Another Card</button>
            </div>
          ) : (
            <div className="flex flex-wrap justify-center gap-2.5 py-2">
              <button type="button" onClick={startCamera} className="arcane-btn px-4 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer"><Camera className="w-4 h-4" /> Open Live Camera</button>
              <label className="px-4 py-2 rounded-xl bg-[#241B17] border border-[#7C643E] text-[#F3EAD8] font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-4 h-4 text-[#F5C767]" /> Snap / Upload Photo
                <input type="file" accept="image/*" capture="environment" onChange={(e) => { const f = e.target.files?.item(0); if (f) { const u = URL.createObjectURL(f); setSnapshotUrl(u); recognizeFromImage(u); } }} className="hidden" />
              </label>
            </div>
          )}
          {scanningStatus && <div className="text-[#F5C767] font-semibold inline-flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> {scanningStatus}</div>}
          {cameraError && <p className="text-rose-400 text-[11px]">{cameraError}</p>}
        </div>

        {matchedCard && (
          <div className="bg-[#16110E] border border-[#B5945B]/60 rounded-xl p-3.5 flex gap-3 items-start">
            {activeImg && <img src={activeImg} alt={matchedCard.displayName} className="w-24 rounded-lg border border-[#4A3828] shrink-0" />}
            <div className="flex-1 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-codex font-bold text-sm text-[#F5C767]">{matchedCard.displayName}</span>
                <button type="button" onClick={() => setShowManualSearch((s) => !s)} className="text-[10px] text-[#B5A692] underline cursor-pointer">Wrong card?</button>
              </div>
              <select value={selectedPrinting?.scryfallId || ''} onChange={(e) => setSelectedPrinting(printings.find((p) => p.scryfallId === e.target.value) || null)} className="w-full bg-[#120E0B] border border-[#4A3828] rounded-lg px-2.5 py-1.5 text-[#F3EAD8] outline-none">
                {printings.map((p) => <option key={p.scryfallId} value={p.scryfallId}>{p.setName} ({p.setCode.toUpperCase()}) #{p.collectorNumber}</option>)}
              </select>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1 bg-[#120E0B] border border-[#4A3828] px-2.5 py-1 rounded-lg cursor-pointer"><input type="checkbox" checked={foil} onChange={(e) => setFoil(e.target.checked)} /> Foil</label>
                <input type="number" min={1} max={99} value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))} className="w-16 bg-[#120E0B] border border-[#4A3828] rounded-lg px-2 py-1 text-center" />
                <span className="font-mono font-bold text-[#8EE4B5]">{formatMoney(unitPrice * qty, currency)}</span>
              </div>
              <select value={targetDeck} onChange={(e) => setTargetDeck(e.target.value)} className="w-full bg-[#120E0B] border border-[#4A3828] rounded-lg px-2.5 py-1.5 text-[#F3EAD8] outline-none">
                <option value="">Add to Archmage&apos;s Library (Unassigned Spares)</option>
                {decks.map((d) => <option key={d.name} value={d.name}>Assign to: {d.name}</option>)}
              </select>
              <button type="button" onClick={async () => { await onSaveScannedCard(matchedCard, selectedPrinting, foil, qty, targetDeck || null); onClose(); }} className="w-full arcane-btn py-2 rounded-xl font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"><Check className="w-4 h-4" /> Confirm &amp; Register Card</button>
            </div>
          </div>
        )}

        {!matchedCard && !showManualSearch && (
          <div className="text-center">
            <button type="button" onClick={() => setShowManualSearch(true)} className="text-[11px] text-[#B5A692] hover:text-[#F5C767] inline-flex items-center gap-1 cursor-pointer"><Search className="w-3 h-3" /> Or search card manually</button>
          </div>
        )}

        {showManualSearch && (
          <div className="space-y-1.5 pt-1 border-t border-[#3A2D22]">
            <div className="font-codex font-bold text-[#F5C767]">Manual Title Override</div>
            <ScryfallSearchBox placeholder="Type card name (e.g. Rhystic Study)..." currency={currency} onSelectCard={handleSelectMatchedCard} />
          </div>
        )}
      </div>
    </div>
  );
};
