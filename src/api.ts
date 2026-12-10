import {
  ChatMessage,
  OrderStatus,
  PaymentMethodType,
  PaymentReceipt,
  RobuxOrder,
  StoreConfig,
} from './types';

async function parseJson<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchStoreConfig(): Promise<StoreConfig> {
  const res = await fetch('/api/store', { cache: 'no-store' });
  return parseJson<StoreConfig>(res);
}

export async function createOrder(input: {
  robloxUsername: string;
  note: string;
  desiredRobux: number;
  paymentMethod: PaymentMethodType;
  buyerCurrency: 'PHP' | 'USD';
}): Promise<{ order: RobuxOrder; availableStock: number }> {
  const res = await fetch('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return parseJson<{ order: RobuxOrder; availableStock: number }>(res);
}

export interface OrderStatusInfo {
  id: string;
  desiredRobux: number;
  totalPrice: number;
  currencySymbol: string;
  paymentMethod: PaymentMethodType;
  status: OrderStatus;
  createdAt: string;
}

export async function fetchOrderStatus(orderId: string): Promise<OrderStatusInfo> {
  const res = await fetch(`/api/orders/${encodeURIComponent(orderId.trim())}/status`, {
    cache: 'no-store',
  });
  return parseJson<OrderStatusInfo>(res);
}

export async function submitReceipt(input: {
  orderId: string;
  robloxUsername: string;
  paymentMethod: PaymentMethodType;
  amountLabel: string;
  message: string;
  screenshotData?: string;
}): Promise<{ id: string }> {
  const res = await fetch('/api/receipts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return parseJson<{ id: string }>(res);
}

export interface SellerAuthStatus {
  envConfigured: boolean;
  hasPasscode: boolean;
  authenticated: boolean;
}

export async function fetchSellerAuthStatus(
  token: string | null
): Promise<SellerAuthStatus> {
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch('/api/seller/auth/status', { headers, cache: 'no-store' });
  return parseJson<SellerAuthStatus>(res);
}

export async function setupSellerPasscode(passcode: string): Promise<{ token: string }> {
  const res = await fetch('/api/seller/auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  return parseJson<{ token: string }>(res);
}

export async function loginSeller(passcode: string): Promise<{ token: string }> {
  const res = await fetch('/api/seller/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  return parseJson<{ token: string }>(res);
}

export async function saveSellerStoreConfig(
  token: string,
  config: StoreConfig
): Promise<StoreConfig> {
  const res = await fetch('/api/seller/store', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(config),
  });
  return parseJson<StoreConfig>(res);
}

export async function updateSellerStoreStatus(
  token: string,
  isOnline: boolean,
  offlineMessage?: string
): Promise<StoreConfig> {
  const res = await fetch('/api/seller/store/status', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ isOnline, offlineMessage }),
  });
  return parseJson<StoreConfig>(res);
}

export async function fetchSellerOrders(token: string): Promise<RobuxOrder[]> {
  const res = await fetch('/api/seller/orders', {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const data = await parseJson<{ orders: RobuxOrder[] }>(res);
  return data.orders;
}

export async function updateSellerOrderStatus(
  token: string,
  orderId: string,
  status: OrderStatus,
  restoreStock: boolean
): Promise<{ order: RobuxOrder; availableStock: number }> {
  const res = await fetch(`/api/seller/orders/${encodeURIComponent(orderId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ status, restoreStock }),
  });
  return parseJson<{ order: RobuxOrder; availableStock: number }>(res);
}

export async function fetchSellerReceipts(token: string): Promise<PaymentReceipt[]> {
  const res = await fetch('/api/seller/receipts', {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const data = await parseJson<{ receipts: PaymentReceipt[] }>(res);
  return data.receipts;
}

export async function deleteSellerReceipt(token: string, receiptId: string): Promise<void> {
  const res = await fetch(`/api/seller/receipts/${encodeURIComponent(receiptId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  await parseJson<{ ok: boolean }>(res);
}

export interface SellerNotificationSettings {
  ntfyTopic: string;
  envLocked: boolean;
}

export async function fetchSellerNotifications(
  token: string
): Promise<SellerNotificationSettings> {
  const res = await fetch('/api/seller/notifications', {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  return parseJson<SellerNotificationSettings>(res);
}

export async function saveSellerNotifications(
  token: string,
  ntfyTopic: string
): Promise<{ ntfyTopic: string }> {
  const res = await fetch('/api/seller/notifications', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ ntfyTopic }),
  });
  return parseJson<{ ntfyTopic: string }>(res);
}

export async function sendTestSellerNotification(
  token: string,
  ntfyTopic?: string
): Promise<{ ok: boolean }> {
  const res = await fetch('/api/seller/notifications/test', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ ntfyTopic: ntfyTopic || '' }),
  });
  return parseJson<{ ok: boolean }>(res);
}

export interface RobloxUser {
  id: number;
  username: string;
  displayName: string;
  hasVerifiedBadge: boolean;
  avatarUrl?: string;
}

export interface RobloxLookupResult {
  query: string;
  exactMatch?: RobloxUser | null;
  matches: RobloxUser[];
}

export async function fetchRobloxUser(query: string): Promise<RobloxLookupResult> {
  const clean = query.trim().replace(/^@/, '');
  if (!clean) {
    return { query: '', exactMatch: null, matches: [] };
  }
  const res = await fetch(`/api/roblox/user/${encodeURIComponent(clean)}`, {
    cache: 'no-store',
  });
  return parseJson<RobloxLookupResult>(res);
}

export async function fetchBuyerMessages(threadId: string): Promise<ChatMessage[]> {
  const res = await fetch(`/api/messages?threadId=${encodeURIComponent(threadId)}`, {
    cache: 'no-store',
  });
  const data = await parseJson<{ messages: ChatMessage[] }>(res);
  return data.messages;
}

export async function sendBuyerMessage(input: {
  threadId: string;
  senderName: string;
  orderId?: string;
  message: string;
}): Promise<ChatMessage> {
  const res = await fetch('/api/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await parseJson<{ message: ChatMessage }>(res);
  return data.message;
}

export async function fetchSellerMessages(token: string): Promise<ChatMessage[]> {
  const res = await fetch('/api/seller/messages', {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const data = await parseJson<{ messages: ChatMessage[] }>(res);
  return data.messages;
}

export async function replySellerMessage(
  token: string,
  threadId: string,
  message: string
): Promise<ChatMessage> {
  const res = await fetch('/api/seller/messages/reply', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ threadId, message }),
  });
  const data = await parseJson<{ message: ChatMessage }>(res);
  return data.message;
}

export async function deleteSellerMessageThread(token: string, threadId: string): Promise<void> {
  const res = await fetch(`/api/seller/messages/${encodeURIComponent(threadId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  await parseJson<{ ok: boolean }>(res);
}


