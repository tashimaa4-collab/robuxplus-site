import React from 'react';
import { MessageSquare } from 'lucide-react';
import { RobuxIcon } from './RobuxIcon';

interface HeaderProps {
  storeName: string;
  isOnline?: boolean;
  onOpenSellerPanel: () => void;
  onOpenMessageSeller: () => void;
  onNavigateOrder: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  storeName,
  isOnline = true,
  onOpenSellerPanel,
  onOpenMessageSeller,
  onNavigateOrder,
}) => {
  return (
    <header className="sticky top-0 z-30 bg-[#191B1F] border-b border-[#393B3D]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-4">
        {/* Zone 1: Brand Wordmark with authentic Robux icon & Status */}
        <div className="flex items-center gap-3 shrink-0">
          <a
            href="#top"
            className="inline-flex items-center gap-2 text-lg font-bold tracking-tight text-white whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B731] rounded"
          >
            <RobuxIcon className="w-5 h-5 text-[#F5B731] shrink-0" />
            <span>{storeName}</span>
          </a>

          {/* Online / Offline status badge */}
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
              isOnline
                ? 'bg-[#0D261D] text-[#00C47C] border-[#00B06F]/50 shadow-[0_0_10px_rgba(0,196,124,0.15)]'
                : 'bg-zinc-800 text-zinc-300 border-zinc-700'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isOnline ? 'bg-[#00C47C] animate-pulse' : 'bg-red-400'
              }`}
            />
            <span>{isOnline ? 'Online' : 'Offline'}</span>
          </span>
        </div>

        {/* Zone 2: Concise Single-Line Nav Links */}
        <nav
          aria-label="Primary navigation"
          className="hidden sm:flex items-center gap-7 text-sm font-medium text-zinc-300"
        >
          <a
            href="#order"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Buy Robux
          </a>
          <a
            href="#how-it-works"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Delivery Info
          </a>
          <button
            type="button"
            onClick={onOpenMessageSeller}
            className="inline-flex items-center gap-1.5 hover:text-[#F5B731] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#F5B731]" />
            <span>Message Seller</span>
          </button>
          <button
            type="button"
            onClick={onOpenSellerPanel}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Seller Settings
          </button>
        </nav>

        {/* Zone 3: Primary CTA + mobile message button */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenMessageSeller}
            aria-label="Message Seller"
            className="sm:hidden p-2 text-[#F5B731] bg-[#232527] border border-[#393B3D] hover:border-[#F5B731] rounded-md transition-colors cursor-pointer"
          >
            <MessageSquare className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onNavigateOrder}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#00B06F] hover:bg-[#00C47C] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B06F]"
          >
            Order Robux
          </button>
        </div>
      </div>
    </header>
  );
};
