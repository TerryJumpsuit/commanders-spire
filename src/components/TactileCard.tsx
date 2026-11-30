import React, { useState, useRef } from 'react';
import { motion } from 'framer-motion';
import { Sparkles, ArrowUpRight, Layers, CheckCircle2 } from 'lucide-react';

export type CardOwnershipBadge = 'in-spares' | 'in-other-deck' | 'planned-upgrade' | 'to-buy' | null;

export interface TactileCardProps {
  name: string;
  imageUrl?: string;
  priceLabel?: string;
  setBadge?: string;
  isFoil?: boolean;
  badgeType?: CardOwnershipBadge;
  badgeText?: string;
  draggable?: boolean;
  onDragEndCard?: (info: { point: { x: number; y: number } }) => void;
  onClick?: () => void;
  children?: React.ReactNode;
}

export const TactileCard: React.FC<TactileCardProps> = ({
  name,
  imageUrl,
  priceLabel,
  setBadge,
  isFoil = false,
  badgeType = null,
  badgeText,
  draggable = true,
  onDragEndCard,
  onClick,
  children
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [shimmerPos, setShimmerPos] = useState({ x: 50, y: 50 });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    setShimmerPos({ x, y });
  };

    const renderPin = () => {
    if (!badgeType) return null;
    if (badgeType === 'in-spares') {
      return (
        <span className="pin-brass px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide flex items-center gap-1">
          <Layers className="w-2.5 h-2.5" /> {badgeText || 'In Spares'}
        </span>
      );
    }
    if (badgeType === 'planned-upgrade') {
      return (
        <span className="pin-arcane-enamel px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide flex items-center gap-1">
          <ArrowUpRight className="w-2.5 h-2.5" /> {badgeText || 'Planned Upgrade'}
        </span>
      );
    }
    if (badgeType === 'in-other-deck') {
      return (
        <span className="pin-emerald-enamel px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide flex items-center gap-1">
          <CheckCircle2 className="w-2.5 h-2.5" /> {badgeText || 'Owned (Deck)'}
        </span>
      );
    }
    return (
      <span className="bg-rose-950/95 text-rose-200 border border-rose-500/80 px-2 py-0.5 rounded-full text-[10px] font-bold shadow-md">
        {badgeText || 'To Buy'}
      </span>
    );
  };

  return (
    <motion.div
      ref={cardRef}
      drag={draggable}
      dragSnapToOrigin
      dragElastic={0.18}
      onDragStart={() => setIsDragging(true)}
      onDragEnd={(_e, info) => {
        setIsDragging(false);
        if (onDragEndCard) onDragEndCard(info);
      }}
      whileHover={{ y: -4, scale: 1.02 }}
      whileDrag={{
        scale: 1.06,
        rotate: 2.5,
        zIndex: 60,
        boxShadow: '0 25px 45px -10px rgba(0, 0, 0, 0.9), 0 0 20px rgba(245, 199, 103, 0.25)'
      }}
      transition={{ type: 'spring', stiffness: 360, damping: 26 }}
      onMouseMove={handleMouseMove}
      onClick={onClick}
      style={
        {
          '--mouse-x': `${shimmerPos.x}%`,
          '--mouse-y': `${shimmerPos.y}%`,
          '--foil-x': `${shimmerPos.x}%`,
          '--foil-y': `${shimmerPos.y}%`
        } as React.CSSProperties
      }
      className={`relative select-none bg-[#1B1511] cardboard-edge overflow-hidden ${
        draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
      } ${isDragging ? 'ring-2 ring-[#F5C767]' : ''}`}
    >
      <div className="px-2.5 py-1.5 bg-[#1F1813]/95 border-b border-[#3A2D22] flex items-center justify-between gap-1.5 text-[11px]">
        <span className="font-semibold text-[#F3EAD8] truncate flex items-center gap-1">
          {name}
          {isFoil && <Sparkles className="w-3 h-3 text-[#F5C767] shrink-0" />}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {setBadge && (
            <span className="text-[9px] font-mono uppercase px-1.5 py-0.2 rounded bg-[#14100E] text-[#B5945B] border border-[#3E2F23]">
              {setBadge}
            </span>
          )}
          {priceLabel && <span className="font-mono font-bold text-[#68B684] codex-num">{priceLabel}</span>}
        </div>
      </div>

      <div className="relative">
        {imageUrl ? (
          <img src={imageUrl} alt={name} draggable={false} className="w-full h-auto block pointer-events-none" />
        ) : (
          <div className="h-64 bg-[#14100E] flex items-center justify-center text-xs text-[#B5A692] p-4 text-center font-codex">
            {name}
          </div>
        )}
        <div className="absolute inset-0 paper-grain-sheen pointer-events-none" />
        {isFoil && <div className="absolute inset-0 foil-shimmer-overlay pointer-events-none" />}
        {badgeType && <div className="absolute top-2 right-2 z-20 pointer-events-none">{renderPin()}</div>}
      </div>

      {children && <div className="relative z-20">{children}</div>}
    </motion.div>
  );
};
