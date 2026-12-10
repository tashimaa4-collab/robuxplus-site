import React, { useEffect, useState } from 'react';
import { Bell, Check, Copy, Lock, LogOut, MessageSquare, RefreshCw, Send, Trash2, X, ZoomIn } from 'lucide-react';
import {
  deleteSellerMessageThread,
  deleteSellerReceipt,
  fetchSellerAuthStatus,
  fetchSellerMessages,
  fetchSellerNotifications,
  fetchSellerOrders,
  fetchSellerReceipts,
  loginSeller,
  replySellerMessage,
  saveSellerNotifications,
  saveSellerStoreConfig,
  sendTestSellerNotification,
  setupSellerPasscode,
  updateSellerOrderStatus,
  updateSellerStoreStatus,
} from '../api';
import { ChatMessage, OrderStatus, PaymentReceipt, RobuxOrder, StoreConfig, formatRobux } from '../types';

interface SellerPanelModalProps {
  isOpen: boolean;
  sellerToken: string | null;
  config: StoreConfig;
  onTokenChange: (token: string | null) => void;
  onConfigSaved: (updated: StoreConfig) => void;
  onStockUpdated: (nextStock: number) => void;
  onClose: () => void;
}

export const SellerPanelModal: React.FC<SellerPanelModalProps> = ({
  isOpen,
  sellerToken,
  config,
  onTokenChange,
  onConfigSaved,
  onStockUpdated,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'stock' | 'orders' | 'receipts' | 'messages' | 'alerts'>('stock');
  const [authChecking, setAuthChecking] = useState(true);
  const [hasPasscode, setHasPasscode] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);

  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [draft, setDraft] = useState<StoreConfig>(config);
  const [orders, setOrders] = useState<RobuxOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [receipts, setReceipts] = useState<PaymentReceipt[]>([]);
  const [receiptsLoading, setReceiptsLoading] = useState(false);
  const [receiptActionError, setReceiptActionError] = useState<string | null>(null);
  const [deliveredOrderIds, setDeliveredOrderIds] = useState<Record<string, boolean>>({});
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Buyer chat messages state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replySendingThread, setReplySendingThread] = useState<string | null>(null);

  // Phone push notification state
  const [ntfyTopic, setNtfyTopic] = useState('');
  const [ntfyEnvLocked, setNtfyEnvLocked] = useState(false);
  const [alertsLoading, setAlertsLoading] = useState(false);
  const [alertsSaving, setAlertsSaving] = useState(false);
  const [alertsTesting, setAlertsTesting] = useState(false);
  const [alertsError, setAlertsError] = useState<string | null>(null);
  const [alertsSuccess, setAlertsSuccess] = useState<string | null>(null);
  const [copiedTopic, setCopiedTopic] = useState(false);

  useEffect(() => {
    setDraft(config);
  }, [config]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setAuthChecking(true);
    setAuthError(null);
    fetchSellerAuthStatus(sellerToken)
      .then((status) => {
        if (!active) return;
        setHasPasscode(status.hasPasscode);
        setAuthenticated(status.authenticated);
        if (!status.authenticated && sellerToken) {
          onTokenChange(null);
        }
      })
      .catch(() => {
        if (!active) return;
        setAuthError('Could not reach server to check seller login.');
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, sellerToken, onTokenChange]);

  const handleUnauthorized = (err: unknown) => {
    const msg = err instanceof Error ? err.message : 'Session expired.';
    if (msg.toLowerCase().includes('session') || msg.toLowerCase().includes('sign-in')) {
      onTokenChange(null);
      setAuthenticated(false);
    }
    return msg;
  };

  const loadOrders = async () => {
    if (!sellerToken || !authenticated) return;
    setOrdersLoading(true);
    setSaveError(null);
    try {
      const loaded = await fetchSellerOrders(sellerToken);
      setOrders(loaded);
    } catch (error) {
      setSaveError(handleUnauthorized(error));
    } finally {
      setOrdersLoading(false);
    }
  };

  const loadReceipts = async () => {
    if (!sellerToken || !authenticated) return;
    setReceiptsLoading(true);
    setReceiptActionError(null);
    try {
      const loaded = await fetchSellerReceipts(sellerToken);
      setReceipts(loaded);
    } catch (error) {
      setReceiptActionError(handleUnauthorized(error));
    } finally {
      setReceiptsLoading(false);
    }
  };

  const loadAlerts = async () => {
    if (!sellerToken || !authenticated) return;
    setAlertsLoading(true);
    setAlertsError(null);
    try {
      const settings = await fetchSellerNotifications(sellerToken);
      setNtfyTopic(settings.ntfyTopic);
      setNtfyEnvLocked(settings.envLocked);
    } catch (error) {
      setAlertsError(handleUnauthorized(error));
    } finally {
      setAlertsLoading(false);
    }
  };

  const loadMessages = async () => {
    if (!sellerToken || !authenticated) return;
    setMessagesLoading(true);
    setMessagesError(null);
    try {
      const loaded = await fetchSellerMessages(sellerToken);
      setMessages(loaded);
    } catch (error) {
      setMessagesError(handleUnauthorized(error));
    } finally {
      setMessagesLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !authenticated || !sellerToken) return;
    if (activeTab === 'orders') {
      loadOrders();
    } else if (activeTab === 'receipts') {
      loadReceipts();
    } else if (activeTab === 'messages') {
      loadMessages();
    } else if (activeTab === 'alerts') {
      loadAlerts();
    }
  }, [isOpen, authenticated, sellerToken, activeTab]);

  if (!isOpen) return null;

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const clean = passcodeInput.trim();
    if (clean.length < 4) {
      setAuthError('Choose a password with at least 4 characters.');
      return;
    }
    if (clean !== confirmPasscode.trim()) {
      setAuthError('Passwords do not match.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const { token } = await setupSellerPasscode(clean);
      onTokenChange(token);
      setHasPasscode(true);
      setAuthenticated(true);
      setPasscodeInput('');
      setConfirmPasscode('');
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Could not set seller password.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const clean = passcodeInput.trim();
    if (!clean) {
      setAuthError('Enter your seller password.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const { token } = await loginSeller(clean);
      onTokenChange(token);
      setAuthenticated(true);
      setPasscodeInput('');
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Incorrect seller password.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSignOut = () => {
    onTokenChange(null);
    setAuthenticated(false);
    setPasscodeInput('');
    setConfirmPasscode('');
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sellerToken) return;
    setSaving(true);
    setSaveError(null);
    setSaveMessage(null);
    try {
      const saved = await saveSellerStoreConfig(sellerToken, {
        ...draft,
        storeName: draft.storeName.trim().slice(0, 40) || 'RobuxPlus',
        ratePer1k: Math.max(1, Number(draft.ratePer1k) || 500),
        currencySymbol: '₱',
        phpPerUsd: Math.max(1, Number(draft.phpPerUsd) || 58),
        availableStock: Math.max(0, Math.round(Number(draft.availableStock) || 0)),
        minOrder: Math.max(1, Math.round(Number(draft.minOrder) || 100)),
        maxOrder: Math.max(100, Math.min(1000000, Math.round(Number(draft.maxOrder) || 100000))),
        contactHandle: draft.contactHandle.trim().slice(0, 80),
        gcashNumber: draft.gcashNumber.trim().slice(0, 40),
        gcashName: draft.gcashName.trim().slice(0, 60),
        binanceId: draft.binanceId.trim().slice(0, 80),
        binanceNote: draft.binanceNote.trim().slice(0, 100),
      });
      onConfigSaved(saved);
      setSaveMessage('Saved live! Buyers now see your updated stock and details.');
      setTimeout(() => setSaveMessage(null), 3500);
    } catch (error) {
      setSaveError(handleUnauthorized(error));
    } finally {
      setSaving(false);
    }
  };

  const handleOrderAction = async (
    order: RobuxOrder,
    status: OrderStatus,
    restoreStock: boolean
  ) => {
    if (!sellerToken) return;
    setSaveError(null);
    try {
      const result = await updateSellerOrderStatus(sellerToken, order.id, status, restoreStock);
      setOrders((prev) => prev.map((o) => (o.id === order.id ? result.order : o)));
      onStockUpdated(result.availableStock);
    } catch (error) {
      setSaveError(handleUnauthorized(error));
    }
  };

  const handleDeleteReceipt = async (receiptId: string) => {
    if (!sellerToken) return;
    setReceiptActionError(null);
    try {
      await deleteSellerReceipt(sellerToken, receiptId);
      setReceipts((prev) => prev.filter((r) => r.id !== receiptId));
    } catch (error) {
      setReceiptActionError(handleUnauthorized(error));
    }
  };

  const handleMarkOrderDeliveredFromReceipt = async (orderId: string) => {
    if (!sellerToken || !orderId) return;
    setReceiptActionError(null);
    try {
      const result = await updateSellerOrderStatus(sellerToken, orderId, 'Delivered', false);
      setDeliveredOrderIds((prev) => ({ ...prev, [orderId]: true }));
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? result.order : o))
      );
      onStockUpdated(result.availableStock);
      setDraft((prev) => ({ ...prev, availableStock: result.availableStock }));
    } catch (error) {
      setReceiptActionError(handleUnauthorized(error));
    }
  };

  const [togglingStatus, setTogglingStatus] = useState(false);

  const handleToggleShopStatus = async () => {
    if (!sellerToken) return;
    const nextStatus = !draft.isOnline;
    setTogglingStatus(true);
    setSaveError(null);
    try {
      const updated = await updateSellerStoreStatus(
        sellerToken,
        nextStatus,
        draft.offlineMessage
      );
      setDraft(updated);
      onConfigSaved(updated);
      setSaveMessage(
        nextStatus
          ? '🟢 Shop is now Online! Buyers see active delivery.'
          : '🔴 Shop is now Offline. Buyers see away/queue notice.'
      );
      setTimeout(() => setSaveMessage(null), 3500);
    } catch (error) {
      setSaveError(handleUnauthorized(error));
    } finally {
      setTogglingStatus(false);
    }
  };

  const adjustStock = (delta: number) => {
    setDraft((prev) => ({
      ...prev,
      availableStock: Math.max(0, prev.availableStock + delta),
    }));
  };

  const handleReplyMessage = async (threadId: string) => {
    if (!sellerToken) return;
    const text = (replyDrafts[threadId] || '').trim();
    if (!text) return;
    setReplySendingThread(threadId);
    setMessagesError(null);
    try {
      const saved = await replySellerMessage(sellerToken, threadId, text);
      setMessages((prev) => [...prev, saved]);
      setReplyDrafts((prev) => ({ ...prev, [threadId]: '' }));
    } catch (error) {
      setMessagesError(handleUnauthorized(error));
    } finally {
      setReplySendingThread(null);
    }
  };

  const handleDeleteMessageThread = async (threadId: string) => {
    if (!sellerToken) return;
    setMessagesError(null);
    try {
      await deleteSellerMessageThread(sellerToken, threadId);
      setMessages((prev) => prev.filter((m) => m.threadId !== threadId));
    } catch (error) {
      setMessagesError(handleUnauthorized(error));
    }
  };

  const messageThreads = React.useMemo(() => {
    const grouped = new Map<string, ChatMessage[]>();
    for (const msg of messages) {
      const list = grouped.get(msg.threadId) || [];
      list.push(msg);
      grouped.set(msg.threadId, list);
    }
    return Array.from(grouped.entries())
      .map(([threadId, items]) => {
        const sorted = [...items].sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
        const firstBuyer = sorted.find((m) => m.senderRole === 'buyer');
        const latest = sorted[sorted.length - 1];
        const latestOrderId =
          [...sorted].reverse().find((m) => m.orderId && m.orderId.trim())?.orderId || '';
        return {
          threadId,
          buyerName: firstBuyer?.senderName || sorted[0]?.senderName || 'Buyer',
          orderId: latestOrderId,
          messages: sorted,
          latestAt: latest ? new Date(latest.createdAt).getTime() : 0,
        };
      })
      .sort((a, b) => b.latestAt - a.latestAt);
  }, [messages]);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Seller Settings"
    >
      <div className="w-full max-w-lg bg-[#191B1F] text-zinc-100 h-full overflow-y-auto border-l border-[#393B3D] flex flex-col">
        <div className="px-6 py-5 border-b border-[#393B3D] flex items-center justify-between gap-4 sticky top-0 bg-[#191B1F] z-10">
          <div>
            <h2 className="text-lg font-bold text-white">Seller Settings</h2>
            <p className="text-xs text-zinc-400">
              Update stock, rate, GCash, BEP20, orders, and receipts.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close seller settings"
            className="p-2 text-zinc-400 hover:text-white rounded-md hover:bg-[#232527] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {authChecking ? (
          <div className="p-6 text-sm text-zinc-400">Checking seller access...</div>
        ) : !authenticated ? (
          !hasPasscode ? (
            <form onSubmit={handleSetupSubmit} className="p-6 space-y-4">
              <div className="flex items-center gap-2 text-[#F5B731]">
                <Lock className="w-4 h-4" />
                <h3 className="text-base font-semibold text-white">Set Your Seller Password</h3>
              </div>
              <p className="text-sm text-zinc-400">
                Create a password once to protect your stock, GCash/BEP20 details, orders, and buyer receipts.
              </p>

              <div>
                <label htmlFor="setup-seller-pass" className="block text-xs font-medium text-zinc-300 mb-1">
                  New Seller Password
                </label>
                <input
                  id="setup-seller-pass"
                  type="password"
                  required
                  minLength={4}
                  maxLength={64}
                  placeholder="At least 4 characters"
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731]"
                />
              </div>

              <div>
                <label htmlFor="confirm-seller-pass" className="block text-xs font-medium text-zinc-300 mb-1">
                  Confirm Password
                </label>
                <input
                  id="confirm-seller-pass"
                  type="password"
                  required
                  minLength={4}
                  maxLength={64}
                  placeholder="Re-enter password"
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731]"
                />
              </div>

              {authError && (
                <p role="alert" className="text-sm font-medium text-red-400">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#00B06F] hover:bg-[#00C47C] rounded-md transition-colors cursor-pointer disabled:opacity-50"
              >
                {authSubmitting ? 'Saving Password...' : 'Save & Open Seller Settings'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="p-6 space-y-4">
              <div className="flex items-center gap-2 text-[#F5B731]">
                <Lock className="w-4 h-4" />
                <h3 className="text-base font-semibold text-white">Seller Login</h3>
              </div>
              <p className="text-sm text-zinc-400">
                Enter your seller password to edit stock, update GCash/BEP20 details, and check buyer receipts.
              </p>

              <div>
                <label htmlFor="login-seller-pass" className="block text-xs font-medium text-zinc-300 mb-1">
                  Seller Password
                </label>
                <input
                  id="login-seller-pass"
                  type="password"
                  required
                  maxLength={64}
                  placeholder="Enter seller password"
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731]"
                />
              </div>

              {authError && (
                <p role="alert" className="text-sm font-medium text-red-400">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#00B06F] hover:bg-[#00C47C] rounded-md transition-colors cursor-pointer disabled:opacity-50"
              >
                {authSubmitting ? 'Signing In...' : 'Unlock Seller Settings'}
              </button>
            </form>
          )
        ) : (
          <>
            <div className="px-6 pt-4 pb-3 border-b border-[#393B3D] space-y-3">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Seller unlocked</span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1 hover:text-white underline cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Lock</span>
                </button>
              </div>

              {/* Quick Shop Status Bar */}
              <div className="p-2.5 rounded-lg bg-[#111216] border border-[#393B3D] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-3 h-3 rounded-full shrink-0 ${
                      draft.isOnline
                        ? 'bg-[#00C47C] shadow-[0_0_8px_rgba(0,196,124,0.7)] animate-pulse'
                        : 'bg-red-500'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-white">
                        Shop: {draft.isOnline ? 'ONLINE' : 'OFFLINE'}
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded font-semibold ${
                          draft.isOnline
                            ? 'bg-[#0D261D] text-[#00C47C] border border-[#00B06F]/40'
                            : 'bg-red-950/60 text-red-300 border border-red-800/50'
                        }`}
                      >
                        {draft.isOnline ? 'Active' : 'Away'}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {draft.isOnline
                        ? 'Taking orders & fast delivery'
                        : draft.offlineMessage || 'Offline / resting notice visible'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={togglingStatus}
                  onClick={handleToggleShopStatus}
                  className={`px-3 py-1.5 text-xs font-bold rounded transition-colors cursor-pointer shrink-0 disabled:opacity-50 ${
                    draft.isOnline
                      ? 'bg-[#232527] hover:bg-red-950/60 hover:text-red-300 hover:border-red-800 text-zinc-300 border border-[#393B3D]'
                      : 'bg-[#00B06F] hover:bg-[#00C47C] text-white shadow-sm'
                  }`}
                >
                  {togglingStatus ? 'Saving...' : draft.isOnline ? 'Go Offline' : 'Go Online'}
                </button>
              </div>

              <div className="grid grid-cols-5 gap-1 p-1 bg-[#111216] rounded-md border border-[#393B3D]">
                <button
                  type="button"
                  onClick={() => setActiveTab('stock')}
                  className={`py-2 px-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'stock'
                      ? 'bg-[#232527] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Stock
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className={`py-2 px-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'orders'
                      ? 'bg-[#232527] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Orders
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('receipts')}
                  className={`py-2 px-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'receipts'
                      ? 'bg-[#232527] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Receipts
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('messages')}
                  className={`py-2 px-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'messages'
                      ? 'bg-[#232527] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Messages
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('alerts')}
                  className={`py-2 px-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'alerts'
                      ? 'bg-[#232527] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Alerts
                </button>
              </div>
            </div>

            {activeTab === 'stock' && (
              <form onSubmit={handleSaveSettings} className="p-6 space-y-5 flex-1">
                {/* Shop Availability (Online / Offline) */}
                <div className="p-4 rounded-lg bg-[#111216] border border-[#393B3D] space-y-3">
                  <div>
                    <label className="block text-sm font-semibold text-white mb-0.5">
                      Shop Availability (Online / Offline)
                    </label>
                    <p className="text-xs text-zinc-400">
                      Toggle whether buyers see your shop as active (delivering fast) or away/resting.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, isOnline: true }))}
                      className={`p-2.5 rounded-md border text-center transition-colors cursor-pointer ${
                        draft.isOnline
                          ? 'bg-[#0D261D] border-[#00B06F] text-white font-bold'
                          : 'bg-[#232527] border-[#393B3D] text-zinc-400 hover:text-white'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#00C47C] shrink-0" />
                        <span className="text-xs">🟢 Online & Active</span>
                      </div>
                      <p className="text-[10px] text-zinc-400 mt-0.5">Ready to deliver Robux</p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, isOnline: false }))}
                      className={`p-2.5 rounded-md border text-center transition-colors cursor-pointer ${
                        !draft.isOnline
                          ? 'bg-red-950/40 border-red-700 text-red-200 font-bold'
                          : 'bg-[#232527] border-[#393B3D] text-zinc-400 hover:text-white'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-red-400 shrink-0" />
                        <span className="text-xs">🔴 Offline / Away</span>
                      </div>
                      <p className="text-[10px] text-zinc-400 mt-0.5">Orders queued / resting</p>
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1">
                      Custom Offline Notice (Optional)
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      placeholder="e.g. Sleeping right now! Orders will be delivered at 8:00 AM."
                      value={draft.offlineMessage || ''}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, offlineMessage: e.target.value }))
                      }
                      className="w-full px-3 py-2 text-xs text-white placeholder:text-zinc-500 bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731]"
                    />
                    <p className="text-[10px] text-zinc-400 mt-0.5">
                      Shown to buyers when shop is offline.
                    </p>
                  </div>
                </div>

                <div className="pb-5 border-b border-[#393B3D]">
                  <label
                    htmlFor="stock-left-input"
                    className="block text-sm font-semibold text-white mb-1.5"
                  >
                    Robux Stock Left (Visible to Buyers)
                  </label>
                  <input
                    id="stock-left-input"
                    type="number"
                    min={0}
                    step={50}
                    value={draft.availableStock}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        availableStock: Math.max(0, parseInt(e.target.value, 10) || 0),
                      }))
                    }
                    className="w-full px-3.5 py-2.5 text-xl font-bold font-mono tabular-nums text-white bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731] mb-2.5"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => adjustStock(-1000)}
                      className="px-2.5 py-1 text-xs font-mono border border-[#393B3D] bg-[#232527] rounded hover:border-zinc-400 cursor-pointer"
                    >
                      -1,000
                    </button>
                    <button
                      type="button"
                      onClick={() => adjustStock(1000)}
                      className="px-2.5 py-1 text-xs font-mono border border-[#393B3D] bg-[#232527] rounded hover:border-zinc-400 cursor-pointer"
                    >
                      +1,000
                    </button>
                    <button
                      type="button"
                      onClick={() => adjustStock(5000)}
                      className="px-2.5 py-1 text-xs font-mono border border-[#393B3D] bg-[#232527] rounded hover:border-zinc-400 cursor-pointer"
                    >
                      +5,000
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, availableStock: 0 }))}
                      className="px-2.5 py-1 text-xs font-medium text-red-400 border border-red-900/60 rounded hover:bg-red-950/50 cursor-pointer"
                    >
                      Mark Out of Stock (0)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1">
                      Price per 100 R$ (₱ Pesos)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="1"
                      value={Number((draft.ratePer1k / 10).toFixed(2))}
                      onChange={(e) => {
                        const per100 = Math.max(1, Number(e.target.value) || 0);
                        setDraft((prev) => ({
                          ...prev,
                          ratePer1k: Number((per100 * 10).toFixed(2)),
                        }));
                      }}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums text-white bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1">
                      USD Rate (₱ per $1 USD)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="1"
                      value={draft.phpPerUsd}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          phpPerUsd: Math.max(1, Number(e.target.value) || 58),
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums text-white bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1">
                      Store Name
                    </label>
                    <input
                      type="text"
                      value={draft.storeName}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, storeName: e.target.value }))
                      }
                      className="w-full px-3 py-2 text-sm text-white bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1">
                      Your Facebook (Support, Follow &amp; Vouches)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. fb.com/yourprofile"
                      value={draft.contactHandle}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, contactHandle: e.target.value }))
                      }
                      className="w-full px-3 py-2 text-sm text-white bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731]"
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-[#393B3D] space-y-4">
                  <p className="text-sm font-semibold text-white">
                    GCash &amp; BEP20 (BNB / USDT) Details
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-zinc-400 mb-1">
                        GCash Number
                      </label>
                      <input
                        type="text"
                        value={draft.gcashNumber}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, gcashNumber: e.target.value }))
                        }
                        className="w-full px-3 py-2 text-sm text-white bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-400 mb-1">
                        GCash Account Name
                      </label>
                      <input
                        type="text"
                        value={draft.gcashName}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, gcashName: e.target.value }))
                        }
                        className="w-full px-3 py-2 text-sm text-white bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1">
                      BEP20 Wallet Address (BNB / USDT on BSC Only)
                    </label>
                    <input
                      type="text"
                      placeholder="0x..."
                      value={draft.binanceId}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, binanceId: e.target.value }))
                      }
                      className="w-full px-3 py-2 text-sm font-mono text-white bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731]"
                    />
                  </div>
                </div>

                {saveError && (
                  <p role="alert" className="text-sm font-medium text-red-400">
                    {saveError}
                  </p>
                )}
                {saveMessage && (
                  <p className="inline-flex items-center gap-1.5 text-sm font-medium text-[#00C47C]">
                    <Check className="w-4 h-4" />
                    <span>{saveMessage}</span>
                  </p>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#00B06F] hover:bg-[#00C47C] rounded-md transition-colors cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Stock & Store Settings'}
                </button>
              </form>
            )}

            {activeTab === 'orders' && (
              <div className="p-6 space-y-4 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-zinc-400">
                    Latest buyer orders
                  </p>
                  <button
                    type="button"
                    onClick={loadOrders}
                    disabled={ordersLoading}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-zinc-300 border border-[#393B3D] bg-[#232527] hover:border-zinc-400 rounded cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${ordersLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>

                {saveError && (
                  <p role="alert" className="text-xs font-medium text-red-400">
                    {saveError}
                  </p>
                )}

                {ordersLoading ? (
                  <p className="text-sm text-zinc-400">Loading orders...</p>
                ) : orders.length === 0 ? (
                  <div className="py-12 text-center border border-dashed border-[#393B3D] rounded-lg">
                    <p className="text-sm font-medium text-zinc-300">No buyer orders yet</p>
                    <p className="text-xs text-zinc-500 mt-1">
                      When buyers submit an order, it will show up here.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#393B3D] border border-[#393B3D] rounded-lg bg-[#232527]">
                    {orders.map((order) => (
                      <div key={order.id} className="p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-white">
                            {order.id} <span aria-hidden="true">·</span> {order.robloxUsername}
                          </span>
                          <span className="text-sm font-mono tabular-nums font-semibold text-[#F5B731]">
                            {order.currencySymbol}
                            {order.totalPrice.toFixed(2)}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-400 font-mono tabular-nums">
                          {formatRobux(order.desiredRobux)} R$ <span aria-hidden="true">·</span>{' '}
                          {order.paymentMethod === 'Binance' ? 'BNB / USDT (BEP20)' : 'GCash'}{' '}
                          <span aria-hidden="true">·</span> {order.status}
                        </p>
                        {order.note && (
                          <p className="text-xs text-zinc-400">
                            Note: {order.note}
                          </p>
                        )}
                        {order.status === 'Pending' && (
                          <div className="flex flex-wrap gap-2 pt-2">
                            <button
                              type="button"
                              onClick={() => handleOrderAction(order, 'Delivered', false)}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#00B06F] hover:bg-[#00C47C] rounded cursor-pointer"
                            >
                              Mark Delivered (Deducts {formatRobux(order.desiredRobux)} R$)
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOrderAction(order, 'Cancelled', false)}
                              className="px-3 py-1.5 text-xs font-medium text-zinc-300 border border-[#393B3D] hover:bg-[#2F3134] rounded cursor-pointer"
                            >
                              Cancel Order
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'receipts' && (
              <div className="p-6 space-y-4 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-zinc-400">
                    Buyer receipts &amp; payment proofs
                  </p>
                  <button
                    type="button"
                    onClick={loadReceipts}
                    disabled={receiptsLoading}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-zinc-300 border border-[#393B3D] bg-[#232527] hover:border-zinc-400 rounded cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${receiptsLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>

                {receiptActionError && (
                  <p role="alert" className="text-xs font-medium text-red-400">
                    {receiptActionError}
                  </p>
                )}

                {receiptsLoading ? (
                  <p className="text-sm text-zinc-400">Loading receipts...</p>
                ) : receipts.length === 0 ? (
                  <div className="py-12 text-center border border-dashed border-[#393B3D] rounded-lg">
                    <p className="text-sm font-medium text-zinc-300">No payment proofs yet</p>
                    <p className="text-xs text-zinc-500 mt-1">
                      When buyers submit their receipt or Ref # / TxID, it appears here.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {receipts.map((receipt) => {
                      const alreadyMarkedDelivered = Boolean(deliveredOrderIds[receipt.orderId]);
                      const timeLabel = receipt.createdAt
                        ? new Date(receipt.createdAt).toLocaleString()
                        : 'Just now';
                      return (
                        <div
                          key={receipt.id}
                          className="p-4 rounded-lg border border-[#393B3D] bg-[#232527] space-y-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-semibold text-white">
                                {receipt.orderId} <span aria-hidden="true">·</span>{' '}
                                {receipt.robloxUsername}
                              </p>
                              <p className="text-[11px] text-zinc-400 mt-0.5">{timeLabel}</p>
                            </div>
                            <span className="text-xs font-mono tabular-nums font-semibold text-[#F5B731] text-right">
                              {receipt.amountLabel}
                            </span>
                          </div>

                          <div className="text-xs text-zinc-400 space-y-1">
                            <p>
                              Method:{' '}
                              <span className="text-zinc-200 font-medium">
                                {receipt.paymentMethod === 'Binance'
                                  ? 'BNB / USDT (BEP20)'
                                  : 'GCash (PHP)'}
                              </span>
                            </p>
                          </div>

                          <div className="p-3 rounded-md bg-[#111216] border border-[#393B3D] text-sm text-zinc-100 whitespace-pre-wrap break-words">
                            {receipt.message}
                          </div>

                          {receipt.screenshotData && (
                            <button
                              type="button"
                              onClick={() => setZoomedImage(receipt.screenshotData || null)}
                              className="group relative w-full rounded-md overflow-hidden border border-[#393B3D] bg-[#111216] cursor-pointer block"
                            >
                              <img
                                src={receipt.screenshotData}
                                alt={`Receipt screenshot for ${receipt.orderId}`}
                                className="max-h-44 w-full object-contain"
                              />
                              <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-white bg-black/75 rounded">
                                <ZoomIn className="w-3 h-3" />
                                <span>View Full</span>
                              </span>
                            </button>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <button
                              type="button"
                              disabled={alreadyMarkedDelivered}
                              onClick={() => handleMarkOrderDeliveredFromReceipt(receipt.orderId)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#00B06F] hover:bg-[#00C47C] rounded cursor-pointer disabled:opacity-60 disabled:cursor-default"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>
                                {alreadyMarkedDelivered ? 'Order Delivered (Stock Deducted)' : 'Mark Order Delivered & Deduct Stock'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteReceipt(receipt.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-400 border border-red-900/50 hover:bg-red-950/40 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'messages' && (
              <div className="p-6 space-y-4 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-[#00C47C]" />
                    <p className="text-xs font-medium text-zinc-400">
                      Buyer live messages ({messageThreads.length} {messageThreads.length === 1 ? 'chat' : 'chats'})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={loadMessages}
                    disabled={messagesLoading}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-zinc-300 border border-[#393B3D] bg-[#232527] hover:border-zinc-400 rounded cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${messagesLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>

                {messagesError && (
                  <p role="alert" className="text-xs font-medium text-red-400">
                    {messagesError}
                  </p>
                )}

                {messagesLoading ? (
                  <p className="text-sm text-zinc-400">Loading messages...</p>
                ) : messageThreads.length === 0 ? (
                  <div className="py-12 text-center border border-dashed border-[#393B3D] rounded-lg">
                    <p className="text-sm font-medium text-zinc-300">No buyer messages yet</p>
                    <p className="text-xs text-zinc-500 mt-1">
                      When buyers use &quot;Message Seller&quot; on the site, chats appear here.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {messageThreads.map((thread) => (
                      <div
                        key={thread.threadId}
                        className="p-4 rounded-lg border border-[#393B3D] bg-[#232527] space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-white">
                              {thread.buyerName}
                              {thread.orderId && (
                                <span className="ml-2 text-xs font-mono text-[#F5B731]">
                                  ({thread.orderId})
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-zinc-400 mt-0.5">
                              Last message:{' '}
                              {thread.latestAt
                                ? new Date(thread.latestAt).toLocaleString()
                                : 'Just now'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteMessageThread(thread.threadId)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-red-400 border border-red-900/50 hover:bg-red-950/40 rounded cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        </div>

                        <div className="max-h-56 overflow-y-auto space-y-2 p-2.5 rounded-md bg-[#111216] border border-[#393B3D]">
                          {thread.messages.map((msg) => {
                            const isSeller = msg.senderRole === 'seller';
                            return (
                              <div
                                key={msg.id}
                                className={`flex flex-col ${isSeller ? 'items-end' : 'items-start'}`}
                              >
                                <div
                                  className={`max-w-[85%] rounded-lg px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                                    isSeller
                                      ? 'bg-[#00B06F] text-white'
                                      : 'bg-[#232527] border border-[#393B3D] text-zinc-100'
                                  }`}
                                >
                                  {msg.message}
                                </div>
                                <span className="text-[10px] text-zinc-500 mt-0.5 px-1">
                                  {isSeller ? 'You (Seller)' : msg.senderName} ·{' '}
                                  {msg.createdAt
                                    ? new Date(msg.createdAt).toLocaleTimeString([], {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })
                                    : ''}
                                </span>
                              </div>
                            );
                          })}
                        </div>

                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleReplyMessage(thread.threadId);
                          }}
                          className="flex gap-2"
                        >
                          <input
                            type="text"
                            maxLength={500}
                            placeholder={`Reply to ${thread.buyerName}...`}
                            value={replyDrafts[thread.threadId] || ''}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({
                                ...prev,
                                [thread.threadId]: e.target.value,
                              }))
                            }
                            className="flex-1 px-3 py-2 text-xs text-white placeholder:text-zinc-500 bg-[#111216] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#00B06F]"
                          />
                          <button
                            type="submit"
                            disabled={
                              replySendingThread === thread.threadId ||
                              !(replyDrafts[thread.threadId] || '').trim()
                            }
                            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-[#00B06F] hover:bg-[#00C47C] rounded-md cursor-pointer disabled:opacity-50 shrink-0"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>
                              {replySendingThread === thread.threadId ? 'Sending...' : 'Reply'}
                            </span>
                          </button>
                        </form>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'alerts' && (
              <div className="p-6 space-y-5 flex-1">
                <div className="flex items-start gap-3">
                  <Bell className="w-5 h-5 text-[#F5B731] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-base font-bold text-white">Phone Push Notifications</h3>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Get an instant buzz on your iPhone or Android whenever a buyer places an order or sends a payment receipt—even when your browser is closed.
                    </p>
                  </div>
                </div>

                <div className="rounded-lg bg-[#232527] border border-[#393B3D] p-4 space-y-2 text-xs text-zinc-300 leading-relaxed">
                  <p className="font-semibold text-white">How to connect your phone (Free):</p>
                  <p>1. Install the free <strong>ntfy</strong> app on iPhone or Android.</p>
                  <p>2. Tap <strong>Generate Topic</strong> below (or enter a private 8+ character code) and click <strong>Save Alert Topic</strong>.</p>
                  <p>3. In the <strong>ntfy</strong> app, tap <strong>+</strong> and subscribe to that exact same topic name.</p>
                </div>

                {alertsLoading ? (
                  <p className="text-sm text-zinc-400">Loading alert settings...</p>
                ) : (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!sellerToken) return;
                      setAlertsSaving(true);
                      setAlertsError(null);
                      setAlertsSuccess(null);
                      try {
                        const saved = await saveSellerNotifications(sellerToken, ntfyTopic.trim());
                        setNtfyTopic(saved.ntfyTopic);
                        setAlertsSuccess(
                          saved.ntfyTopic
                            ? 'Phone notifications enabled! Subscribe to this topic in your ntfy app.'
                            : 'Phone notifications turned off.'
                        );
                      } catch (error) {
                        setAlertsError(handleUnauthorized(error));
                      } finally {
                        setAlertsSaving(false);
                      }
                    }}
                    className="space-y-4"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label htmlFor="ntfy-topic-input" className="text-xs font-medium text-zinc-300">
                          Private ntfy Topic Name
                        </label>
                        {!ntfyEnvLocked && (
                          <button
                            type="button"
                            onClick={() => {
                              const bytes = new Uint8Array(6);
                              window.crypto.getRandomValues(bytes);
                              const suffix = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
                              setNtfyTopic(`robuxplus-${suffix}`);
                              setAlertsSuccess(null);
                              setAlertsError(null);
                            }}
                            className="text-xs font-medium text-[#F5B731] hover:underline cursor-pointer"
                          >
                            Generate Topic
                          </button>
                        )}
                      </div>

                      <div className="flex gap-2">
                        <input
                          id="ntfy-topic-input"
                          type="text"
                          disabled={ntfyEnvLocked}
                          placeholder="e.g. robuxplus-a9f3c21b"
                          value={ntfyTopic}
                          onChange={(e) => setNtfyTopic(e.target.value)}
                          className="flex-1 px-3 py-2 text-sm font-mono text-white placeholder:text-zinc-500 bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731] disabled:opacity-60"
                        />
                        {ntfyTopic.trim() && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(ntfyTopic.trim());
                                setCopiedTopic(true);
                                setTimeout(() => setCopiedTopic(false), 2000);
                              } catch {
                                setCopiedTopic(false);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-zinc-200 bg-[#232527] border border-[#393B3D] hover:border-zinc-400 rounded-md cursor-pointer shrink-0"
                          >
                            {copiedTopic ? <Check className="w-3.5 h-3.5 text-[#00C47C]" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>{copiedTopic ? 'Copied' : 'Copy'}</span>
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-500 mt-1">
                        Keep this topic private—anyone subscribed to it receives your order alerts.
                      </p>
                    </div>

                    {alertsError && (
                      <p role="alert" className="text-xs font-medium text-red-400">
                        {alertsError}
                      </p>
                    )}
                    {alertsSuccess && (
                      <p className="text-xs font-medium text-[#00C47C]">{alertsSuccess}</p>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {!ntfyEnvLocked && (
                        <button
                          type="submit"
                          disabled={alertsSaving}
                          className="py-2.5 px-4 text-sm font-semibold text-white bg-[#00B06F] hover:bg-[#00C47C] rounded-md transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {alertsSaving ? 'Saving...' : 'Save Alert Topic'}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={alertsTesting || !ntfyTopic.trim()}
                        onClick={async () => {
                          if (!sellerToken) return;
                          setAlertsTesting(true);
                          setAlertsError(null);
                          setAlertsSuccess(null);
                          try {
                            await sendTestSellerNotification(sellerToken, ntfyTopic.trim());
                            setAlertsSuccess('Test alert sent! Check your phone ntfy app.');
                          } catch (error) {
                            setAlertsError(handleUnauthorized(error));
                          } finally {
                            setAlertsTesting(false);
                          }
                        }}
                        className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-sm font-semibold text-zinc-200 bg-[#232527] hover:bg-[#2F3134] border border-[#393B3D] rounded-md transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5 text-[#F5B731]" />
                        <span>{alertsTesting ? 'Sending...' : 'Send Test Alert'}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {zoomedImage && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setZoomedImage(null)}
        >
          <button
            type="button"
            onClick={() => setZoomedImage(null)}
            aria-label="Close full screenshot"
            className="absolute top-4 right-4 p-2.5 text-white bg-[#191B1F] border border-[#393B3D] rounded-md hover:bg-[#232527] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={zoomedImage}
            alt="Full receipt proof"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] max-w-full object-contain rounded-lg border border-[#393B3D]"
          />
        </div>
      )}
    </div>
  );
};
