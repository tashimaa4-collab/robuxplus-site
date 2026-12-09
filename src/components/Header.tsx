import React from 'react';
import { RobuxIcon } from './RobuxIcon';

interface HeaderProps {
  storeName: string;
  onOpenSellerPanel: () => void;
  onNavigateOrder: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  storeName,
  onOpenSellerPanel,
  onNavigateOrder,
}) => {
  return (
    <header className="sticky top-0 z-30 bg-[#191B1F] border-b border-[#393B3D]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark with authentic Robux icon */}
        <a
          href="#top"
          className="inline-flex items-center gap-2 text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B731] rounded"
        >
          <RobuxIcon className="w-5 h-5 text-[#F5B731] shrink-0" />
          <span>{storeName}</span>
        </a>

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
            onClick={onOpenSellerPanel}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Seller Settings
          </button>
        </nav>

        {/* Zone 3: 1 Primary CTA */}
        <div className="flex items-center shrink-0">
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
