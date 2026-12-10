import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ImagePlus,
  Maximize2,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  createOrder,
  fetchOrderStatus,
  fetchRobloxUser,
  fetchStoreConfig,
  OrderStatusInfo,
  RobloxLookupResult,
  RobloxUser,
  submitReceipt,
} from '../api';
import { RobuxIcon } from './RobuxIcon';
import {
  PaymentMethodType,
  RobuxOrder,
  StoreConfig,
  calculatePricePhp,
  calculateUsdFromPhp,
  formatPhpShort,
  formatRobux,
} from '../types';

interface OrderCalculatorProps {
  config: StoreConfig;
  amount: number;
  onAmountChange: (val: number) => void;
  onStockUpdated: (nextStock: number) => void;
  onOpenMessageSeller?: (prefill?: { username?: string; orderId?: string }) => void;
}

const PACK_OPTIONS = [100, 400, 800, 1700, 4500, 10000];
const MAX_SCREENSHOT_CHARS = 210000;
const LAST_ORDER_STORAGE_KEY = 'robuxplus_last_order';

async function compressReceiptImage(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('READ_FAILED'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('IMAGE_INVALID'));
    image.src = dataUrl;
  });

  const maxWidth = 720;
  const scale = img.width > maxWidth ? maxWidth / img.width : 1;
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE');
  ctx.drawImage(img, 0, 0, width, height);

  let compressed = canvas.toDataURL('image/jpeg', 0.65);
  if (compressed.length > 200000) {
    compressed = canvas.toDataURL('image/jpeg', 0.45);
  }
  if (compressed.length > MAX_SCREENSHOT_CHARS) {
    const smallerCanvas = document.createElement('canvas');
    smallerCanvas.width = Math.max(1, Math.round(width * 0.65));
    smallerCanvas.height = Math.max(1, Math.round(height * 0.65));
    const smallCtx = smallerCanvas.getContext('2d');
    if (smallCtx) {
      smallCtx.drawImage(img, 0, 0, smallerCanvas.width, smallerCanvas.height);
      compressed = smallerCanvas.toDataURL('image/jpeg', 0.45);
    }
  }

  if (compressed.length > MAX_SCREENSHOT_CHARS) {
    throw new Error('IMAGE_TOO_LARGE');
  }
  return compressed;
}

