export type AssistantMode = 'personal' | 'shop';
export type PreferredLanguage = 'rw' | 'en' | 'fr';

export interface UserProfile {
  id: string;
  phone_number: string;
  name?: string;
  timezone: string;
  mode?: AssistantMode | null;
  preferred_language?: PreferredLanguage;
  last_digest_date?: string | null;
  created_at: string;
}

export interface ConversationMessage {
  id?: string;
  user_id: string;
  role: 'user' | 'model' | 'system';
  content: string;
  created_at?: string;
}

export interface Memory {
  id?: string;
  user_id: string;
  category: string;
  content: string;
  created_at?: string;
}

export interface Task {
  id?: string;
  user_id: string;
  title: string;
  description?: string;
  status: 'pending' | 'in_progress' | 'completed';
  due_date?: string;
  created_at?: string;
}

export interface Reminder {
  id?: string;
  user_id: string;
  message: string;
  remind_at: string;
  status: 'pending' | 'sent' | 'cancelled';
  recurrence?: 'daily' | 'weekly' | 'monthly' | null;
  created_at?: string;
  users?: {
    phone_number: string;
    name?: string;
  };
}

// Shop Assistant Interfaces
export interface Shop {
  id: string;
  owner_user_id: string;
  name: string;
  currency: string;
  morning_brief_time: string;
  closing_report_time: string;
  last_morning_brief_date?: string | null;
  last_closing_report_date?: string | null;
  created_at: string;
}

export interface InventoryItem {
  id: string;
  shop_id: string;
  name: string;
  unit: string;
  quantity_on_hand: number;
  low_stock_threshold: number;
  cost_price_rwf?: number | null;
  selling_price_rwf?: number | null;
  created_at?: string;
  updated_at?: string;
}

export type ShopTransactionType = 'sale' | 'stock_purchase' | 'expense' | 'debt_payment';
export type PaymentMethod = 'cash' | 'momo' | 'credit';
export type TransactionSource = 'text' | 'voice' | 'momo_sms' | 'photo_batch';

export interface ShopTransactionLineItem {
  item_id?: string;
  name: string;
  quantity: number;
  unit?: string;
  unit_price_rwf?: number;
  cost_price_rwf?: number | null;
  /** Signed delta actually applied to inventory_items.quantity_on_hand, so Undo can reverse it. */
  applied_stock_delta?: number;
}

export interface DebtReductionRecord {
  debt_id: string;
  customer_name: string;
  reduced_amount_rwf: number;
}

export interface ShopTransactionMetadata {
  line_items?: ShopTransactionLineItem[];
  debt_reductions?: DebtReductionRecord[];
}

export interface ShopTransaction {
  id: string;
  shop_id: string;
  type: ShopTransactionType;
  payment_method: PaymentMethod;
  amount_rwf: number;
  momo_fee_rwf: number;
  momo_tx_id?: string | null;
  description?: string | null;
  items_json?: ShopTransactionMetadata | null;
  related_debt_id?: string | null;
  source: TransactionSource;
  status: 'active' | 'voided';
  created_at: string;
}

export interface CustomerDebt {
  id: string;
  shop_id: string;
  customer_name: string;
  customer_phone?: string | null;
  original_amount_rwf: number;
  remaining_amount_rwf: number;
  items_summary?: string | null;
  due_date?: string | null;
  status: 'open' | 'partial' | 'paid' | 'voided';
  created_at: string;
}

export interface StagedEntry {
  entry_kind: 'transaction' | 'debt' | 'debt_payment';
  type?: ShopTransactionType;
  payment_method: PaymentMethod;
  amount_rwf: number;
  momo_fee_rwf?: number;
  momo_tx_id?: string;
  description?: string;
  customer_name?: string;
  customer_phone?: string;
  due_date_iso?: string;
  items?: Array<{
    name: string;
    quantity: number;
    unit?: string;
    unit_price_rwf?: number;
  }>;
}

export interface PendingBatch {
  id: string;
  shop_id: string;
  batch_type: 'photo_ocr' | 'momo_bulk';
  payload_json: StagedEntry[];
  status: 'pending' | 'confirmed' | 'cancelled';
  expires_at: string;
  created_at: string;
}

export interface DailyShopSummary {
  dateLabel: string;
  cashSalesRwf: number;
  momoSalesRwf: number;
  creditSalesRwf: number;
  cashDebtCollectedRwf: number;
  momoDebtCollectedRwf: number;
  stockPurchasesCashRwf: number;
  stockPurchasesMomoRwf: number;
  expensesCashRwf: number;
  expensesMomoRwf: number;
  momoFeesRwf: number;
  netCashChangeRwf: number;
  netMomoChangeRwf: number;
  estimatedGrossMarginRwf?: number;
  totalOpenDebtsRwf: number;
  openDebtsCount: number;
  lowStockItems: InventoryItem[];
  transactionCount: number;
}

export interface ParsedMoMoSms {
  rawText: string;
  txId?: string;
  direction: 'in' | 'out';
  amountRwf: number;
  feeRwf: number;
  counterpartyName?: string;
  counterpartyPhone?: string;
  balanceAfterRwf?: number;
  suggestedType: 'sale' | 'expense';
}

// WhatsApp Webhook Interfaces
export interface WhatsAppMessage {
  from: string; // Sender's phone number e.g. "15551234567"
  id: string;
  timestamp: string;
  type: 'text' | 'audio' | 'image' | 'document' | 'interactive' | 'unknown';
  text?: {
    body: string;
  };
  audio?: {
    id: string;
    mime_type: string;
  };
  image?: {
    id: string;
    mime_type: string;
    caption?: string;
  };
  interactive?: {
    type: string;
    button_reply?: {
      id: string;
      title: string;
    };
  };
}

export interface WhatsAppWebhookPayload {
  object: string;
  entry?: Array<{
    id: string;
    changes?: Array<{
      value: {
        messaging_product: string;
        metadata: {
          display_phone_number: string;
          phone_number_id: string;
        };
        contacts?: Array<{
          profile: {
            name: string;
          };
          wa_id: string;
        }>;
        messages?: WhatsAppMessage[];
      };
      field: string;
    }>;
  }>;
}
