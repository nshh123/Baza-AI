import { supabase } from './supabase';
import {
  Shop,
  InventoryItem,
  ShopTransaction,
  ShopTransactionType,
  PaymentMethod,
  TransactionSource,
  ShopTransactionLineItem,
  CustomerDebt,
  StagedEntry,
  PendingBatch,
  DailyShopSummary,
  UserProfile,
} from '../types';
import { getLocalDayBoundsUTC, getLocalDateString } from '../utils/timezone';

export interface RecordTransactionInput {
  type: ShopTransactionType;
  payment_method: PaymentMethod;
  amount_rwf: number;
  momo_fee_rwf?: number;
  momo_tx_id?: string;
  description?: string;
  source?: TransactionSource;
  related_debt_id?: string;
  items?: Array<{
    name: string;
    quantity: number;
    unit?: string;
    unit_price_rwf?: number;
  }>;
}

export interface RecordDebtInput {
  customer_name: string;
  customer_phone?: string;
  amount_rwf: number;
  items_summary?: string;
  due_date_iso?: string;
  source?: TransactionSource;
  items?: Array<{
    name: string;
    quantity: number;
    unit?: string;
    unit_price_rwf?: number;
  }>;
}

function normalizeRowNumbers(item: any): InventoryItem {
  return {
    ...item,
    quantity_on_hand: Number(item.quantity_on_hand ?? 0),
    low_stock_threshold: Number(item.low_stock_threshold ?? 0),
    cost_price_rwf: item.cost_price_rwf !== null && item.cost_price_rwf !== undefined ? Number(item.cost_price_rwf) : null,
    selling_price_rwf: item.selling_price_rwf !== null && item.selling_price_rwf !== undefined ? Number(item.selling_price_rwf) : null,
  };
}

function normalizeDebtNumbers(debt: any): CustomerDebt {
  return {
    ...debt,
    original_amount_rwf: Number(debt.original_amount_rwf ?? 0),
    remaining_amount_rwf: Number(debt.remaining_amount_rwf ?? 0),
  };
}

function normalizeTransactionNumbers(tx: any): ShopTransaction {
  return {
    ...tx,
    amount_rwf: Number(tx.amount_rwf ?? 0),
    momo_fee_rwf: Number(tx.momo_fee_rwf ?? 0),
  };
}

/**
 * Fetch the shop owned by a user, if one exists.
 */
export async function getShopByOwner(ownerUserId: string): Promise<Shop | null> {
  if (!supabase || !ownerUserId) return null;
  try {
    const { data } = await supabase
      .from('shops')
      .select('*')
      .eq('owner_user_id', ownerUserId)
      .maybeSingle();

    return (data as Shop) || null;
  } catch (error: any) {
    console.error('❌ Error fetching shop by owner:', error.message);
    return null;
  }
}

/**
 * Get existing shop for owner or create a default one.
 */
export async function getOrCreateShop(ownerUserId: string, shopName?: string): Promise<Shop | null> {
  if (!supabase || !ownerUserId) return null;
  try {
    const existing = await getShopByOwner(ownerUserId);
    if (existing) {
      if (shopName && shopName.trim() && existing.name === 'Boutique') {
        return (await updateShopSettings(existing.id, { name: shopName.trim() })) || existing;
      }
      return existing;
    }

    const { data, error } = await supabase
      .from('shops')
      .insert({
        owner_user_id: ownerUserId,
        name: shopName?.trim() || 'Boutique',
        currency: 'RWF',
      })
      .select()
      .single();

    if (error) throw error;
    return data as Shop;
  } catch (error: any) {
    console.error('❌ Error in getOrCreateShop:', error.message);
    return null;
  }
}

/**
 * Update shop name or daily report schedule times ('HH:MM').
 */
export async function updateShopSettings(
  shopId: string,
  updates: Partial<Pick<Shop, 'name' | 'morning_brief_time' | 'closing_report_time'>>
): Promise<Shop | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('shops')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', shopId)
      .select()
      .single();

    if (error) throw error;
    return data as Shop;
  } catch (error: any) {
    console.error('❌ Error updating shop settings:', error.message);
    return null;
  }
}

