-- Enable vector extension for semantic memory search if needed later
CREATE EXTENSION IF NOT EXISTS vector;

-- 1. Users Table (Tracks each person interacting with the assistant)
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    phone_number TEXT UNIQUE NOT NULL,
    name TEXT,
    timezone TEXT DEFAULT 'Africa/Kigali',
    mode TEXT CHECK (mode IS NULL OR mode IN ('personal', 'shop')),
    preferred_language TEXT DEFAULT 'rw' CHECK (preferred_language IN ('rw', 'en', 'fr')),
    last_digest_date TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Safe migrations for existing deployments
ALTER TABLE users ADD COLUMN IF NOT EXISTS mode TEXT CHECK (mode IS NULL OR mode IN ('personal', 'shop'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS preferred_language TEXT DEFAULT 'rw' CHECK (preferred_language IN ('rw', 'en', 'fr'));

-- 2. Conversation History Table (Stores recent chat messages for context)
CREATE TABLE IF NOT EXISTS conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    role TEXT CHECK (role IN ('user', 'model', 'system')) NOT NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. Memory Table (Stores persistent facts, user preferences, and notes)
CREATE TABLE IF NOT EXISTS memories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    category TEXT DEFAULT 'general', -- e.g. preference, goal, fact, note
    content TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 4. Tasks & Daily Plan Table (Stores scheduled items and to-do tasks)
CREATE TABLE IF NOT EXISTS tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed')),
    due_date TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 5. Reminders Table (Stores one-time and recurring notifications)
CREATE TABLE IF NOT EXISTS reminders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    message TEXT NOT NULL,
    remind_at TIMESTAMP WITH TIME ZONE NOT NULL,
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'cancelled')),
    recurrence TEXT CHECK (recurrence IS NULL OR recurrence IN ('daily', 'weekly', 'monthly')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 6. Processed Webhook Messages (Prevents double-processing if Meta retries a webhook delivery)
CREATE TABLE IF NOT EXISTS processed_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id TEXT UNIQUE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ============================================================================
-- SHOP ASSISTANT TABLES (v1: 1 owner = 1 shop; extensible to multi-staff in v2)
-- ============================================================================

-- 7. Shops Table
CREATE TABLE IF NOT EXISTS shops (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL DEFAULT 'Boutique',
    currency TEXT NOT NULL DEFAULT 'RWF',
    morning_brief_time TEXT NOT NULL DEFAULT '07:30',
    closing_report_time TEXT NOT NULL DEFAULT '21:00',
    last_morning_brief_date TEXT,
    last_closing_report_date TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 8. Hybrid Inventory Items Table
CREATE TABLE IF NOT EXISTS inventory_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    unit TEXT NOT NULL DEFAULT 'pcs', -- e.g. kg, pcs, liters, crates, sacks
    quantity_on_hand NUMERIC NOT NULL DEFAULT 0,
    low_stock_threshold NUMERIC NOT NULL DEFAULT 5,
    cost_price_rwf NUMERIC,
    selling_price_rwf NUMERIC,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 9. Customer Credit / Debt Book ("Amadeni")
CREATE TABLE IF NOT EXISTS customer_debts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    customer_name TEXT NOT NULL,
    customer_phone TEXT,
    original_amount_rwf NUMERIC NOT NULL,
    remaining_amount_rwf NUMERIC NOT NULL,
    items_summary TEXT,
    due_date TIMESTAMP WITH TIME ZONE,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'partial', 'paid', 'voided')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 10. Shop Ledger Transactions
CREATE TABLE IF NOT EXISTS shop_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('sale', 'stock_purchase', 'expense', 'debt_payment')),
    payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'momo', 'credit')),
    amount_rwf NUMERIC NOT NULL,
    momo_fee_rwf NUMERIC NOT NULL DEFAULT 0,
    momo_tx_id TEXT,
    description TEXT,
    items_json JSONB,
    related_debt_id UUID REFERENCES customer_debts(id) ON DELETE SET NULL,
    source TEXT NOT NULL DEFAULT 'text' CHECK (source IN ('text', 'voice', 'momo_sms', 'photo_batch')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'voided')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 11. Pending Batches (Staging for notebook/ikaye OCR photos & bulk MoMo SMS confirmation)
CREATE TABLE IF NOT EXISTS pending_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    batch_type TEXT NOT NULL CHECK (batch_type IN ('photo_ocr', 'momo_bulk')),
    payload_json JSONB NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'cancelled')),
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create Indexes for fast lookup
CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone_number);
CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reminders_status_time ON reminders(status, remind_at);
CREATE INDEX IF NOT EXISTS idx_memories_user ON memories(user_id);
CREATE INDEX IF NOT EXISTS idx_shops_owner ON shops(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_inventory_shop ON inventory_items(shop_id);
CREATE INDEX IF NOT EXISTS idx_debts_shop_status ON customer_debts(shop_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_shop_tx_shop_created ON shop_transactions(shop_id, status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_shop_tx_momo_unique
    ON shop_transactions(shop_id, momo_tx_id)
    WHERE momo_tx_id IS NOT NULL AND status = 'active';
CREATE INDEX IF NOT EXISTS idx_pending_batches_shop ON pending_batches(shop_id, status, created_at DESC);

-- Enable Row Level Security (RLS) for security best practice
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE processed_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_debts ENABLE ROW LEVEL SECURITY;
ALTER TABLE shop_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE pending_batches ENABLE ROW LEVEL SECURITY;
