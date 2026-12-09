import React from 'react';
import { RobuxIcon } from './RobuxIcon';
import { StoreConfig, formatPhpShort, formatRobux } from '../types';

interface HeroSectionProps {
  config: StoreConfig;
  isLoading: boolean;
  onStartOrder: () => void;
  onOpenSellerPanel: () => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  config,
  isLoading,
  onStartOrder,
  onOpenSellerPanel,
}) => {
  const inStock = config.availableStock >= config.minOrder;
  const phpPer100 = config.ratePer1k / 10;
  const usdPer100 = phpPer100 / (config.phpPerUsd || 58);

  return (
    <section
      id="top"
      className="py-6 sm:py-8 border-b border-[#393B3D] bg-[#191B1F]"
    >
      <div className="max-w-5xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#393B3D]">
          <div className="flex items-start sm:items-center gap-3.5">
            <RobuxIcon variant="coin" className="w-11 h-11 shrink-0 mt-0.5 sm:mt-0" />
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                Buy Robux Direct
              </h1>
              <p className="text-sm text-zinc-300 mt-0.5">
                ₱{formatPhpShort(phpPer100)} per 100 Robux (~${usdPer100.toFixed(2)} USD) · Sent straight via Robux Plus.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={onOpenSellerPanel}
              className="sm:hidden text-xs font-medium text-zinc-300 hover:text-white underline underline-offset-4 cursor-pointer whitespace-nowrap"
            >
              Seller Settings
            </button>
            <button
              type="button"
              onClick={onStartOrder}
              className="hidden sm:inline-flex px-4 py-2 text-sm font-semibold text-white bg-[#00B06F] hover:bg-[#00C47C] rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              Choose Amount
            </button>
          </div>
        </div>

        {/* Live Store Info Bar */}
        <div className="pt-5 grid grid-cols-2 lg:grid-cols-4 gap-5">
          <div>
            <p className="text-xs font-medium text-zinc-400 mb-1">Stock Left</p>
            {isLoading ? (
              <p className="text-base font-mono text-zinc-500">Loading...</p>
            ) : (
              <div className="flex items-center gap-1.5">
                <RobuxIcon className={`w-4 h-4 shrink-0 ${inStock ? 'text-[#F5B731]' : 'text-red-400'}`} />
                <p
                  className={`text-lg font-bold font-mono tabular-nums ${
                    inStock ? 'text-white' : 'text-red-400'
                  }`}
                >
                  {inStock ? formatRobux(config.availableStock) : 'Out of Stock'}
                </p>
              </div>
            )}
          </div>

          <div>
            <p className="text-xs font-medium text-zinc-400 mb-1">Rate</p>
            <p className="text-lg font-bold text-white font-mono tabular-nums">
              ₱{formatPhpShort(phpPer100)}{' '}
              <span className="text-xs font-normal text-zinc-400 font-sans">/ 100 R$</span>
            </p>
            <p className="text-xs font-mono tabular-nums text-zinc-400">
              ~${usdPer100.toFixed(2)} USD
            </p>
          </div>

          <div>
            <p className="text-xs font-medium text-zinc-400 mb-1">Payments</p>
            <p className="text-sm font-semibold text-white">GCash &amp; BEP20</p>
            <p className="text-xs text-zinc-400 mt-0.5">BNB or USDT (BSC)</p>
          </div>

          <div>
            <p className="text-xs font-medium text-zinc-400 mb-1">Seller Facebook</p>
            {config.contactHandle.startsWith('http://') || config.contactHandle.startsWith('https://') ? (
              <a
                href={config.contactHandle}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-medium text-[#F5B731] hover:underline truncate block"
                title={config.contactHandle}
              >
                {config.contactHandle}
              </a>
            ) : config.contactHandle.includes('facebook.com') || config.contactHandle.includes('fb.com') ? (
              <a
                href={`https://${config.contactHandle.replace(/^https?:\/\//, '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-medium text-[#F5B731] hover:underline truncate block"
                title={config.contactHandle}
              >
                {config.contactHandle}
              </a>
            ) : (
              <p className="text-sm font-medium text-zinc-200 truncate" title={config.contactHandle}>
                {config.contactHandle}
              </p>
            )}
            <p className="text-xs text-zinc-400 mt-0.5">Support, follow &amp; vouches</p>
          </div>
        </div>
      </div>
    </section>
  );
};