/**
 * Fetch all shops joined with their owner profile (for scheduled morning/evening reports).
 */
export async function getAllShopsWithOwners(): Promise<Array<Shop & { users?: UserProfile }>> {
  if (!supabase) return [];
  try {
    const { data, error } = await supabase
      .from('shops')
      .select('*, users!shops_owner_user_id_fkey(*)');

    if (error) throw error;
    return (data || []) as Array<Shop & { users?: UserProfile }>;
  } catch (error: any) {
    console.error('❌ Error fetching shops with owners:', error.message);
    return [];
  }
}

/**
 * Atomically claim today's morning brief slot for a shop.
 */
export async function claimShopMorningBriefSlot(shopId: string, localDate: string): Promise<boolean> {
  if (!supabase) return true;
  try {
    const { data, error } = await supabase
      .from('shops')
      .update({ last_morning_brief_date: localDate })
      .eq('id', shopId)
      .or(`last_morning_brief_date.is.null,last_morning_brief_date.neq.${localDate}`)
      .select('id');

    if (error) return false;
    return !!(data && data.length > 0);
  } catch {
    return false;
  }
}

/**
 * Atomically claim today's closing report slot for a shop.
 */
export async function claimShopClosingReportSlot(shopId: string, localDate: string): Promise<boolean> {
  if (!supabase) return true;
  try {
    const { data, error } = await supabase
      .from('shops')
      .update({ last_closing_report_date: localDate })
      .eq('id', shopId)
      .or(`last_closing_report_date.is.null,last_closing_report_date.neq.${localDate}`)
      .select('id');

    if (error) return false;
    return !!(data && data.length > 0);
  } catch {
    return false;
  }
}

// ============================================================================
// INVENTORY MANAGEMENT
// ============================================================================

export async function getShopInventory(shopId: string): Promise<InventoryItem[]> {
  if (!supabase) return [];
  try {
    const { data, error } = await supabase
      .from('inventory_items')
      .select('*')
      .eq('shop_id', shopId)
      .order('name', { ascending: true });

    if (error) throw error;
    return (data || []).map(normalizeRowNumbers);
  } catch (error: any) {
    console.error('❌ Error fetching shop inventory:', error.message);
    return [];
  }
}

export async function getLowStockItems(shopId: string): Promise<InventoryItem[]> {
  const all = await getShopInventory(shopId);
  return all.filter((item) => item.quantity_on_hand <= item.low_stock_threshold);
}

/**
 * Create or update a tracked inventory item (matched case-insensitively by name).
 */
export async function upsertInventoryItem(
  shopId: string,
  params: {
    name: string;
    unit?: string;
    quantity_on_hand?: number;
    low_stock_threshold?: number;
    cost_price_rwf?: number;
    selling_price_rwf?: number;
  }
): Promise<InventoryItem | null> {
  if (!supabase) return null;
  try {
    const cleanName = params.name.trim();
    const { data: candidates } = await supabase
      .from('inventory_items')
      .select('*')
      .eq('shop_id', shopId)
      .ilike('name', cleanName);

    const existing = candidates?.[0];
    if (existing) {
      const updates: Record<string, any> = { updated_at: new Date().toISOString() };
      if (params.unit !== undefined) updates.unit = params.unit;
      if (params.quantity_on_hand !== undefined) updates.quantity_on_hand = params.quantity_on_hand;
      if (params.low_stock_threshold !== undefined) updates.low_stock_threshold = params.low_stock_threshold;
      if (params.cost_price_rwf !== undefined) updates.cost_price_rwf = params.cost_price_rwf;
      if (params.selling_price_rwf !== undefined) updates.selling_price_rwf = params.selling_price_rwf;

      const { data, error } = await supabase
        .from('inventory_items')
        .update(updates)
        .eq('id', existing.id)
        .select()
        .single();

      if (error) throw error;
      return normalizeRowNumbers(data);
    }

    const { data, error } = await supabase
      .from('inventory_items')
      .insert({
        shop_id: shopId,
        name: cleanName,
        unit: params.unit || 'pcs',
        quantity_on_hand: params.quantity_on_hand ?? 0,
        low_stock_threshold: params.low_stock_threshold ?? 5,
        cost_price_rwf: params.cost_price_rwf ?? null,
        selling_price_rwf: params.selling_price_rwf ?? null,
      })
      .select()
      .single();

    if (error) throw error;
    return normalizeRowNumbers(data);
  } catch (error: any) {
    console.error('❌ Error upserting inventory item:', error.message);
    return null;
  }
}

