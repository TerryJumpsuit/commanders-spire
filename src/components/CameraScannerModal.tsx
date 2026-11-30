import React, { useState, useRef, useEffect } from 'react';
import { Camera, X, Check, Upload, RefreshCw } from 'lucide-react';
import type { CurrencyCode, DeckRecord, ScryfallCacheEntry } from '../db/ledgerDb';
import { ScryfallSearchBox } from './ScryfallSearchBox';
import { fetchCardPrintings, formatMoney, type CardPrintingOption } from '../services/scryfallService';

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
  const [cameraError, setCameraError] = useState('');
  const [snapshotUrl, setSnapshotUrl] = useState('');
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
    if (!isOpen) { stopCamera(); setSnapshotUrl(''); setMatchedCard(null); }
  }, [isOpen]);

  const startCamera = async () => {
    setCameraError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      streamRef.current = stream;
      setCameraActive(true);
    } catch {
      setCameraError('Camera permission blocked — tap "Mobile Snap / Upload" or type the card name below.');
    }
  };

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraActive(false);
  };

  const captureFrame = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 480;
    canvas.getContext('2d')?.drawImage(videoRef.current, 0, 0);
    setSnapshotUrl(canvas.toDataURL('image/jpeg', 0.85));
    stopCamera();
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
            <div className="relative rounded-lg overflow-hidden">
              <video ref={videoRef} className="w-full max-h-56 object-cover" playsInline muted />
              <div className="absolute inset-x-6 top-4 h-10 border-2 border-dashed border-[#F5C767] rounded-lg pointer-events-none flex items-center justify-center text-[10px] text-[#F5C767] bg-black/40">Align Card Title Bar Here</div>
              <button type="button" onClick={captureFrame} className="mt-2 arcane-btn px-4 py-1.5 rounded-lg font-bold cursor-pointer">Capture Card</button>
            </div>
          ) : snapshotUrl ? (
            <div className="space-y-2">
              <img src={snapshotUrl} alt="Captured card" className="max-h-48 mx-auto rounded-lg border border-[#B5945B]" />
              <button type="button" onClick={() => { setSnapshotUrl(''); startCamera(); }} className="px-3 py-1 rounded-lg bg-[#241B17] text-[#F5C767] inline-flex items-center gap-1 cursor-pointer"><RefreshCw className="w-3 h-3" /> Retake Photo</button>
            </div>
          ) : (
            <div className="flex flex-wrap justify-center gap-2.5 py-2">
              <button type="button" onClick={startCamera} className="arcane-btn px-3.5 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer"><Camera className="w-4 h-4" /> Open Live Camera</button>
              <label className="px-3.5 py-2 rounded-xl bg-[#241B17] border border-[#7C643E] text-[#F3EAD8] font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-4 h-4 text-[#F5C767]" /> Mobile Snap / Upload
                <input type="file" accept="image/*" capture="environment" onChange={(e) => { const f = e.target.files?.item(0); if (f) setSnapshotUrl(URL.createObjectURL(f)); }} className="hidden" />
              </label>
            </div>
          )}
          {cameraError && <p className="text-rose-400 text-[11px]">{cameraError}</p>}
        </div>

        <div className="space-y-1.5">
          <div className="font-codex font-bold text-[#F5C767]">Confirm Scanned Card Title</div>
          <ScryfallSearchBox placeholder="Type scanned card name (e.g. Rhystic Study)..." currency={currency} onSelectCard={handleSelectMatchedCard} />
        </div>

        {matchedCard && (
          <div className="bg-[#16110E] border border-[#B5945B]/60 rounded-xl p-3 flex gap-3 items-start">
            {activeImg && <img src={activeImg} alt={matchedCard.displayName} className="w-24 rounded-lg border border-[#4A3828] shrink-0" />}
            <div className="flex-1 space-y-2">
              <div className="font-codex font-bold text-sm text-[#F5C767]">{matchedCard.displayName}</div>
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
              <button type="button" onClick={async () => { await onSaveScannedCard(matchedCard, selectedPrinting, foil, qty, targetDeck || null); onClose(); }} className="w-full arcane-btn py-2 rounded-xl font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"><Check className="w-4 h-4" /> Register Scanned Card</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
