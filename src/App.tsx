/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { fetchStoreConfig } from './api';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { OrderCalculator } from './components/OrderCalculator';
import { HowItWorks } from './components/HowItWorks';
import { MessageSellerModal } from './components/MessageSellerModal';
import { SellerPanelModal } from './components/SellerPanelModal';
import { DEFAULT_STORE_CONFIG, StoreConfig } from './types';

function Storefront() {
  const [config, setConfig] = useState<StoreConfig>(DEFAULT_STORE_CONFIG);
  const [loadingStore, setLoadingStore] = useState<boolean>(true);
  const [sellerToken, setSellerToken] = useState<string | null>(null);
  const [selectedAmount, setSelectedAmount] = useState<number>(1700);
  const [sellerModalOpen, setSellerModalOpen] = useState<boolean>(false);
  const [messageModalOpen, setMessageModalOpen] = useState<boolean>(false);
  const [messagePrefill, setMessagePrefill] = useState<{ username?: string; orderId?: string }>({});
  const initialAmountSynced = useRef<boolean>(false);

  const loadStore = useCallback(async () => {
    try {
      const liveConfig = await fetchStoreConfig();
      setConfig(liveConfig);

      if (!initialAmountSynced.current) {
        initialAmountSynced.current = true;
        setSelectedAmount((prev) => {
          if (
            liveConfig.availableStock >= liveConfig.minOrder &&
            prev > liveConfig.availableStock
          ) {
            const fittingPack = [10000, 4500, 1700, 800, 400, 100].find(
              (p) => p <= liveConfig.availableStock && p >= liveConfig.minOrder
            );
            return fittingPack ?? liveConfig.availableStock;
          }
          return prev;
        });
      }
    } catch (error) {
      console.warn('Could not fetch store config:', error);
    } finally {
      setLoadingStore(false);
    }
  }, []);

  useEffect(() => {
    loadStore();
    const onFocus = () => {
      loadStore();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [loadStore]);

  const scrollToOrder = () => {
    const el = document.getElementById('order');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const openMessageSeller = (prefill?: { username?: string; orderId?: string }) => {
    if (prefill) {
      setMessagePrefill(prefill);
    }
    setMessageModalOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#111216] text-zinc-100">
      <Header
        storeName={config.storeName}
        isOnline={config.isOnline}
        onOpenSellerPanel={() => setSellerModalOpen(true)}
        onOpenMessageSeller={() => openMessageSeller()}
        onNavigateOrder={scrollToOrder}
      />

      <main className="flex-1">
        <HeroSection
          config={config}
          isLoading={loadingStore}
          onStartOrder={scrollToOrder}
          onOpenSellerPanel={() => setSellerModalOpen(true)}
        />

        <OrderCalculator
          config={config}
          amount={selectedAmount}
          onAmountChange={setSelectedAmount}
          onStockUpdated={(nextStock) =>
            setConfig((prev) => ({ ...prev, availableStock: nextStock }))
          }
          onOpenMessageSeller={(prefill) => openMessageSeller(prefill)}
        />

        <HowItWorks />
      </main>

      <footer className="bg-[#111216] border-t border-[#393B3D] py-7">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-zinc-400">
          <p>
            {config.storeName} <span aria-hidden="true">·</span> Independent Robux storefront, not affiliated with Roblox Corporation.
          </p>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => openMessageSeller()}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Message Seller
            </button>
            <button
              type="button"
              onClick={() => setSellerModalOpen(true)}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Seller Settings
            </button>
          </div>
        </div>
      </footer>

      <MessageSellerModal
        isOpen={messageModalOpen}
        storeName={config.storeName}
        isOnline={config.isOnline}
        prefillUsername={messagePrefill.username}
        prefillOrderId={messagePrefill.orderId}
        onClose={() => setMessageModalOpen(false)}
      />

      <SellerPanelModal
        isOpen={sellerModalOpen}
        sellerToken={sellerToken}
        config={config}
        onTokenChange={setSellerToken}
        onConfigSaved={(updated) => setConfig(updated)}
        onStockUpdated={(nextStock) =>
          setConfig((prev) => ({ ...prev, availableStock: nextStock }))
        }
        onClose={() => setSellerModalOpen(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <Storefront />
    </ErrorBoundary>
  );
}