/**
 * Adjust a tracked item's stock by delta (+ for restock/undo, - for sale/spoilage).
 * Matches exact name first, then substring match against the shop's inventory.
 */
export async function adjustStockByName(
  shopId: string,
  itemName: string,
  quantityDelta: number
): Promise<{ item: InventoryItem; appliedDelta: number; isLowStock: boolean } | null> {
  if (!supabase) return null;
  try {
    const allItems = await getShopInventory(shopId);
    const needle = itemName.trim().toLowerCase();
    const match =
      allItems.find((i) => i.name.toLowerCase() === needle) ||
      allItems.find((i) => i.name.toLowerCase().includes(needle) || needle.includes(i.name.toLowerCase()));

    if (!match) return null;

    const currentQty = Number(match.quantity_on_hand);
    const nextQty = Math.max(0, Number((currentQty + quantityDelta).toFixed(3)));
    const appliedDelta = Number((nextQty - currentQty).toFixed(3));

    const { data, error } = await supabase
      .from('inventory_items')
      .update({ quantity_on_hand: nextQty, updated_at: new Date().toISOString() })
      .eq('id', match.id)
      .select()
      .single();

    if (error) throw error;
    const updated = normalizeRowNumbers(data);
    return {
      item: updated,
      appliedDelta,
      isLowStock: updated.quantity_on_hand <= updated.low_stock_threshold,
    };
  } catch (error: any) {
    console.error('❌ Error adjusting stock by name:', error.message);
    return null;
  }
}

// ============================================================================
// TRANSACTIONS & LEDGER
// ============================================================================

export async function findActiveTransactionByMomoId(
  shopId: string,
  momoTxId: string
): Promise<ShopTransaction | null> {
  if (!supabase || !momoTxId) return null;
  try {
    const { data } = await supabase
      .from('shop_transactions')
      .select('*')
      .eq('shop_id', shopId)
      .eq('momo_tx_id', momoTxId)
      .eq('status', 'active')
      .maybeSingle();

    return data ? normalizeTransactionNumbers(data) : null;
  } catch {
    return null;
  }
}

/**
 * Record a shop ledger transaction and automatically adjust stock for any matching
 * tracked inventory items (recording exact applied deltas so Undo reverses cleanly).
 */
export async function recordShopTransaction(
  shopId: string,
  input: RecordTransactionInput
): Promise<{
  transaction: ShopTransaction | null;
  duplicateMomo?: boolean;
  stockAlerts: InventoryItem[];
  updatedItems: InventoryItem[];
}> {
  if (!supabase) {
    return { transaction: null, stockAlerts: [], updatedItems: [] };
  }

  try {
    if (input.momo_tx_id) {
      const existing = await findActiveTransactionByMomoId(shopId, input.momo_tx_id);
      if (existing) {
        return { transaction: existing, duplicateMomo: true, stockAlerts: [], updatedItems: [] };
      }
    }

    const lineItems: ShopTransactionLineItem[] = [];
    const stockAlerts: InventoryItem[] = [];
    const updatedItems: InventoryItem[] = [];

    if (input.items && input.items.length > 0) {
      for (const rawItem of input.items) {
        const qty = Math.abs(Number(rawItem.quantity || 0));
        if (!rawItem.name || qty <= 0) continue;

        const shouldAdjust = input.type === 'sale' || input.type === 'stock_purchase';
        const desiredDelta = input.type === 'sale' ? -qty : input.type === 'stock_purchase' ? qty : 0;

        let adjusted = shouldAdjust ? await adjustStockByName(shopId, rawItem.name, desiredDelta) : null;

        lineItems.push({
          item_id: adjusted?.item.id,
          name: adjusted ? adjusted.item.name : rawItem.name,
          quantity: qty,
          unit: adjusted?.item.unit || rawItem.unit,
          unit_price_rwf: rawItem.unit_price_rwf,
          cost_price_rwf: adjusted?.item.cost_price_rwf ?? null,
          applied_stock_delta: adjusted?.appliedDelta ?? 0,
        });

        if (adjusted) {
          updatedItems.push(adjusted.item);
          if (input.type === 'sale' && adjusted.isLowStock) {
            stockAlerts.push(adjusted.item);
          }
        }
      }
    }

    const { data, error } = await supabase
      .from('shop_transactions')
      .insert({
        shop_id: shopId,
        type: input.type,
        payment_method: input.payment_method,
        amount_rwf: Math.round(Number(input.amount_rwf)),
        momo_fee_rwf: Math.round(Number(input.momo_fee_rwf || 0)),
        momo_tx_id: input.momo_tx_id || null,
        description: input.description || null,
        items_json: lineItems.length > 0 ? { line_items: lineItems } : null,
        related_debt_id: input.related_debt_id || null,
        source: input.source || 'text',
        status: 'active',
      })
      .select()
      .single();

    if (error) {
      if (error.code === '23505' && input.momo_tx_id) {
        const existing = await findActiveTransactionByMomoId(shopId, input.momo_tx_id);
        return { transaction: existing, duplicateMomo: true, stockAlerts: [], updatedItems: [] };
      }
      throw error;
    }

    return {
      transaction: normalizeTransactionNumbers(data),
      stockAlerts,
      updatedItems,
    };
  } catch (error: any) {
    console.error('❌ Error recording shop transaction:', error.message);
    return { transaction: null, stockAlerts: [], updatedItems: [] };
  }
}

