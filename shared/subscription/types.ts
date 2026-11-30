export type SubscriptionTier = 'guest' | 'free' | 'plus';

export interface SubscriptionStatus {
  tier: SubscriptionTier;
  isActive: boolean;
  expiryDate?: string | null;
  productId?: string | null;
  willRenew?: boolean;
  /** Active receipts on the device store, used to confirm an account handover. */
  deviceStoreReceipts?: string[];
}

export type PurchaseInterval = 'monthly' | 'annual';

export interface PurchasePackage {
  id: string;
  interval: PurchaseInterval;
  price: number; // Numeric price for calculations (e.g. discount)
  priceFormatted: string;
  currency: string;
  title?: string;
  description?: string;
  /** Free-trial length in days when the store offers one to this user (null otherwise). */
  freeTrialDays?: number | null;
}
