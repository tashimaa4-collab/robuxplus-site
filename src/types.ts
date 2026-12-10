export type PaymentMethodType = 'GCash' | 'Binance';

export type OrderStatus = 'Pending' | 'Delivered' | 'Cancelled';

export interface StoreConfig {
  storeName: string;
  ratePer1k: number;
  currencySymbol: string;
  phpPerUsd: number;
  availableStock: number;
  minOrder: number;
  maxOrder: number;
  contactHandle: string;
  gcashNumber: string;
  gcashName: string;
  binanceId: string;
  binanceNote: string;
  isOnline: boolean;
  offlineMessage?: string;
}

export interface RobuxOrder {
  id: string;
  createdAt: string;
  robloxUsername: string;
  note: string;
  desiredRobux: number;
  totalPrice: number;
  currencySymbol: string;
  paymentMethod: PaymentMethodType;
  paymentTarget: string;
  buyerContact: string;
  status: OrderStatus;
}

export interface PaymentReceipt {
  id: string;
  orderId: string;
  robloxUsername: string;
  buyerContact: string;
  paymentMethod: PaymentMethodType;
  amountLabel: string;
  message: string;
  screenshotData?: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  senderName: string;
  orderId: string;
  senderRole: 'buyer' | 'seller';
  message: string;
  createdAt: string;
}

export const DEFAULT_STORE_CONFIG: StoreConfig = {
  storeName: 'RobuxPlus',
  ratePer1k: 500, // ₱50 per 100 Robux
  currencySymbol: '₱',
  phpPerUsd: 58,
  availableStock: 25000,
  minOrder: 100,
  maxOrder: 100000,
  contactHandle: 'FB: facebook.com/yourprofile',
  gcashNumber: '0917-000-0000',
  gcashName: 'Juan D.',
  binanceId: '0x0000000000000000000000000000000000000000',
  binanceNote: 'BNB or USDT (BEP20 / BSC Network Only)',
  isOnline: true,
  offlineMessage: '',
};

export function calculatePricePhp(desiredRobux: number, ratePer1k: number): number {
  return Number(((desiredRobux / 1000) * ratePer1k).toFixed(2));
}

export function calculateUsdFromPhp(phpAmount: number, phpPerUsd: number): number {
  const safeRate = phpPerUsd > 0 ? phpPerUsd : 58;
  return Number((phpAmount / safeRate).toFixed(2));
}

export function formatPhpShort(phpAmount: number): string {
  return Number.isInteger(phpAmount) ? phpAmount.toFixed(0) : phpAmount.toFixed(2);
}

export function formatRobux(amount: number): string {
  return amount.toLocaleString('en-US');
}