// ============================================================================
// CUSTOMER CREDIT / DEBTS ("AMADENI")
// ============================================================================

export async function getOpenCustomerDebts(shopId: string): Promise<CustomerDebt[]> {
  if (!supabase) return [];
  try {
    const { data, error } = await supabase
      .from('customer_debts')
      .select('*')
      .eq('shop_id', shopId)
      .in('status', ['open', 'partial'])
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true });

    if (error) throw error;
    return (data || []).map(normalizeDebtNumbers);
  } catch (error: any) {
    console.error('❌ Error fetching open customer debts:', error.message);
    return [];
  }
}

export async function getDueCustomerDebts(shopId: string, endOfTodayUTC: string): Promise<CustomerDebt[]> {
  const openDebts = await getOpenCustomerDebts(shopId);
  return openDebts.filter((d) => d.due_date && d.due_date <= endOfTodayUTC);
}

/**
 * Record a new customer credit ("ideni") and log a linked credit sale transaction
 * (auto-deducting stock if tracked items were specified).
 */
export async function recordCustomerDebt(
  shopId: string,
  input: RecordDebtInput
): Promise<{
  debt: CustomerDebt | null;
  transaction: ShopTransaction | null;
  stockAlerts: InventoryItem[];
}> {
  if (!supabase) return { debt: null, transaction: null, stockAlerts: [] };

  try {
    const amount = Math.round(Number(input.amount_rwf));
    const itemsSummary =
      input.items_summary ||
      (input.items && input.items.length > 0
        ? input.items.map((i) => `${i.quantity}${i.unit ? ' ' + i.unit : ''} ${i.name}`).join(', ')
        : null);

    const { data: debtRow, error: debtErr } = await supabase
      .from('customer_debts')
      .insert({
        shop_id: shopId,
        customer_name: input.customer_name.trim(),
        customer_phone: input.customer_phone?.trim() || null,
        original_amount_rwf: amount,
        remaining_amount_rwf: amount,
        items_summary: itemsSummary,
        due_date: input.due_date_iso || null,
        status: 'open',
      })
      .select()
      .single();

    if (debtErr) throw debtErr;
    const debt = normalizeDebtNumbers(debtRow);

    const txResult = await recordShopTransaction(shopId, {
      type: 'sale',
      payment_method: 'credit',
      amount_rwf: amount,
      description: `Credit (${debt.customer_name})${itemsSummary ? `: ${itemsSummary}` : ''}`,
      source: input.source || 'text',
      related_debt_id: debt.id,
      items: input.items,
    });

    return {
      debt,
      transaction: txResult.transaction,
      stockAlerts: txResult.stockAlerts,
    };
  } catch (error: any) {
    console.error('❌ Error recording customer debt:', error.message);
    return { debt: null, transaction: null, stockAlerts: [] };
  }
}