export const OrderCalculator: React.FC<OrderCalculatorProps> = ({
  config,
  amount,
  onAmountChange,
  onStockUpdated,
  onOpenMessageSeller,
}) => {
  const [buyerCurrency, setBuyerCurrency] = useState<'PHP' | 'USD'>('PHP');
  const [robloxUsername, setRobloxUsername] = useState('');
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType>('GCash');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [completedOrder, setCompletedOrder] = useState<RobuxOrder | null>(() => {
    try {
      const saved = localStorage.getItem(LAST_ORDER_STORAGE_KEY);
      if (!saved) return null;
      return JSON.parse(saved) as RobuxOrder;
    } catch {
      return null;
    }
  });
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [copiedSlip, setCopiedSlip] = useState(false);
  const [copiedTarget, setCopiedTarget] = useState(false);

  // Payment proof / receipt & status lookup state
  const [rightMode, setRightMode] = useState<'order' | 'lookup_receipt'>('order');
  const [manualOrderId, setManualOrderId] = useState('');
  const [lookupStatus, setLookupStatus] = useState<OrderStatusInfo | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [manualUsername, setManualUsername] = useState('');
  const [manualMethod, setManualMethod] = useState<PaymentMethodType>('GCash');
  const [manualAmountLabel, setManualAmountLabel] = useState('');
  const [proofMessage, setProofMessage] = useState('');
  const [screenshotData, setScreenshotData] = useState<string | null>(null);
  const [screenshotError, setScreenshotError] = useState<string | null>(null);
  const [sendingReceipt, setSendingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [sentReceiptId, setSentReceiptId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Roblox Avatar & Display Name lookup state
  const [robloxLookupLoading, setRobloxLookupLoading] = useState(false);
  const [robloxLookupResult, setRobloxLookupResult] = useState<RobloxLookupResult | null>(null);
  const [robloxLookupError, setRobloxLookupError] = useState<string | null>(null);
  const [selectedRobloxUser, setSelectedRobloxUser] = useState<RobloxUser | null>(null);

  // Order slip avatar cache
  const [slipAvatarUrl, setSlipAvatarUrl] = useState<string | null>(null);

  // 15-Minute Countdown timer state for pending orders
  const [timeRemainingSeconds, setTimeRemainingSeconds] = useState<number | null>(null);

  // Center-screen enlarged payment & verification modal
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);

  useEffect(() => {
    try {
      if (completedOrder) {
        localStorage.setItem(LAST_ORDER_STORAGE_KEY, JSON.stringify(completedOrder));
      } else {
        localStorage.removeItem(LAST_ORDER_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [completedOrder]);

  // Debounced Roblox Username & Display Name lookup
  useEffect(() => {
    const clean = robloxUsername.trim().replace(/^@/, '');
    if (clean.length < 3) {
      setRobloxLookupResult(null);
      setRobloxLookupError(null);
      setRobloxLookupLoading(false);
      setSelectedRobloxUser(null);
      return;
    }

    if (selectedRobloxUser && selectedRobloxUser.username.toLowerCase() === clean.toLowerCase()) {
      return;
    }

    setRobloxLookupLoading(true);
    setRobloxLookupError(null);

    const timer = window.setTimeout(async () => {
      try {
        const res = await fetchRobloxUser(clean);
        setRobloxLookupResult(res);
        if (res.exactMatch) {
          setSelectedRobloxUser(res.exactMatch);
        } else if (res.matches.length === 1) {
          setSelectedRobloxUser(res.matches[0]);
        } else {
          // Multiple accounts with this display name
          setSelectedRobloxUser(null);
        }
      } catch (err) {
        setRobloxLookupResult(null);
        setSelectedRobloxUser(null);
        setRobloxLookupError(
          err instanceof Error && err.message.includes('404')
            ? `No Roblox player found matching "${clean}".`
            : 'Could not lookup Roblox account.'
        );
      } finally {
        setRobloxLookupLoading(false);
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [robloxUsername]);

  // 15-Minute Countdown Timer Hook for Pending Orders
  useEffect(() => {
    if (!completedOrder || completedOrder.status !== 'Pending') {
      setTimeRemainingSeconds(null);
      return;
    }

    const updateTimer = () => {
      const createdMs = new Date(completedOrder.createdAt).getTime();
      const expiryMs = createdMs + 15 * 60 * 1000;
      const diffSec = Math.max(0, Math.floor((expiryMs - Date.now()) / 1000));
      setTimeRemainingSeconds(diffSec);

      if (diffSec === 0 && completedOrder.status === 'Pending') {
        refreshCompletedOrderStatus(completedOrder.id, false);
      }
    };

    updateTimer();
    const interval = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(interval);
  }, [completedOrder?.id, completedOrder?.createdAt, completedOrder?.status]);

  // Fetch avatar for order slip if not already loaded
  useEffect(() => {
    if (!completedOrder?.robloxUsername) {
      setSlipAvatarUrl(null);
      return;
    }
    if (selectedRobloxUser?.avatarUrl && selectedRobloxUser.username.toLowerCase() === completedOrder.robloxUsername.toLowerCase()) {
      setSlipAvatarUrl(selectedRobloxUser.avatarUrl);
      return;
    }
    let cancelled = false;
    void fetchRobloxUser(completedOrder.robloxUsername).then((res) => {
      if (!cancelled && res.exactMatch?.avatarUrl) {
        setSlipAvatarUrl(res.exactMatch.avatarUrl);
      }
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [completedOrder?.robloxUsername, selectedRobloxUser]);

  const refreshCompletedOrderStatus = async (orderId: string, showSpinner = false) => {
    if (showSpinner) setCheckingStatus(true);
    try {
      const info = await fetchOrderStatus(orderId);
      setCompletedOrder((prev) =>
        prev && prev.id === orderId ? { ...prev, status: info.status } : prev
      );
    } catch (error) {
      if (error instanceof Error && error.message.includes('was not found')) {
        setCompletedOrder(null);
      }
    } finally {
      if (showSpinner) setCheckingStatus(false);
    }
  };

  useEffect(() => {
    if (!completedOrder) return;
    refreshCompletedOrderStatus(completedOrder.id, false);
    if (completedOrder.status !== 'Pending') return;

    const timer = window.setInterval(() => {
      refreshCompletedOrderStatus(completedOrder.id, false);
    }, 4000);

    const onFocus = () => {
      refreshCompletedOrderStatus(completedOrder.id, false);
    };
    window.addEventListener('focus', onFocus);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [completedOrder?.id, completedOrder?.status]);

  const handleLookupOrderStatus = async () => {
    setLookupError(null);
    setLookupStatus(null);
    const cleanId = manualOrderId.trim();
    if (!cleanId) {
      setLookupError('Enter your Order ID first.');
      return;
    }
    setLookingUp(true);
    try {
      const info = await fetchOrderStatus(cleanId);
      setLookupStatus(info);
    } catch (error) {
      setLookupError(error instanceof Error ? error.message : 'Order not found.');
    } finally {
      setLookingUp(false);
    }
  };

  const outOfStock = config.availableStock < config.minOrder;
  const maxPerOrderCap = 100000;
  const maxAllowed = Math.max(config.minOrder, Math.min(maxPerOrderCap, config.availableStock));
  const safeSliderValue = outOfStock
    ? config.minOrder
    : Math.max(config.minOrder, Math.min(maxAllowed, amount || config.minOrder));

  const numericAmount = Math.max(0, Math.round(amount || 0));
  const exceedsStock = numericAmount > config.availableStock;
  const belowMin = numericAmount < config.minOrder;
  const invalidAmount = outOfStock || exceedsStock || belowMin;

  const phpPer100 = config.ratePer1k / 10;
  const totalPhp = calculatePricePhp(numericAmount, config.ratePer1k);
  const totalUsd = calculateUsdFromPhp(totalPhp, config.phpPerUsd);

  const handleAmountInput = (raw: string) => {
    if (raw.trim() === '') {
      onAmountChange(0);
      return;
    }
    const parsed = parseInt(raw.replace(/[^\d]/g, ''), 10);
    if (Number.isNaN(parsed)) {
      onAmountChange(0);
      return;
    }
    onAmountChange(Math.min(maxPerOrderCap, Math.max(0, parsed)));
  };

  const handlePaymentSelect = (method: PaymentMethodType) => {
    setPaymentMethod(method);
    if (method === 'Binance') {
      setBuyerCurrency('USD');
    } else {
      setBuyerCurrency('PHP');
    }
  };

  const resetReceiptDraft = () => {
    setProofMessage('');
    setScreenshotData(null);
    setScreenshotError(null);
    setReceiptError(null);
    setSentReceiptId(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (outOfStock) {
      setFormError('Store is currently out of stock. Check back soon.');
      return;
    }
    if (belowMin) {
      setFormError(`Minimum order is ${formatRobux(config.minOrder)} R$.`);
      return;
    }
    if (exceedsStock) {
      setFormError(
        `Not enough stock. Only ${formatRobux(config.availableStock)} R$ left.`
      );
      return;
    }

    const cleanUser = robloxUsername.trim();
    const cleanNote = note.trim().slice(0, 160);

    if (cleanUser.length < 3 || cleanUser.length > 30) {
      setFormError('Enter your valid Roblox username (3–30 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const result = await createOrder({
        robloxUsername: cleanUser,
        note: cleanNote,
        desiredRobux: numericAmount,
        paymentMethod,
        buyerCurrency,
      });

      onStockUpdated(result.availableStock);
      setCompletedOrder(result.order);
      setPaymentModalOpen(true);
      setCopiedSlip(false);
      setCopiedTarget(false);
      resetReceiptDraft();
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Could not save order. Please try again.'
      );
      try {
        const latest = await fetchStoreConfig();
        onStockUpdated(latest.availableStock);
      } catch {
        // ignore background stock refresh error
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectScreenshot = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setScreenshotError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setScreenshotError('Please upload an image file (JPG, PNG, or WEBP).');
      return;
    }
    try {
      const compressed = await compressReceiptImage(file);
      setScreenshotData(compressed);
    } catch (err) {
      if (err instanceof Error && err.message === 'IMAGE_TOO_LARGE') {
        setScreenshotError('Image is still too large after compression. Crop it smaller and try again.');
      } else {
        setScreenshotError('Could not process that image. Try a JPG or PNG screenshot.');
      }
      setScreenshotData(null);
    }
  };

  const handleSendReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    setReceiptError(null);
    setSentReceiptId(null);

    const targetOrderId = (completedOrder ? completedOrder.id : manualOrderId).trim();
    const targetUsername = (completedOrder ? completedOrder.robloxUsername : manualUsername).trim();
    const targetMethod = completedOrder ? completedOrder.paymentMethod : manualMethod;

    let targetAmountLabel = manualAmountLabel.trim();
    if (completedOrder) {
      const orderPhp = calculatePricePhp(completedOrder.desiredRobux, config.ratePer1k);
      const orderUsd = calculateUsdFromPhp(orderPhp, config.phpPerUsd);
      targetAmountLabel = `₱${orderPhp.toFixed(2)} (~$${orderUsd.toFixed(2)} USD)`;
    }

    const cleanMessage = proofMessage.trim();

    if (!/^[a-zA-Z0-9_\-]+$/.test(targetOrderId)) {
      setReceiptError('Enter a valid Order ID (e.g. RP-1234-ABCD).');
      return;
    }
    if (targetUsername.length < 1 || targetUsername.length > 30) {
      setReceiptError('Enter your Roblox username (1–30 characters).');
      return;
    }
    if (targetAmountLabel.length < 1 || targetAmountLabel.length > 60) {
      setReceiptError('Enter the amount you paid (e.g. ₱250 or $4.31 USDT).');
      return;
    }
    if (cleanMessage.length < 1 || cleanMessage.length > 500) {
      setReceiptError('Enter your Reference No., BEP20 TxID, or payment message.');
      return;
    }

    setSendingReceipt(true);
    try {
      const result = await submitReceipt({
        orderId: targetOrderId,
        robloxUsername: targetUsername.slice(0, 30),
        paymentMethod: targetMethod,
        amountLabel: targetAmountLabel.slice(0, 60),
        message: cleanMessage.slice(0, 500),
        screenshotData:
          screenshotData && screenshotData.startsWith('data:image/') ? screenshotData : undefined,
      });
      setSentReceiptId(result.id);
      setProofMessage('');
      setScreenshotData(null);
      setScreenshotError(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch (error) {
      setReceiptError(
        error instanceof Error ? error.message : 'Could not send payment proof. Please try again.'
      );
    } finally {
      setSendingReceipt(false);
    }
  };

  const buildSlipText = (order: RobuxOrder) => {
    const orderPhp = calculatePricePhp(order.desiredRobux, config.ratePer1k);
    const orderUsd = calculateUsdFromPhp(orderPhp, config.phpPerUsd);
    const methodLabel =
      order.paymentMethod === 'Binance' ? 'BNB / USDT (BEP20)' : 'GCash (PHP)';
    return [
      `${config.storeName} — Robux Order`,
      `Order ID: ${order.id}`,
      `Roblox Username: ${order.robloxUsername}`,
      order.note ? `Note: ${order.note}` : null,
      `Robux Amount: ${formatRobux(order.desiredRobux)} R$`,
      `Payment Method: ${methodLabel} (${order.paymentTarget})`,
      `Total Due: ₱${orderPhp.toFixed(2)} (~$${orderUsd.toFixed(2)} USD)`,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleCopySlip = async () => {
    if (!completedOrder) return;
    try {
      await navigator.clipboard.writeText(buildSlipText(completedOrder));
      setCopiedSlip(true);
      setTimeout(() => setCopiedSlip(false), 2500);
    } catch {
      setCopiedSlip(false);
    }
  };

  const handleCopyTarget = async (target: string) => {
    try {
      await navigator.clipboard.writeText(target);
      setCopiedTarget(true);
      setTimeout(() => setCopiedTarget(false), 2000);
    } catch {
      setCopiedTarget(false);
    }
  };

  const getOrderPaymentParts = (order: RobuxOrder) => {
    if (order.paymentMethod === 'GCash') {
      const match = order.paymentTarget.match(/^(.+?)\s*\(([^)]+)\)$/);
      if (match) {
        return {
          accountNumber: match[1].trim(),
          accountName: match[2].trim(),
          label: 'GCash',
        };
      }
      return {
        accountNumber: order.paymentTarget,
        accountName: config.gcashName || 'GCash Account',
        label: 'GCash',
      };
    }
    return {
      accountNumber: order.paymentTarget,
      accountName: config.binanceNote || 'BNB / USDT (BEP20 / BSC Network)',
      label: 'BNB / USDT (BEP20)',
    };
  };

  return (
    <section id="order" className="py-8 sm:py-10 bg-[#111216]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6">
        {!config.isOnline && (
          <div className="mb-5 p-4 rounded-lg bg-red-950/35 border border-red-800/60 flex items-start gap-3">
            <span className="w-2.5 h-2.5 rounded-full bg-red-400 mt-1.5 shrink-0" />
            <div>
              <p className="text-sm font-bold text-red-200">Shop is Currently Offline</p>
              <p className="text-xs text-red-300/85 mt-0.5">
                {config.offlineMessage ||
                  'The seller is currently away. You can still place an order or message the seller in-app, and delivery will happen once back online.'}
              </p>
            </div>
          </div>
        )}
        <div className="mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              Select Robux Package
            </h2>
            <p className="text-sm text-zinc-400 mt-1">
              Pick a package or enter a custom amount. Prices auto-convert between PHP and USD.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1 p-1 bg-[#191B1F] border border-[#393B3D] rounded-md">
              <button
                type="button"
                onClick={() => setBuyerCurrency('PHP')}
                className={`px-3 py-1 text-xs font-semibold rounded transition-colors cursor-pointer ${
                  buyerCurrency === 'PHP'
                    ? 'bg-[#F5B731] text-[#111216]'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                PHP (₱)
              </button>
              <button
                type="button"
                onClick={() => setBuyerCurrency('USD')}
                className={`px-3 py-1 text-xs font-semibold rounded transition-colors cursor-pointer ${
                  buyerCurrency === 'USD'
                    ? 'bg-[#F5B731] text-[#111216]'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                USD ($)
              </button>
            </div>
            <p className="text-sm font-mono tabular-nums text-zinc-300 hidden sm:flex items-center gap-1.5">
              <span>Stock:</span>
              <RobuxIcon className={`w-4 h-4 ${outOfStock ? 'text-red-400' : 'text-[#F5B731]'}`} />
              <span className={outOfStock ? 'font-bold text-red-400' : 'font-bold text-white'}>
                {formatRobux(config.availableStock)}
              </span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Robux Package Grid + Custom Slider */}
          <div className="lg:col-span-7 bg-[#191B1F] rounded-lg border border-[#393B3D] p-5 sm:p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <span className="text-sm font-semibold text-white">Robux Packs</span>
              <span className="text-xs text-zinc-400 font-mono tabular-nums">
                ₱{formatPhpShort(phpPer100)} / 100 R$ <span aria-hidden="true">·</span> $1 ≈ ₱{config.phpPerUsd}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-6">
              {PACK_OPTIONS.map((preset) => {
                const disabled = preset > config.availableStock;
                const active = numericAmount === preset && !outOfStock;
                const packPhp = calculatePricePhp(preset, config.ratePer1k);
                const packUsd = calculateUsdFromPhp(packPhp, config.phpPerUsd);
                return (
                  <button
                    key={preset}
                    type="button"
                    disabled={disabled}
                    onClick={() => onAmountChange(preset)}
                    className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      active
                        ? 'bg-[#2C2618] border-[#F5B731] text-white'
                        : 'bg-[#232527] border-[#393B3D] text-zinc-200 hover:border-zinc-400'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <RobuxIcon variant="coin" className="w-6 h-6 shrink-0" />
                      <span className="text-lg font-bold font-mono tabular-nums text-white">
                        {formatRobux(preset)}
                      </span>
                    </div>
                    {buyerCurrency === 'PHP' ? (
                      <>
                        <p className="text-sm font-mono tabular-nums font-bold text-[#F5B731]">
                          ₱{formatPhpShort(packPhp)}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-zinc-400">
                          ~${packUsd.toFixed(2)} USD
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="text-sm font-mono tabular-nums font-bold text-[#F5B731]">
                          ${packUsd.toFixed(2)} USD
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-zinc-400">
                          ₱{formatPhpShort(packPhp)} PHP
                        </p>
                      </>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Custom Amount Input & Slider */}
            <div className="pt-5 border-t border-[#393B3D]">
              <div className="flex items-center justify-between gap-4 mb-2.5">
                <label htmlFor="robux-amount-input" className="text-sm font-semibold text-white">
                  Or Custom Robux Amount
                </label>
                <span className="text-xs text-zinc-400 font-mono tabular-nums">
                  Max {formatRobux(config.availableStock)} R$
                </span>
              </div>

              <div className="relative mb-3">
                <input
                  id="robux-amount-input"
                  type="number"
                  min={config.minOrder}
                  max={maxPerOrderCap}
                  step={50}
                  disabled={outOfStock}
                  value={amount === 0 ? '' : amount}
                  onChange={(e) => handleAmountInput(e.target.value)}
                  className={`w-full px-4 py-3 pr-14 text-2xl font-bold font-mono tabular-nums text-white bg-[#232527] border rounded-md focus:outline-none focus:ring-2 disabled:opacity-50 ${
                    exceedsStock
                      ? 'border-red-500 focus:ring-red-500'
                      : 'border-[#393B3D] focus:ring-[#F5B731]'
                  }`}
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 text-[#F5B731]">
                  <RobuxIcon className="w-5 h-5" />
                </span>
              </div>

              {exceedsStock && !outOfStock && (
                <p role="alert" className="text-xs font-medium text-red-400 mb-3">
                  Amount exceeds available stock ({formatRobux(config.availableStock)} R$ left).
                </p>
              )}

              <input
                type="range"
                aria-label="Select Robux amount"
                min={config.minOrder}
                max={maxAllowed}
                step={50}
                disabled={outOfStock}
                value={safeSliderValue}
                onChange={(e) => onAmountChange(Number(e.target.value))}
                className="w-full accent-[#F5B731] cursor-pointer mb-5 disabled:opacity-50"
              />

              <div className="pt-4 border-t border-[#393B3D] flex items-baseline justify-between gap-4">
                <div>
                  <p className="text-xs text-zinc-400">You Receive</p>
                  <p className="inline-flex items-center gap-1.5 text-lg font-mono tabular-nums font-bold text-white mt-0.5">
                    <RobuxIcon className="w-4 h-4 text-[#F5B731]" />
                    <span>{formatRobux(numericAmount)}</span>
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-zinc-400">Total to Pay</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-[#F5B731] mt-0.5">
                    {buyerCurrency === 'PHP'
                      ? `₱${totalPhp.toFixed(2)}`
                      : `$${totalUsd.toFixed(2)} USD`}
                  </p>
                  <p className="text-xs font-mono tabular-nums text-zinc-400">
                    {buyerCurrency === 'PHP'
                      ? `~$${totalUsd.toFixed(2)} USD`
                      : `₱${totalPhp.toFixed(2)} PHP`}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Checkout Form, Receipt Sender, or Order Slip */}
          <div className="lg:col-span-5 bg-[#191B1F] rounded-lg border border-[#393B3D] p-5 sm:p-6">
            {!completedOrder ? (
              rightMode === 'order' ? (
                <form onSubmit={handleCreateOrder} className="space-y-4">
                  <div>
                    <h3 className="text-lg font-bold text-white">Order Details</h3>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Pay via GCash or BNB/USDT (BEP20), then upload your payment proof right here.
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="roblox-username"
                        className="block text-sm font-medium text-zinc-200"
                      >
                        Roblox Username
                      </label>
                      {robloxLookupLoading && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#F5B731]">
                          <RefreshCw className="w-3 h-3 animate-spin" />
                          <span>Checking player...</span>
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="roblox-username"
                        type="text"
                        required
                        maxLength={30}
                        placeholder="e.g. Builderman (type username or display name)"
                        value={robloxUsername}
                        onChange={(e) => {
                          const val = e.target.value;
                          setRobloxUsername(val);
                          if (selectedRobloxUser && selectedRobloxUser.username.toLowerCase() !== val.trim().toLowerCase()) {
                            setSelectedRobloxUser(null);
                          }
                        }}
                        className="w-full px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731]"
                      />
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-1">
                      Type your <strong>Roblox username</strong> (e.g. @builderman). If you type a display name, choose your account below.
                    </p>

                    {/* Confirmed Avatar Preview Card */}
                    {selectedRobloxUser && (
                      <div className="mt-2.5 p-3 rounded-lg bg-[#14231E] border border-[#00B06F] flex items-center justify-between gap-3 animate-fadeIn">
                        <div className="flex items-center gap-3 min-w-0">
                          {selectedRobloxUser.avatarUrl ? (
                            <img
                              src={selectedRobloxUser.avatarUrl}
                              alt={selectedRobloxUser.username}
                              className="w-11 h-11 rounded-full border-2 border-[#00B06F] bg-[#111216] object-cover shrink-0 shadow-md"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded-full border-2 border-[#00B06F] bg-[#111216] flex items-center justify-center shrink-0">
                              <UserCheck className="w-6 h-6 text-[#00B06F]" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-white text-sm truncate">
                                {selectedRobloxUser.displayName}
                              </span>
                              {selectedRobloxUser.hasVerifiedBadge && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-blue-500/20 text-blue-400 font-semibold border border-blue-500/30">
                                  Verified
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-zinc-400 font-mono">
                              @{selectedRobloxUser.username}
                            </p>
                            <p className="text-[11px] text-[#00C47C] font-semibold flex items-center gap-1 mt-0.5">
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              Roblox Player Confirmed
                            </p>
                          </div>
                        </div>
                        {robloxLookupResult && robloxLookupResult.matches.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setSelectedRobloxUser(null)}
                            className="text-[11px] text-[#F5B731] hover:underline cursor-pointer shrink-0 font-medium"
                          >
                            Change
                          </button>
                        )}
                      </div>
                    )}

                    {/* Display Name Detected - Multiple Accounts Picker */}
                    {!selectedRobloxUser && robloxLookupResult && robloxLookupResult.matches.length > 1 && (
                      <div className="mt-2.5 p-3 rounded-lg bg-[#232527] border border-[#F5B731]/70">
                        <div className="flex items-start gap-2 mb-2">
                          <AlertTriangle className="w-4 h-4 text-[#F5B731] shrink-0 mt-0.5" />
                          <div>
                            <p className="text-xs font-bold text-white">Display Name Detected</p>
                            <p className="text-[11px] text-zinc-300">
                              Multiple Roblox players have display name &ldquo;{robloxUsername}&rdquo;. Tap your account to lock in your exact username:
                            </p>
                          </div>
                        </div>
                        <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                          {robloxLookupResult.matches.map((player) => (
                            <button
                              key={player.id}
                              type="button"
                              onClick={() => {
                                setRobloxUsername(player.username);
                                setSelectedRobloxUser(player);
                              }}
                              className="w-full flex items-center gap-2.5 p-2 rounded bg-[#191B1F] hover:bg-[#2A2C30] border border-[#393B3D] hover:border-[#F5B731] text-left transition-colors cursor-pointer group"
                            >
                              {player.avatarUrl ? (
                                <img
                                  src={player.avatarUrl}
                                  alt={player.username}
                                  className="w-9 h-9 rounded-full border border-[#393B3D] bg-[#111216] shrink-0 object-cover"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-full bg-[#111216] border border-[#393B3D] flex items-center justify-center shrink-0">
                                  <span className="text-xs font-bold text-zinc-400">R$</span>
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-white group-hover:text-[#F5B731] truncate">
                                  {player.displayName}
                                </p>
                                <p className="text-[11px] text-zinc-400 font-mono truncate">
                                  @{player.username}
                                </p>
                              </div>
                              <span className="text-[11px] font-semibold text-[#F5B731] shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                                Select
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Error / Not Found */}
                    {robloxLookupError && !robloxLookupLoading && robloxUsername.trim().length >= 3 && !selectedRobloxUser && (
                      <p className="mt-1.5 text-xs text-red-400">
                        {robloxLookupError} Make sure you type your exact Roblox username.
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="order-note"
                      className="block text-sm font-medium text-zinc-200 mb-1"
                    >
                      Note (Optional)
                    </label>
                    <input
                      id="order-note"
                      type="text"
                      maxLength={160}
                      placeholder="Any extra note for the seller"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731]"
                    />
                  </div>

                  <div>
                    <p className="block text-sm font-medium text-zinc-200 mb-2">
                      Payment Method
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => handlePaymentSelect('GCash')}
                        className={`text-left px-3.5 py-3 rounded-md border transition-colors cursor-pointer ${
                          paymentMethod === 'GCash'
                            ? 'border-[#F5B731] bg-[#2C2618] text-white'
                            : 'border-[#393B3D] bg-[#232527] text-zinc-300 hover:border-zinc-400'
                        }`}
                      >
                        <p className="text-sm font-semibold">GCash (PHP)</p>
                        <p className="text-xs text-zinc-400 truncate mt-0.5">{config.gcashNumber}</p>
                      </button>

                      <button
                        type="button"
                        onClick={() => handlePaymentSelect('Binance')}
                        className={`text-left px-3.5 py-3 rounded-md border transition-colors cursor-pointer ${
                          paymentMethod === 'Binance'
                            ? 'border-[#F5B731] bg-[#2C2618] text-white'
                            : 'border-[#393B3D] bg-[#232527] text-zinc-300 hover:border-zinc-400'
                        }`}
                      >
                        <p className="text-sm font-semibold">BNB / USDT (BEP20)</p>
                        <p className="text-xs text-zinc-400 truncate mt-0.5">{config.binanceId}</p>
                      </button>
                    </div>
                    {paymentMethod === 'Binance' && (
                      <p className="text-xs text-[#F5B731] mt-2">
                        Network: BNB Smart Chain (BEP20) only — send BNB or USDT.
                      </p>
                    )}
                  </div>

                  {formError && (
                    <p role="alert" className="text-sm font-medium text-red-400">
                      {formError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || invalidAmount}
                    className="w-full py-3 px-5 text-sm font-semibold text-white bg-[#00B06F] hover:bg-[#00C47C] rounded-md transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {outOfStock
                      ? 'Out of Stock'
                      : exceedsStock
                        ? 'Not Enough Stock'
                        : belowMin
                          ? `Minimum ${formatRobux(config.minOrder)} R$`
                          : submitting
                            ? 'Placing Order...'
                            : buyerCurrency === 'USD'
                              ? `Place Order ($${totalUsd.toFixed(2)} USD)`
                              : `Place Order (₱${totalPhp.toFixed(2)})`}
                  </button>

                  <div className="pt-3 border-t border-[#393B3D] text-center">
                    <button
                      type="button"
                      onClick={() => {
                        resetReceiptDraft();
                        setLookupStatus(null);
                        setLookupError(null);
                        setRightMode('lookup_receipt');
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 hover:text-[#F5B731] transition-colors cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Already ordered? Check status or send receipt</span>
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleSendReceipt} className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-bold text-white">Order Status &amp; Proof</h3>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        Check if your order is delivered, or send your reference number, TxID, or receipt screenshot.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        resetReceiptDraft();
                        setLookupStatus(null);
                        setLookupError(null);
                        setRightMode('order');
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-zinc-400 hover:text-white cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Back</span>
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex items-end gap-2">
                      <div className="flex-1">
                        <label htmlFor="receipt-order-id" className="block text-xs font-medium text-zinc-300 mb-1">
                          Order ID
                        </label>
                        <input
                          id="receipt-order-id"
                          type="text"
                          required
                          placeholder="RP-1234-ABCD"
                          value={manualOrderId}
                          onChange={(e) => setManualOrderId(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono text-white placeholder:text-zinc-500 bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731]"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleLookupOrderStatus}
                        disabled={lookingUp}
                        className="px-3.5 py-2 text-xs font-semibold text-white bg-[#232527] hover:bg-[#2F3134] border border-[#393B3D] rounded-md transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        {lookingUp ? 'Checking...' : 'Check Status'}
                      </button>
                    </div>

                    {lookupError && (
                      <p role="alert" className="text-xs font-medium text-red-400">
                        {lookupError}
                      </p>
                    )}

                    {lookupStatus && (
                      <div
                        className={`p-3 rounded-md border text-xs flex items-center justify-between gap-3 ${
                          lookupStatus.status === 'Delivered'
                            ? 'bg-[#0D261D] border-[#00B06F] text-white'
                            : lookupStatus.status === 'Cancelled'
                              ? 'bg-red-950/40 border-red-900/60 text-red-200'
                              : 'bg-[#232527] border-[#393B3D] text-zinc-200'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {lookupStatus.status === 'Delivered' ? (
                            <CheckCircle2 className="w-4 h-4 text-[#00C47C] shrink-0" />
                          ) : lookupStatus.status === 'Cancelled' ? (
                            <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                          ) : (
                            <Clock className="w-4 h-4 text-[#F5B731] shrink-0" />
                          )}
                          <div>
                            <p className="font-bold">
                              {lookupStatus.status === 'Delivered'
                                ? 'Order Delivered'
                                : lookupStatus.status === 'Cancelled'
                                  ? 'Order Cancelled'
                                  : 'Pending Payment / Delivery'}
                            </p>
                            <p className="text-[11px] text-zinc-400 font-mono">
                              {formatRobux(lookupStatus.desiredRobux)} R$ · {lookupStatus.currencySymbol}
                              {lookupStatus.totalPrice.toFixed(2)}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3">
                    <div>
                      <label htmlFor="receipt-username" className="block text-xs font-medium text-zinc-300 mb-1">
                        Roblox Username
                      </label>
                      <input
                        id="receipt-username"
                        type="text"
                        required
                        maxLength={30}
                        placeholder="Builderman"
                        value={manualUsername}
                        onChange={(e) => setManualUsername(e.target.value)}
                        className="w-full px-3 py-2 text-sm text-white placeholder:text-zinc-500 bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731]"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="receipt-amount" className="block text-xs font-medium text-zinc-300 mb-1">
                      Amount Sent
                    </label>
                    <input
                      id="receipt-amount"
                      type="text"
                      required
                      maxLength={60}
                      placeholder="e.g. ₱250 or $4.31 USDT"
                      value={manualAmountLabel}
                      onChange={(e) => setManualAmountLabel(e.target.value)}
                      className="w-full px-3 py-2 text-sm text-white placeholder:text-zinc-500 bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731]"
                    />
                  </div>

                  <div>
                    <p className="block text-xs font-medium text-zinc-300 mb-1.5">Paid Via</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setManualMethod('GCash')}
                        className={`py-2 px-3 text-xs font-semibold rounded-md border cursor-pointer ${
                          manualMethod === 'GCash'
                            ? 'border-[#F5B731] bg-[#2C2618] text-white'
                            : 'border-[#393B3D] bg-[#232527] text-zinc-300'
                        }`}
                      >
                        GCash (PHP)
                      </button>
                      <button
                        type="button"
                        onClick={() => setManualMethod('Binance')}
                        className={`py-2 px-3 text-xs font-semibold rounded-md border cursor-pointer ${
                          manualMethod === 'Binance'
                            ? 'border-[#F5B731] bg-[#2C2618] text-white'
                            : 'border-[#393B3D] bg-[#232527] text-zinc-300'
                        }`}
                      >
                        BNB / USDT (BEP20)
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="receipt-message-standalone" className="block text-xs font-medium text-zinc-300 mb-1">
                      Message / Reference No. / BEP20 TxID
                    </label>
                    <textarea
                      id="receipt-message-standalone"
                      rows={3}
                      required
                      maxLength={500}
                      placeholder="Paste GCash Ref #, BEP20 Tx Hash, or payment message..."
                      value={proofMessage}
                      onChange={(e) => setProofMessage(e.target.value)}
                      className="w-full px-3 py-2 text-sm text-white placeholder:text-zinc-500 bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731] resize-none"
                    />
                  </div>

                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleSelectScreenshot}
                      className="hidden"
                      id="standalone-receipt-file"
                    />
                    <div className="flex items-center justify-between gap-3">
                      <label
                        htmlFor="standalone-receipt-file"
                        className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-zinc-200 bg-[#232527] border border-[#393B3D] hover:border-zinc-400 rounded-md cursor-pointer"
                      >
                        <ImagePlus className="w-4 h-4 text-[#F5B731]" />
                        <span>{screenshotData ? 'Change Screenshot' : 'Attach Screenshot (Optional)'}</span>
                      </label>
                      {screenshotData && (
                        <button
                          type="button"
                          onClick={() => {
                            setScreenshotData(null);
                            if (fileInputRef.current) fileInputRef.current.value = '';
                          }}
                          className="inline-flex items-center gap-1 text-xs text-red-400 hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                    {screenshotError && (
                      <p role="alert" className="text-xs text-red-400 mt-1.5">
                        {screenshotError}
                      </p>
                    )}
                    {screenshotData && (
                      <div className="mt-2.5 border border-[#393B3D] rounded-md overflow-hidden bg-[#111216] p-1.5">
                        <img
                          src={screenshotData}
                          alt="Payment receipt preview"
                          className="max-h-36 w-full object-contain rounded"
                        />
                      </div>
                    )}
                  </div>

                  {receiptError && (
                    <p role="alert" className="text-xs font-medium text-red-400">
                      {receiptError}
                    </p>
                  )}
                  {sentReceiptId && (
                    <p className="text-xs font-medium text-[#00C47C]">
                      Receipt {sentReceiptId} sent! The seller can now verify it in their inbox.
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={sendingReceipt}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#00B06F] hover:bg-[#00C47C] rounded-md transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    <span>{sendingReceipt ? 'Sending Proof...' : 'Send Proof to Seller'}</span>
                  </button>
                </form>
              )
            ) : (
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-[#F5B731]">
                      Order {completedOrder.id}
                    </p>
                    <h3 className="text-xl font-bold text-white mt-1">
                      {completedOrder.status === 'Delivered'
                        ? 'Order Delivered'
                        : completedOrder.status === 'Cancelled'
                          ? 'Order Cancelled'
                          : 'Pay & Send Proof'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCompletedOrder(null);
                      resetReceiptDraft();
                      if (config.availableStock >= config.minOrder && amount > config.availableStock) {
                        const fittingPack = [10000, 4500, 1700, 800, 400, 100].find(
                          (p) => p <= config.availableStock && p >= config.minOrder
                        );
                        onAmountChange(fittingPack ?? config.availableStock);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>New Order</span>
                  </button>
                </div>

                {/* Live Buyer Status Card */}
                {completedOrder.status === 'Delivered' ? (
                  <div className="p-3.5 rounded-lg bg-[#0D261D] border border-[#00B06F] flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-[#00C47C] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-bold text-white">Order Delivered</p>
                      <p className="text-xs text-zinc-200 mt-0.5">
                        Your {formatRobux(completedOrder.desiredRobux)} Robux has been sent to{' '}
                        <span className="font-semibold text-white">{completedOrder.robloxUsername}</span> via Robux Plus.
                      </p>
                    </div>
                  </div>
                ) : completedOrder.status === 'Cancelled' ? (
                  <div className="p-3.5 rounded-lg bg-red-950/40 border border-red-900/60 flex items-start gap-3">
                    <XCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-bold text-red-200">Order Cancelled</p>
                      <p className="text-xs text-red-300/80 mt-0.5">
                        This order was cancelled (or 15-minute payment window elapsed). Stock was never deducted. Place a new order or message the seller on Facebook if needed.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {/* 15-Minute Countdown Timer Card */}
                    <div
                      className={`p-3 rounded-lg border transition-colors ${
                        timeRemainingSeconds !== null && timeRemainingSeconds <= 180
                          ? 'bg-red-950/40 border-red-800/70 text-red-200'
                          : 'bg-[#232527] border-[#393B3D] text-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <Clock
                            className={`w-4 h-4 shrink-0 ${
                              timeRemainingSeconds !== null && timeRemainingSeconds <= 180
                                ? 'text-red-400 animate-pulse'
                                : 'text-[#F5B731]'
                            }`}
                          />
                          <div>
                            <p className="text-xs font-bold">
                              {timeRemainingSeconds === 0
                                ? 'Payment Window Expired'
                                : timeRemainingSeconds !== null
                                  ? `Time to Pay: ${Math.floor(timeRemainingSeconds / 60)}:${(timeRemainingSeconds % 60).toString().padStart(2, '0')}`
                                  : 'Status: Pending (15-min limit)'}
                            </p>
                            <p className="text-[11px] text-zinc-400">
                              {timeRemainingSeconds === 0
                                ? 'Order will auto-cancel. Stock was never deducted.'
                                : 'Send proof below before timer expires. Auto-cancels at 00:00.'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => refreshCompletedOrderStatus(completedOrder.id, true)}
                          disabled={checkingStatus}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-zinc-200 bg-[#191B1F] border border-[#393B3D] hover:border-zinc-400 rounded cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${checkingStatus ? 'animate-spin' : ''}`}
                          />
                          <span>Check</span>
                        </button>
                      </div>

                      {/* Progress bar */}
                      {timeRemainingSeconds !== null && timeRemainingSeconds > 0 && (
                        <div className="mt-2.5 w-full bg-[#111216] h-1.5 rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all duration-1000 ${
                              timeRemainingSeconds <= 180 ? 'bg-red-500' : 'bg-[#F5B731]'
                            }`}
                            style={{
                              width: `${Math.min(100, Math.max(0, (timeRemainingSeconds / 900) * 100))}%`,
                            }}
                          />
                        </div>
                      )}
                    </div>

                    <p className="text-[11px] text-zinc-400 italic px-0.5">
                      🔒 Stock is only deducted after the seller verifies your proof and marks Delivered.
                    </p>
                  </div>
                )}

                <div className="pt-4 border-t border-[#393B3D] space-y-2.5 text-sm">
                  <div className="flex justify-between items-center gap-4">
                    <span className="text-zinc-400">Roblox Account</span>
                    <div className="inline-flex items-center gap-2">
                      {slipAvatarUrl && (
                        <img
                          src={slipAvatarUrl}
                          alt={completedOrder.robloxUsername}
                          className="w-6 h-6 rounded-full border border-[#00B06F] object-cover shrink-0"
                        />
                      )}
                      <span className="font-semibold text-white">@{completedOrder.robloxUsername}</span>
                    </div>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-zinc-400">Robux Amount</span>
                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums font-semibold text-[#F5B731]">
                      <RobuxIcon className="w-4 h-4" />
                      <span>{formatRobux(completedOrder.desiredRobux)}</span>
                    </span>
                  </div>
                  <div className="flex justify-between items-start gap-4">
                    <span className="text-zinc-400 shrink-0">
                      Send {completedOrder.paymentMethod === 'Binance' ? 'BNB / USDT (BEP20)' : 'GCash'} To
                    </span>
                    <div className="text-right">
                      <span className="font-medium text-white break-all block">
                        {completedOrder.paymentTarget}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyTarget(completedOrder.paymentTarget)}
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#F5B731] hover:underline cursor-pointer"
                      >
                        {copiedTarget ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedTarget ? 'Copied' : 'Copy Address / No.'}</span>
                      </button>
                    </div>
                  </div>
                  <div className="flex justify-between gap-4 pt-2 border-t border-[#393B3D]">
                    <span className="font-semibold text-white">Amount Due</span>
                    <div className="text-right">
                      <span className="font-mono tabular-nums text-lg font-bold text-[#F5B731] block">
                        ₱{calculatePricePhp(completedOrder.desiredRobux, config.ratePer1k).toFixed(2)}
                      </span>
                      <span className="font-mono tabular-nums text-xs text-zinc-400">
                        ~${calculateUsdFromPhp(calculatePricePhp(completedOrder.desiredRobux, config.ratePer1k), config.phpPerUsd).toFixed(2)} USD
                      </span>
                    </div>
                  </div>
                </div>

                {/* Enlarged Center Screen Payment Button + In-App Message Seller */}
                <div className="pt-2 space-y-2">
                  {completedOrder.status === 'Pending' && (
                    <button
                      type="button"
                      onClick={() => setPaymentModalOpen(true)}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-bold text-[#111216] bg-[#F5B731] hover:bg-[#ffc64d] rounded-md transition-colors cursor-pointer shadow-sm"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>Open Payment Number &amp; Name (Center Screen)</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onOpenMessageSeller?.({
                        username: completedOrder.robloxUsername,
                        orderId: completedOrder.id,
                      })
                    }
                    className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 text-xs font-semibold text-[#F5B731] bg-[#232527] hover:bg-[#2C2E33] border border-[#393B3D] hover:border-[#F5B731] rounded-md transition-colors cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>Message Seller</span>
                  </button>
                </div>

                {/* Direct Payment Proof / Receipt Uploader (shown while Pending) */}
                {completedOrder.status === 'Pending' && (
                  <form onSubmit={handleSendReceipt} className="pt-4 border-t border-[#393B3D] space-y-3">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      Send Payment Proof to Seller
                    </p>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      After paying, send your Ref # / TxID or screenshot below so the seller sees it right away.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="order-proof-msg" className="sr-only">
                      Reference number or message
                    </label>
                    <textarea
                      id="order-proof-msg"
                      rows={2}
                      required
                      maxLength={500}
                      placeholder="Paste GCash Ref #, BEP20 TxID, or payment message..."
                      value={proofMessage}
                      onChange={(e) => setProofMessage(e.target.value)}
                      className="w-full px-3 py-2 text-sm text-white placeholder:text-zinc-500 bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731] resize-none"
                    />
                  </div>

                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleSelectScreenshot}
                      className="hidden"
                      id="order-receipt-file"
                    />
                    <div className="flex items-center justify-between gap-3">
                      <label
                        htmlFor="order-receipt-file"
                        className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-zinc-200 bg-[#232527] border border-[#393B3D] hover:border-zinc-400 rounded-md cursor-pointer"
                      >
                        <ImagePlus className="w-4 h-4 text-[#F5B731]" />
                        <span>{screenshotData ? 'Change Screenshot' : 'Upload Receipt Screenshot'}</span>
                      </label>
                      {screenshotData && (
                        <button
                          type="button"
                          onClick={() => {
                            setScreenshotData(null);
                            if (fileInputRef.current) fileInputRef.current.value = '';
                          }}
                          className="inline-flex items-center gap-1 text-xs text-red-400 hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                    {screenshotError && (
                      <p role="alert" className="text-xs text-red-400 mt-1.5">
                        {screenshotError}
                      </p>
                    )}
                    {screenshotData && (
                      <div className="mt-2 border border-[#393B3D] rounded-md overflow-hidden bg-[#111216] p-1.5">
                        <img
                          src={screenshotData}
                          alt="Payment receipt preview"
                          className="max-h-32 w-full object-contain rounded"
                        />
                      </div>
                    )}
                  </div>

                  {receiptError && (
                    <p role="alert" className="text-xs font-medium text-red-400">
                      {receiptError}
                    </p>
                  )}
                  {sentReceiptId && (
                    <p className="text-xs font-medium text-[#00C47C]">
                      Proof sent ({sentReceiptId})! Seller will check your receipt shortly.
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={sendingReceipt}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#00B06F] hover:bg-[#00C47C] rounded-md transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      {sendingReceipt
                        ? 'Sending Proof...'
                        : sentReceiptId
                          ? 'Send Another Proof / Message'
                          : 'Send Payment Proof'}
                    </span>
                  </button>
                </form>
                )}

                <div className="pt-3 border-t border-[#393B3D] space-y-2.5">
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Need help, want to follow, or leave a vouch? Message on Facebook:{' '}
                    {config.contactHandle.startsWith('http://') || config.contactHandle.startsWith('https://') ? (
                      <a
                        href={config.contactHandle}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#F5B731] hover:underline inline"
                      >
                        {config.contactHandle}
                      </a>
                    ) : config.contactHandle.includes('facebook.com') || config.contactHandle.includes('fb.com') ? (
                      <a
                        href={`https://${config.contactHandle.replace(/^https?:\/\//, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#F5B731] hover:underline inline"
                      >
                        {config.contactHandle}
                      </a>
                    ) : (
                      <span className="font-semibold text-white">{config.contactHandle}</span>
                    )}
                    .
                  </p>
                  <button
                    type="button"
                    onClick={handleCopySlip}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-zinc-200 bg-[#232527] hover:bg-[#2F3134] border border-[#393B3D] rounded-md transition-colors cursor-pointer"
                  >
                    {copiedSlip ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#00C47C]" />
                        <span>Copied Order Slip</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Order Slip</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Centered Enlarged Payment & Verification Modal (Middle of Screen) */}
      {paymentModalOpen && completedOrder && (() => {
        const payParts = getOrderPaymentParts(completedOrder);
        const orderPhp = calculatePricePhp(completedOrder.desiredRobux, config.ratePer1k);
        const orderUsd = calculateUsdFromPhp(orderPhp, config.phpPerUsd);

        return (
          <div
            className="fixed inset-0 z-40 flex items-center justify-center bg-black/85 backdrop-blur-sm p-3 sm:p-5 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-label="Send Payment & Verify Order"
          >
            <div className="w-full max-w-lg bg-[#191B1F] border-2 border-[#F5B731]/70 rounded-2xl shadow-2xl overflow-hidden my-auto">
              {/* Modal Top Bar */}
              <div className="px-5 py-4 border-b border-[#393B3D] bg-[#14161A] flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#F5B731] text-[#111216]">
                      Step 2 · Pay Now
                    </span>
                    <span className="text-xs font-mono text-zinc-400">
                      {completedOrder.id}
                    </span>
                  </div>
                  <h3 className="text-lg sm:text-xl font-bold text-white mt-1">
                    {completedOrder.status === 'Delivered'
                      ? 'Order Delivered!'
                      : completedOrder.status === 'Cancelled'
                        ? 'Order Cancelled'
                        : `Send ${payParts.label} Payment`}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPaymentModalOpen(false)}
                  aria-label="Minimize payment window"
                  className="p-2 text-zinc-400 hover:text-white rounded-lg hover:bg-[#232527] transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 sm:p-6 space-y-5 max-h-[82vh] overflow-y-auto">
                {/* Status / 15-Minute Timer Banner */}
                {completedOrder.status === 'Delivered' ? (
                  <div className="p-4 rounded-xl bg-[#0D261D] border border-[#00B06F] flex items-start gap-3">
                    <CheckCircle2 className="w-6 h-6 text-[#00C47C] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-base font-bold text-white">Order Delivered!</p>
                      <p className="text-xs text-zinc-200 mt-0.5">
                        Your {formatRobux(completedOrder.desiredRobux)} Robux was sent to @{completedOrder.robloxUsername}.
                      </p>
                    </div>
                  </div>
                ) : completedOrder.status === 'Cancelled' ? (
                  <div className="p-4 rounded-xl bg-red-950/40 border border-red-800 flex items-start gap-3">
                    <XCircle className="w-6 h-6 text-red-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-base font-bold text-red-200">Order Cancelled</p>
                      <p className="text-xs text-red-300/80 mt-0.5">
                        This order was cancelled or the 15-minute payment window elapsed.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                      timeRemainingSeconds !== null && timeRemainingSeconds <= 180
                        ? 'bg-red-950/40 border-red-700 text-red-200'
                        : 'bg-[#232527] border-[#393B3D] text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Clock
                        className={`w-5 h-5 shrink-0 ${
                          timeRemainingSeconds !== null && timeRemainingSeconds <= 180
                            ? 'text-red-400 animate-pulse'
                            : 'text-[#F5B731]'
                        }`}
                      />
                      <div>
                        <p className="text-sm font-bold">
                          {timeRemainingSeconds === 0
                            ? 'Payment Window Expired'
                            : timeRemainingSeconds !== null
                              ? `Pay within ${Math.floor(timeRemainingSeconds / 60)}:${(timeRemainingSeconds % 60).toString().padStart(2, '0')}`
                              : '15-minute payment window'}
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          Unpaid orders auto-cancel when timer hits 00:00.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 bg-[#111216] px-2.5 py-1.5 rounded-lg border border-[#393B3D]">
                      {slipAvatarUrl && (
                        <img
                          src={slipAvatarUrl}
                          alt={completedOrder.robloxUsername}
                          className="w-6 h-6 rounded-full border border-[#00B06F] object-cover"
                        />
                      )}
                      <div className="text-right">
                        <p className="text-[11px] font-bold text-white leading-tight">
                          @{completedOrder.robloxUsername}
                        </p>
                        <p className="text-[10px] font-mono text-[#F5B731] leading-tight">
                          {formatRobux(completedOrder.desiredRobux)} R$
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* ENLARGED PAYMENT NUMBER & NAME CARD */}
                <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-b from-[#232527] to-[#1A1C20] border-2 border-[#F5B731] text-center space-y-3 shadow-lg">
                  <p className="text-xs font-bold uppercase tracking-widest text-zinc-400">
                    Send {payParts.label} Payment To
                  </p>

                  {/* Enlarged Name */}
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-zinc-400">
                      {completedOrder.paymentMethod === 'GCash' ? 'Account Name' : 'Network / Note'}
                    </p>
                    <p className="text-xl sm:text-2xl font-extrabold text-white mt-0.5 break-words">
                      {payParts.accountName}
                    </p>
                  </div>

                  {/* Enlarged Number / Wallet Address */}
                  <div className="py-2 px-3 rounded-xl bg-[#111216] border border-[#393B3D]">
                    <p className="text-[11px] uppercase tracking-wider text-zinc-400 mb-1">
                      {completedOrder.paymentMethod === 'GCash' ? 'GCash Number' : 'BEP20 Wallet Address'}
                    </p>
                    <p
                      className={`font-extrabold font-mono text-[#F5B731] select-all break-all leading-tight ${
                        completedOrder.paymentMethod === 'GCash'
                          ? 'text-3xl sm:text-4xl tracking-wider'
                          : 'text-base sm:text-xl'
                      }`}
                    >
                      {payParts.accountNumber}
                    </p>
                  </div>

                  {/* Huge Copy Button + Amount Due */}
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                    <div className="text-center sm:text-left">
                      <p className="text-[11px] uppercase tracking-wider text-zinc-400">
                        Exact Amount to Send
                      </p>
                      <p className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-white">
                        ₱{orderPhp.toFixed(2)}{' '}
                        <span className="text-xs font-normal text-zinc-400">
                          (~${orderUsd.toFixed(2)} USD)
                        </span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopyTarget(payParts.accountNumber)}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-[#111216] bg-[#F5B731] hover:bg-[#ffc64d] rounded-lg transition-colors cursor-pointer shrink-0 shadow"
                    >
                      {copiedTarget ? (
                        <>
                          <Check className="w-4 h-4" />
                          <span>Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          <span>
                            {completedOrder.paymentMethod === 'GCash' ? 'Copy Number' : 'Copy Address'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Direct Payment Proof Form inside Center Modal */}
                {completedOrder.status === 'Pending' && (
                  <form onSubmit={handleSendReceipt} className="space-y-3 pt-1">
                    <div>
                      <p className="text-sm font-bold text-white">
                        Verify Payment (Upload Proof)
                      </p>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        After sending payment above, paste your Reference No. / TxID or screenshot so we can deliver your Robux.
                      </p>
                    </div>

                    <textarea
                      rows={2}
                      required
                      maxLength={500}
                      placeholder="Paste GCash Ref #, BEP20 TxID, or payment details..."
                      value={proofMessage}
                      onChange={(e) => setProofMessage(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 bg-[#232527] border border-[#393B3D] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F5B731] resize-none"
                    />

                    <div className="flex items-center justify-between gap-3">
                      <label
                        htmlFor="center-receipt-file"
                        className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-zinc-200 bg-[#232527] border border-[#393B3D] hover:border-zinc-400 rounded-lg cursor-pointer"
                      >
                        <ImagePlus className="w-4 h-4 text-[#F5B731]" />
                        <span>{screenshotData ? 'Change Screenshot' : 'Attach Receipt Screenshot'}</span>
                      </label>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleSelectScreenshot}
                        className="hidden"
                        id="center-receipt-file"
                      />
                      {screenshotData && (
                        <button
                          type="button"
                          onClick={() => {
                            setScreenshotData(null);
                            if (fileInputRef.current) fileInputRef.current.value = '';
                          }}
                          className="inline-flex items-center gap-1 text-xs text-red-400 hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>

                    {screenshotError && (
                      <p role="alert" className="text-xs text-red-400">
                        {screenshotError}
                      </p>
                    )}

                    {screenshotData && (
                      <div className="border border-[#393B3D] rounded-lg overflow-hidden bg-[#111216] p-1.5">
                        <img
                          src={screenshotData}
                          alt="Payment receipt preview"
                          className="max-h-36 w-full object-contain rounded"
                        />
                      </div>
                    )}

                    {receiptError && (
                      <p role="alert" className="text-xs font-medium text-red-400">
                        {receiptError}
                      </p>
                    )}
                    {sentReceiptId && (
                      <div className="p-3 rounded-lg bg-[#0D261D] border border-[#00B06F] text-xs font-medium text-[#00C47C]">
                        ✅ Proof sent ({sentReceiptId})! Seller will verify and deliver your Robux shortly.
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={sendingReceipt}
                      className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-bold text-white bg-[#00B06F] hover:bg-[#00C47C] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                      <span>
                        {sendingReceipt
                          ? 'Sending Proof...'
                          : sentReceiptId
                            ? 'Send Another Proof'
                            : 'I Have Paid — Submit Proof'}
                      </span>
                    </button>
                  </form>
                )}

                {/* Bottom Actions */}
                <div className="pt-3 border-t border-[#393B3D] flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenMessageSeller?.({
                        username: completedOrder.robloxUsername,
                        orderId: completedOrder.id,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#F5B731] bg-[#232527] hover:bg-[#2C2E33] border border-[#393B3D] rounded-lg cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Message Seller</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentModalOpen(false)}
                    className="px-3 py-2 text-xs font-medium text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Minimize Window
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
};