/**
 * Record full or partial repayment against a customer's open debt(s), oldest first.
 * Stores exact per-debt reductions so Undo can cleanly restore balances.
 */
export async function recordDebtPayment(
  shopId: string,
  customerMatch: string,
  amountRwf: number,
  paymentMethod: 'cash' | 'momo',
  options?: { momoTxId?: string; momoFeeRwf?: number; source?: TransactionSource }
): Promise<{
  updatedDebts: CustomerDebt[];
  appliedAmountRwf: number;
  remainingCustomerDebtRwf: number;
  transaction: ShopTransaction | null;
  duplicateMomo?: boolean;
}> {
  if (!supabase) {
    return { updatedDebts: [], appliedAmountRwf: 0, remainingCustomerDebtRwf: 0, transaction: null };
  }

  try {
    if (options?.momoTxId) {
      const existing = await findActiveTransactionByMomoId(shopId, options.momoTxId);
      if (existing) {
        return {
          updatedDebts: [],
          appliedAmountRwf: existing.amount_rwf,
          remainingCustomerDebtRwf: 0,
          transaction: existing,
          duplicateMomo: true,
        };
      }
    }

    const openDebts = await getOpenCustomerDebts(shopId);
    const needle = customerMatch.trim().toLowerCase();
    const matchingDebts = openDebts.filter(
      (d) => d.customer_name.toLowerCase().includes(needle) || needle.includes(d.customer_name.toLowerCase())
    );

    if (matchingDebts.length === 0) {
      return { updatedDebts: [], appliedAmountRwf: 0, remainingCustomerDebtRwf: 0, transaction: null };
    }

    let remainingPayment = Math.round(Number(amountRwf));
    let appliedTotal = 0;
    const updatedDebts: CustomerDebt[] = [];
    const reductions: Array<{ debt_id: string; customer_name: string; reduced_amount_rwf: number }> = [];

    for (const debt of matchingDebts) {
      if (remainingPayment <= 0) break;
      const deduction = Math.min(debt.remaining_amount_rwf, remainingPayment);
      if (deduction <= 0) continue;

      const newRemaining = debt.remaining_amount_rwf - deduction;
      const newStatus = newRemaining <= 0 ? 'paid' : 'partial';

      const { data, error } = await supabase
        .from('customer_debts')
        .update({
          remaining_amount_rwf: newRemaining,
          status: newStatus,
          updated_at: new Date().toISOString(),
        })
        .eq('id', debt.id)
        .select()
        .single();

      if (error) throw error;
      updatedDebts.push(normalizeDebtNumbers(data));
      reductions.push({
        debt_id: debt.id,
        customer_name: debt.customer_name,
        reduced_amount_rwf: deduction,
      });

      remainingPayment -= deduction;
      appliedTotal += deduction;
    }

    const customerPrimaryName = matchingDebts[0].customer_name;
    const remainingCustomerDebtRwf = matchingDebts.reduce((sum, d) => {
      const updated = updatedDebts.find((u) => u.id === d.id);
      return sum + (updated ? updated.remaining_amount_rwf : d.remaining_amount_rwf);
    }, 0);

    const { data: txData, error: txErr } = await supabase
      .from('shop_transactions')
      .insert({
        shop_id: shopId,
        type: 'debt_payment',
        payment_method: paymentMethod,
        amount_rwf: appliedTotal,
        momo_fee_rwf: Math.round(Number(options?.momoFeeRwf || 0)),
        momo_tx_id: options?.momoTxId || null,
        description: `Debt payment from ${customerPrimaryName}`,
        items_json: { debt_reductions: reductions },
        related_debt_id: reductions[0]?.debt_id || null,
        source: options?.source || 'text',
        status: 'active',
      })
      .select()
      .single();

    if (txErr) throw txErr;

    return {
      updatedDebts,
      appliedAmountRwf: appliedTotal,
      remainingCustomerDebtRwf,
      transaction: normalizeTransactionNumbers(txData),
    };
  } catch (error: any) {
    console.error('❌ Error recording debt payment:', error.message);
    return { updatedDebts: [], appliedAmountRwf: 0, remainingCustomerDebtRwf: 0, transaction: null };
  }
}

// ============================================================================
// ATOMIC UNDO (REVERSING LAST TRANSACTION + STOCK + DEBT CHANGES)
// ============================================================================

/**
 * Void the most recent active shop transaction (within the last 24 hours) and
 * cleanly reverse any inventory deltas or debt changes linked to it.
 */
export async function undoLastShopEntry(shopId: string): Promise<ShopTransaction | null> {
  if (!supabase) return null;

  try {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data: latestRow } = await supabase
      .from('shop_transactions')
      .select('*')
      .eq('shop_id', shopId)
      .eq('status', 'active')
      .gte('created_at', cutoff)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!latestRow) return null;

    // Atomically mark voided only if still active
    const { data: voidedRows, error: voidErr } = await supabase
      .from('shop_transactions')
      .update({ status: 'voided' })
      .eq('id', latestRow.id)
      .eq('status', 'active')
      .select('*');

    if (voidErr || !voidedRows || voidedRows.length === 0) return null;
    const tx = normalizeTransactionNumbers(voidedRows[0]);

    // 1. Reverse any stock deltas applied by this transaction
    const lineItems = tx.items_json?.line_items || [];
    for (const li of lineItems) {
      if (li.item_id && li.applied_stock_delta) {
        const { data: itemRow } = await supabase
          .from('inventory_items')
          .select('quantity_on_hand')
          .eq('id', li.item_id)
          .maybeSingle();

        if (itemRow) {
          const restoredQty = Math.max(0, Number(itemRow.quantity_on_hand) - Number(li.applied_stock_delta));
          await supabase
            .from('inventory_items')
            .update({ quantity_on_hand: restoredQty, updated_at: new Date().toISOString() })
            .eq('id', li.item_id);
        }
      }
    }

    // 2. If this was a credit sale, void the created customer debt
    if (tx.payment_method === 'credit' && tx.related_debt_id) {
      await supabase
        .from('customer_debts')
        .update({ status: 'voided', updated_at: new Date().toISOString() })
        .eq('id', tx.related_debt_id);
    }

    // 3. If this was a debt repayment, restore reduced debt balances
    const reductions = tx.items_json?.debt_reductions || [];
    for (const red of reductions) {
      const { data: debtRow } = await supabase
        .from('customer_debts')
        .select('*')
        .eq('id', red.debt_id)
        .maybeSingle();

      if (debtRow) {
        const restoredRemaining = Math.min(
          Number(debtRow.original_amount_rwf),
          Number(debtRow.remaining_amount_rwf) + Number(red.reduced_amount_rwf)
        );
        const restoredStatus = restoredRemaining >= Number(debtRow.original_amount_rwf) ? 'open' : 'partial';
        await supabase
          .from('customer_debts')
          .update({
            remaining_amount_rwf: restoredRemaining,
            status: restoredStatus,
            updated_at: new Date().toISOString(),
          })
          .eq('id', red.debt_id);
      }
    }

    return tx;
  } catch (error: any) {
    console.error('❌ Error undoing last shop entry:', error.message);
    return null;
  }
}

// ============================================================================
// PENDING BATCHES (NOTEBOOK PHOTO OCR & BULK MOMO SMS STAGING)
// ============================================================================

export async function stagePendingBatch(
  shopId: string,
  batchType: 'photo_ocr' | 'momo_bulk',
  entries: StagedEntry[]
): Promise<PendingBatch | null> {
  if (!supabase || entries.length === 0) return null;
  try {
    // Cancel any older pending batches for this shop so buttons stay unambiguous
    await supabase
      .from('pending_batches')
      .update({ status: 'cancelled' })
      .eq('shop_id', shopId)
      .eq('status', 'pending');

    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from('pending_batches')
      .insert({
        shop_id: shopId,
        batch_type: batchType,
        payload_json: entries,
        status: 'pending',
        expires_at: expiresAt,
      })
      .select()
      .single();

    if (error) throw error;
    return data as PendingBatch;
  } catch (error: any) {
    console.error('❌ Error staging pending batch:', error.message);
    return null;
  }
}

export async function getLatestPendingBatch(shopId: string): Promise<PendingBatch | null> {
  if (!supabase) return null;
  try {
    const now = new Date().toISOString();
    const { data } = await supabase
      .from('pending_batches')
      .select('*')
      .eq('shop_id', shopId)
      .eq('status', 'pending')
      .gt('expires_at', now)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    return (data as PendingBatch) || null;
  } catch {
    return null;
  }
}

export async function confirmPendingBatch(
  shopId: string,
  batchId?: string
): Promise<{
  committedCount: number;
  skippedDuplicates: number;
  totalAmountRwf: number;
  stockAlerts: InventoryItem[];
} | null> {
  if (!supabase) return null;
  try {
    const target = batchId
      ? (
          await supabase
            .from('pending_batches')
            .select('*')
            .eq('id', batchId)
            .eq('shop_id', shopId)
            .maybeSingle()
        ).data
      : await getLatestPendingBatch(shopId);

    if (!target || target.status !== 'pending') return null;

    // Atomically claim batch
    const { data: claimed } = await supabase
      .from('pending_batches')
      .update({ status: 'confirmed' })
      .eq('id', target.id)
      .eq('status', 'pending')
      .select('id');

    if (!claimed || claimed.length === 0) return null;

    const entries: StagedEntry[] = Array.isArray(target.payload_json) ? target.payload_json : [];
    const source: TransactionSource = target.batch_type === 'momo_bulk' ? 'momo_sms' : 'photo_batch';

    let committedCount = 0;
    let skippedDuplicates = 0;
    let totalAmountRwf = 0;
    const alertMap = new Map<string, InventoryItem>();

    for (const entry of entries) {
      if (entry.entry_kind === 'debt' && entry.customer_name) {
        const res = await recordCustomerDebt(shopId, {
          customer_name: entry.customer_name,
          customer_phone: entry.customer_phone,
          amount_rwf: entry.amount_rwf,
          items_summary: entry.description,
          due_date_iso: entry.due_date_iso,
          source,
          items: entry.items,
        });
        if (res.debt) {
          committedCount++;
          totalAmountRwf += Number(entry.amount_rwf || 0);
          res.stockAlerts.forEach((a) => alertMap.set(a.id, a));
        }
      } else if (entry.entry_kind === 'debt_payment' && entry.customer_name && entry.payment_method !== 'credit') {
        const res = await recordDebtPayment(shopId, entry.customer_name, entry.amount_rwf, entry.payment_method, {
          momoTxId: entry.momo_tx_id,
          momoFeeRwf: entry.momo_fee_rwf,
          source,
        });
        if (res.duplicateMomo) {
          skippedDuplicates++;
        } else if (res.transaction) {
          committedCount++;
          totalAmountRwf += res.appliedAmountRwf;
        }
      } else {
        const res = await recordShopTransaction(shopId, {
          type: entry.type || 'sale',
          payment_method: entry.payment_method || 'cash',
          amount_rwf: entry.amount_rwf,
          momo_fee_rwf: entry.momo_fee_rwf,
          momo_tx_id: entry.momo_tx_id,
          description: entry.description,
          source,
          items: entry.items,
        });
        if (res.duplicateMomo) {
          skippedDuplicates++;
        } else if (res.transaction) {
          committedCount++;
          totalAmountRwf += Number(entry.amount_rwf || 0);
          res.stockAlerts.forEach((a) => alertMap.set(a.id, a));
        }
      }
    }

    return {
      committedCount,
      skippedDuplicates,
      totalAmountRwf,
      stockAlerts: Array.from(alertMap.values()),
    };
  } catch (error: any) {
    console.error('❌ Error confirming pending batch:', error.message);
    return null;
  }
}

export async function cancelPendingBatch(shopId: string, batchId?: string): Promise<boolean> {
  if (!supabase) return false;
  try {
    let query = supabase.from('pending_batches').update({ status: 'cancelled' }).eq('shop_id', shopId).eq('status', 'pending');
    if (batchId) query = query.eq('id', batchId);
    const { data, error } = await query.select('id');
    if (error) return false;
    return !!(data && data.length > 0);
  } catch {
    return false;
  }
}

// ============================================================================
// DAILY & PERIOD REPORTING
// ============================================================================

export async function getShopDailySummary(shopId: string, timezone: string): Promise<DailyShopSummary> {
  const { startUTC, endUTC } = getLocalDayBoundsUTC(timezone);
  const dateLabel = getLocalDateString(timezone);

  const emptySummary: DailyShopSummary = {
    dateLabel,
    cashSalesRwf: 0,
    momoSalesRwf: 0,
    creditSalesRwf: 0,
    cashDebtCollectedRwf: 0,
    momoDebtCollectedRwf: 0,
    stockPurchasesCashRwf: 0,
    stockPurchasesMomoRwf: 0,
    expensesCashRwf: 0,
    expensesMomoRwf: 0,
    momoFeesRwf: 0,
    netCashChangeRwf: 0,
    netMomoChangeRwf: 0,
    totalOpenDebtsRwf: 0,
    openDebtsCount: 0,
    lowStockItems: [],
    transactionCount: 0,
  };

  if (!supabase) return emptySummary;

  try {
    const [{ data: txRows, error: txErr }, openDebts, lowStockItems] = await Promise.all([
      supabase
        .from('shop_transactions')
        .select('*')
        .eq('shop_id', shopId)
        .eq('status', 'active')
        .gte('created_at', startUTC)
        .lte('created_at', endUTC),
      getOpenCustomerDebts(shopId),
      getLowStockItems(shopId),
    ]);

    if (txErr) throw txErr;

    const txs = (txRows || []).map(normalizeTransactionNumbers);
    const summary = { ...emptySummary, lowStockItems, transactionCount: txs.length };

    let marginAccumulator = 0;
    let hasAnyCostedSale = false;

    for (const tx of txs) {
      summary.momoFeesRwf += tx.momo_fee_rwf;

      if (tx.type === 'sale') {
        if (tx.payment_method === 'cash') summary.cashSalesRwf += tx.amount_rwf;
        else if (tx.payment_method === 'momo') summary.momoSalesRwf += tx.amount_rwf;
        else if (tx.payment_method === 'credit') summary.creditSalesRwf += tx.amount_rwf;

        const lineItems = tx.items_json?.line_items || [];
        for (const li of lineItems) {
          if (li.cost_price_rwf && li.unit_price_rwf && li.quantity > 0) {
            hasAnyCostedSale = true;
            marginAccumulator += (li.unit_price_rwf - li.cost_price_rwf) * li.quantity;
          }
        }
      } else if (tx.type === 'debt_payment') {
        if (tx.payment_method === 'cash') summary.cashDebtCollectedRwf += tx.amount_rwf;
        else if (tx.payment_method === 'momo') summary.momoDebtCollectedRwf += tx.amount_rwf;
      } else if (tx.type === 'stock_purchase') {
        if (tx.payment_method === 'cash') summary.stockPurchasesCashRwf += tx.amount_rwf;
        else if (tx.payment_method === 'momo') summary.stockPurchasesMomoRwf += tx.amount_rwf;
      } else if (tx.type === 'expense') {
        if (tx.payment_method === 'cash') summary.expensesCashRwf += tx.amount_rwf;
        else if (tx.payment_method === 'momo') summary.expensesMomoRwf += tx.amount_rwf;
      }
    }

    summary.netCashChangeRwf =
      summary.cashSalesRwf +
      summary.cashDebtCollectedRwf -
      summary.stockPurchasesCashRwf -
      summary.expensesCashRwf;

    summary.netMomoChangeRwf =
      summary.momoSalesRwf +
      summary.momoDebtCollectedRwf -
      summary.stockPurchasesMomoRwf -
      summary.expensesMomoRwf -
      summary.momoFeesRwf;

    if (hasAnyCostedSale) {
      summary.estimatedGrossMarginRwf = Math.round(marginAccumulator);
    }

    summary.openDebtsCount = openDebts.length;
    summary.totalOpenDebtsRwf = openDebts.reduce((acc, d) => acc + d.remaining_amount_rwf, 0);

    return summary;
  } catch (error: any) {
    console.error('❌ Error computing shop daily summary:', error.message);
    return emptySummary;
  }
}
