import { GoogleGenAI, Type, FunctionDeclaration } from '@google/genai';
import {
  getUserMemories,
  storeUserMemory,
  createReminder,
  createTask,
  getUserTasks,
  completeTaskByTitle,
  getUserPendingReminders,
  cancelReminderByMessage,
  updateUserTimezone,
  updateUserMode,
  updateUserLanguage,
  getRecentConversations,
  saveConversationMessage,
} from './supabase';
import {
  getOrCreateShop,
  getShopInventory,
  getOpenCustomerDebts,
  getShopDailySummary,
  recordShopTransaction,
  recordCustomerDebt,
  recordDebtPayment,
  upsertInventoryItem,
  adjustStockByName,
  undoLastShopEntry,
  stagePendingBatch,
  getLatestPendingBatch,
  confirmPendingBatch,
  updateShopSettings,
  findActiveTransactionByMomoId,
} from './shop';
import {
  UserProfile,
  PreferredLanguage,
  AssistantMode,
  TransactionSource,
  StagedEntry,
} from '../types';
import { isValidTimezone, getLocalTimeString } from '../utils/timezone';
import {
  formatFriendlyDateTime,
  formatTaskList,
  toWhatsAppFormatting,
  formatRwf,
  formatShopDailyReport,
  formatCustomerDebtsList,
  formatInventoryList,
  formatStagedBatchPreview,
  buildForwardableDebtReminder,
} from '../utils/formatting';
import { parseMoMoSmsMessages } from '../utils/momoParser';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const FALLBACK_GEMINI_MODEL = 'gemini-flash-lite-latest';
const ai = GEMINI_API_KEY ? new GoogleGenAI({ apiKey: GEMINI_API_KEY }) : null;

/**
 * Lightweight language detector for text messages so deterministic button replies
 * and scheduled digests automatically match the language the user writes in.
 */
export function detectTextLanguage(text?: string): PreferredLanguage | null {
  if (!text) return null;
  const sample = ` ${text.toLowerCase()} `;
  if (
    /\b(muraho|mwiriwe|mwaramutse|yego|oya|murakoze|amafaranga|ideni|amadeni|iduka|umuceri|isukari|amavuta|ibiro|kurangura|yishyuye|nagurishije|ndebe|raporo|ububiko)\b/.test(
      sample
    )
  ) {
    return 'rw';
  }
  if (/\b(bonjour|bonsoir|merci|vendu|dépense|depense|boutique|client|crédit|aujourd'hui)\b/.test(sample)) {
    return 'fr';
  }
  if (/\b(hello|sold|bought|paid|expense|customer|owes|stock|remind|tomorrow|today|summary|report)\b/.test(sample)) {
    return 'en';
  }
  return null;
}

// ============================================================================
// SHARED / PERSONAL MODE TOOL DECLARATIONS
// ============================================================================

const saveMemoryDeclaration: FunctionDeclaration = {
  name: 'save_memory',
  description: 'Save a permanent fact, note, business detail, supplier contact, or user preference for future memory.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      content: {
        type: Type.STRING,
        description: 'The fact, supplier note, preference, or detail to store in long-term memory.',
      },
      category: {
        type: Type.STRING,
        description: 'Category such as preference, supplier, business, goal, habit, work, family, or general.',
      },
    },
    required: ['content'],
  },
};

const createReminderDeclaration: FunctionDeclaration = {
  name: 'create_reminder',
  description: 'Schedule a time-based reminder notification to be sent to the user on WhatsApp.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      message: {
        type: Type.STRING,
        description: 'The reminder text/message to send.',
      },
      remind_at_iso: {
        type: Type.STRING,
        description: 'The ISO 8601 UTC timestamp for when to trigger the reminder, computed from the user\'s local time.',
      },
      recurrence: {
        type: Type.STRING,
        description: 'Only set if the user wants the reminder to repeat. Omit for a one-time reminder.',
        enum: ['daily', 'weekly', 'monthly'],
      },
    },
    required: ['message', 'remind_at_iso'],
  },
};

const cancelReminderDeclaration: FunctionDeclaration = {
  name: 'cancel_reminder',
  description: 'Cancel one or more active reminders matching a substring or recurrence word.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      message_match: {
        type: Type.STRING,
        description: 'Case-insensitive substring matching the reminder message or recurrence ("daily"/"weekly"/"monthly").',
      },
    },
    required: ['message_match'],
  },
};

const addTaskDeclaration: FunctionDeclaration = {
  name: 'add_task',
  description: 'Add a new task or agenda item to the user\'s daily plan / to-do list.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING, description: 'Task title.' },
      description: { type: Type.STRING, description: 'Optional additional details.' },
      due_date_iso: { type: Type.STRING, description: 'Optional ISO 8601 UTC deadline.' },
    },
    required: ['title'],
  },
};

const completeTaskDeclaration: FunctionDeclaration = {
  name: 'complete_task',
  description: 'Mark one or more active tasks as completed by matching their title.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      title_match: { type: Type.STRING, description: 'Substring matching the active task title.' },
    },
    required: ['title_match'],
  },
};

const getDailyPlanDeclaration: FunctionDeclaration = {
  name: 'get_daily_plan',
  description: 'Retrieve the user\'s current daily to-do tasks and schedule.',
  parameters: { type: Type.OBJECT, properties: {} },
};

const setTimezoneDeclaration: FunctionDeclaration = {
  name: 'set_timezone',
  description: 'Update the user\'s stored IANA timezone (e.g. "Africa/Kigali", "Europe/Paris").',
  parameters: {
    type: Type.OBJECT,
    properties: {
      iana_timezone: { type: Type.STRING, description: 'Valid IANA timezone name.' },
    },
    required: ['iana_timezone'],
  },
};

const switchModeDeclaration: FunctionDeclaration = {
  name: 'switch_assistant_mode',
  description: 'Switch the user between Personal Assistant mode ("personal") and Shop Assistant mode ("shop"), or set up their shop.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      mode: {
        type: Type.STRING,
        enum: ['personal', 'shop'],
        description: 'Target mode: "shop" for business/boutique bookkeeping or "personal" for general assistant.',
      },
      shop_name: {
        type: Type.STRING,
        description: 'Optional shop/boutique name if switching to shop mode.',
      },
      preferred_language: {
        type: Type.STRING,
        enum: ['rw', 'en', 'fr'],
        description: 'Optional preferred language detected from the user ("rw" Kinyarwanda, "en" English, "fr" French).',
      },
    },
    required: ['mode'],
  },
};

// ============================================================================
// SHOP ASSISTANT TOOL DECLARATIONS
// ============================================================================

const lineItemSchema = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING, description: 'Product/item name (match existing inventory item name if tracked).' },
    quantity: { type: Type.NUMBER, description: 'Numeric quantity sold or purchased.' },
    unit: { type: Type.STRING, description: 'Unit such as kg, pcs, liters, crates, sacks.' },
    unit_price_rwf: { type: Type.NUMBER, description: 'Optional unit price in RWF.' },
  },
  required: ['name', 'quantity'],
};

const recordShopTransactionDeclaration: FunctionDeclaration = {
  name: 'record_shop_transaction',
  description:
    'Record a single completed shop sale, inventory restock purchase (kurangura), or operating expense (rent, transport, electricity, airtime). Automatically updates stock if tracked items are listed.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      type: {
        type: Type.STRING,
        enum: ['sale', 'stock_purchase', 'expense'],
        description: '"sale" for revenue in, "stock_purchase" for buying goods to resell (kurangura), "expense" for operating costs.',
      },
      payment_method: {
        type: Type.STRING,
        enum: ['cash', 'momo'],
        description: 'Whether paid via physical cash ("cash") or MTN Mobile Money / MoMoPay ("momo"). For unpaid credit sales, call record_customer_debt instead.',
      },
      amount_rwf: {
        type: Type.NUMBER,
        description: 'Total transaction amount in Rwandan Francs (RWF).',
      },
      momo_fee_rwf: {
        type: Type.NUMBER,
        description: 'Optional MoMo transaction fee in RWF (e.g. from M-Money SMS).',
      },
      momo_tx_id: {
        type: Type.STRING,
        description: 'Optional MTN MoMo Transaction ID (TxId) for deduplication.',
      },
      description: {
        type: Type.STRING,
        description: 'Short summary of what was sold, restocked, or paid for.',
      },
      items: {
        type: Type.ARRAY,
        description: 'Optional item breakdown when specific products & quantities are mentioned (auto-adjusts tracked stock). Omit for lump-sum totals.',
        items: lineItemSchema,
      },
    },
    required: ['type', 'payment_method', 'amount_rwf'],
  },
};

const recordCustomerDebtDeclaration: FunctionDeclaration = {
  name: 'record_customer_debt',
  description: 'Record a customer credit / debt ("ideni" / "amadeni") when a customer takes goods or services without paying in full right now.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      customer_name: { type: Type.STRING, description: 'Name of the customer who owes money.' },
      customer_phone: { type: Type.STRING, description: 'Optional phone number of the customer.' },
      amount_rwf: { type: Type.NUMBER, description: 'Amount owed in RWF.' },
      items_summary: { type: Type.STRING, description: 'Short note of items taken on credit (e.g. "5kg umuceri, amavuta 1L").' },
      due_date_iso: {
        type: Type.STRING,
        description: 'Optional ISO 8601 UTC timestamp for when the customer promised to pay, computed from local time.',
      },
      items: {
        type: Type.ARRAY,
        description: 'Optional item list so tracked stock is automatically deducted.',
        items: lineItemSchema,
      },
    },
    required: ['customer_name', 'amount_rwf'],
  },
};

const recordDebtPaymentDeclaration: FunctionDeclaration = {
  name: 'record_debt_payment',
  description: 'Record a full or partial repayment when a customer pays back an existing credit/debt ("kwishyura ideni").',
  parameters: {
    type: Type.OBJECT,
    properties: {
      customer_name: { type: Type.STRING, description: 'Customer name matching the ACTIVE AMADENI list.' },
      amount_rwf: { type: Type.NUMBER, description: 'Amount paid back in RWF.' },
      payment_method: { type: Type.STRING, enum: ['cash', 'momo'], description: 'How the customer paid ("cash" or "momo").' },
      momo_tx_id: { type: Type.STRING, description: 'Optional MoMo TxId if paid via Mobile Money.' },
      momo_fee_rwf: { type: Type.NUMBER, description: 'Optional MoMo fee in RWF.' },
    },
    required: ['customer_name', 'amount_rwf', 'payment_method'],
  },
};

const generateDebtReminderDeclaration: FunctionDeclaration = {
  name: 'get_debt_reminder_message',
  description: 'Generate a polite ready-to-forward WhatsApp payment reminder message for a customer who owes the shop money.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      customer_name: { type: Type.STRING, description: 'Customer name from ACTIVE AMADENI.' },
    },
    required: ['customer_name'],
  },
};

const upsertInventoryDeclaration: FunctionDeclaration = {
  name: 'upsert_inventory_item',
  description: 'Add a product to shop inventory tracking or update its current stock count, unit, low-stock alert threshold, or buying/selling prices.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING, description: 'Product name (e.g. "Umuceri", "Isukari", "Inyange Milk").' },
      quantity_on_hand: { type: Type.NUMBER, description: 'Current total quantity in stock.' },
      unit: { type: Type.STRING, description: 'Unit (e.g. "kg", "pcs", "liters", "crates", "sacks").' },
      low_stock_threshold: { type: Type.NUMBER, description: 'Alert when stock drops to or below this number (default 5).' },
      cost_price_rwf: { type: Type.NUMBER, description: 'Optional unit buying/restock cost in RWF.' },
      selling_price_rwf: { type: Type.NUMBER, description: 'Optional unit selling price in RWF.' },
    },
    required: ['name'],
  },
};

const adjustStockDeclaration: FunctionDeclaration = {
  name: 'adjust_stock',
  description: 'Add or subtract stock quantity on an existing inventory item (e.g. spoilage, manual stock count fix, restock without cash entry).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      item_name: { type: Type.STRING, description: 'Inventory item name.' },
      quantity_delta: { type: Type.NUMBER, description: 'Positive to add stock, negative to deduct stock.' },
    },
    required: ['item_name', 'quantity_delta'],
  },
};

const stageBatchEntriesDeclaration: FunctionDeclaration = {
  name: 'stage_batch_entries',
  description:
    'Stage multiple shop entries extracted from a handwritten notebook ("ikaye") photo, receipt list, or multi-entry dump so the shopkeeper can preview and tap Confirm before saving.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      entries: {
        type: Type.ARRAY,
        description: 'List of extracted transactions, credit sales, or debt payments.',
        items: {
          type: Type.OBJECT,
          properties: {
            entry_kind: {
              type: Type.STRING,
              enum: ['transaction', 'debt', 'debt_payment'],
              description: '"transaction" for sale/stock_purchase/expense, "debt" for unpaid credit given, "debt_payment" for credit repayment.',
            },
            type: {
              type: Type.STRING,
              enum: ['sale', 'stock_purchase', 'expense'],
              description: 'Required when entry_kind is "transaction".',
            },
            payment_method: {
              type: Type.STRING,
              enum: ['cash', 'momo', 'credit'],
              description: '"cash", "momo", or "credit" (for debt).',
            },
            amount_rwf: { type: Type.NUMBER, description: 'Amount in RWF.' },
            description: { type: Type.STRING, description: 'Short item/entry description.' },
            customer_name: { type: Type.STRING, description: 'Customer name (for debt or debt_payment).' },
            due_date_iso: { type: Type.STRING, description: 'Optional ISO UTC due date for debt.' },
            items: { type: Type.ARRAY, items: lineItemSchema },
          },
          required: ['entry_kind', 'payment_method', 'amount_rwf'],
        },
      },
    },
    required: ['entries'],
  },
};

const confirmStagedBatchDeclaration: FunctionDeclaration = {
  name: 'confirm_staged_batch',
  description: 'Confirm and save the currently pending staged batch when the user approves it verbally (e.g. "Yego bemeze" / "Yes confirm").',
  parameters: { type: Type.OBJECT, properties: {} },
};

const undoLastShopEntryDeclaration: FunctionDeclaration = {
  name: 'undo_last_shop_entry',
  description: 'Undo/void the most recent shop transaction (reversing any stock or debt changes) when the user says there was a mistake.',
  parameters: { type: Type.OBJECT, properties: {} },
};

const getShopReportDeclaration: FunctionDeclaration = {
  name: 'get_shop_report',
  description: 'Fetch the live shop daily financial report, open customer debts (amadeni), or current inventory stock list.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      section: {
        type: Type.STRING,
        enum: ['summary', 'debts', 'inventory'],
        description: 'Which report to display.',
      },
    },
    required: ['section'],
  },
};

const updateShopProfileDeclaration: FunctionDeclaration = {
  name: 'update_shop_profile',
  description: 'Update the shop\'s name, morning brief time (HH:MM), evening closing report time (HH:MM), or user\'s preferred language.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      shop_name: { type: Type.STRING, description: 'New shop or boutique name.' },
      morning_brief_time: { type: Type.STRING, description: '24h HH:MM local time for morning brief, e.g. "07:30".' },
      closing_report_time: { type: Type.STRING, description: '24h HH:MM local time for closing report, e.g. "21:00".' },
      preferred_language: { type: Type.STRING, enum: ['rw', 'en', 'fr'], description: 'Preferred language.' },
    },
  },
};

/**
 * Retry a Gemini call on transient 503 / high-demand failures, and fall back to
 * `FALLBACK_GEMINI_MODEL` if the configured model returns 404 or stays unavailable.
 */
async function generateContentWithRetry(params: Parameters<GoogleGenAI['models']['generateContent']>[0], maxRetries = 2) {
  let lastError: any;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await ai!.models.generateContent(params);
    } catch (error: any) {
      lastError = error;
      const msg = error?.message || '';
      const isNotFound = /NOT_FOUND|"code":\s*404|no longer available/i.test(msg);
      const isRetryable = /UNAVAILABLE|"code":\s*503|high demand/i.test(msg);

      if (isNotFound && params.model !== FALLBACK_GEMINI_MODEL) {
        console.warn(`⚠️ Model "${params.model}" unavailable (404), falling back to ${FALLBACK_GEMINI_MODEL}...`);
        return await ai!.models.generateContent({ ...params, model: FALLBACK_GEMINI_MODEL });
      }

      if (!isRetryable || attempt === maxRetries) {
        if (isRetryable && params.model !== FALLBACK_GEMINI_MODEL) {
          console.warn(`⚠️ Model "${params.model}" overloaded (503), falling back to ${FALLBACK_GEMINI_MODEL}...`);
          return await ai!.models.generateContent({ ...params, model: FALLBACK_GEMINI_MODEL });
        }
        throw error;
      }

      const delayMs = 1500 * (attempt + 1);
      console.warn(`⚠️ Gemini call failed (attempt ${attempt + 1}/${maxRetries + 1}), retrying in ${delayMs}ms...`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export interface AssistantReply {
  text: string;
  buttons?: Array<{ id: string; title: string }>;
}

/**
 * Process incoming text, voice, or image message through Gemini in either Personal or Shop mode.
 */
export async function processUserMessage(
  user: UserProfile,
  messageText?: string,
  mediaBuffer?: Buffer,
  mimeType?: string
): Promise<AssistantReply> {
  if (!ai) {
    return { text: '⚠️ Gemini API Key is missing. Please set GEMINI_API_KEY in your environment.' };
  }

  try {
    // Auto-adapt stored preferred language from clear text cues
    const detectedLang = detectTextLanguage(messageText);
    const activeLang: PreferredLanguage = detectedLang || user.preferred_language || 'rw';
    if (detectedLang && user.id && detectedLang !== user.preferred_language) {
      updateUserLanguage(user.id, detectedLang).catch(() => {});
    }

    const activeMode: AssistantMode = user.mode === 'shop' ? 'shop' : 'personal';
    const timezone = user.timezone || 'Africa/Kigali';
    const isImage = !!(mediaBuffer && mimeType && mimeType.startsWith('image/'));
    const isAudio = !!(mediaBuffer && mimeType && !mimeType.startsWith('image/'));
    const entrySource: TransactionSource = isImage ? 'photo_batch' : isAudio ? 'voice' : 'text';

    // Check for forwarded MTN M-Money SMS messages
    const parsedMomoList = messageText ? parseMoMoSmsMessages(messageText) : [];

    // Load Shop context if in Shop mode (or if user just forwarded MoMo SMSes!)
    const shop =
      user.id && (activeMode === 'shop' || parsedMomoList.length > 0)
        ? await getOrCreateShop(user.id)
        : null;

    // Fast deterministic path for BULK forwarded MoMo SMS messages (2+ SMSes at once)
    if (shop && parsedMomoList.length > 1) {
      const openDebts = await getOpenCustomerDebts(shop.id);
      const staged: StagedEntry[] = [];
      let alreadySavedCount = 0;

      for (const sms of parsedMomoList) {
        if (sms.txId) {
          const dup = await findActiveTransactionByMomoId(shop.id, sms.txId);
          if (dup) {
            alreadySavedCount++;
            continue;
          }
        }

        if (sms.direction === 'in') {
          const matchingDebt = sms.counterpartyName
            ? openDebts.find((d) =>
                sms.counterpartyName!.toLowerCase().includes(d.customer_name.toLowerCase()) ||
                d.customer_name.toLowerCase().includes(sms.counterpartyName!.toLowerCase())
              )
            : undefined;

          if (matchingDebt) {
            staged.push({
              entry_kind: 'debt_payment',
              payment_method: 'momo',
              amount_rwf: sms.amountRwf,
              momo_fee_rwf: sms.feeRwf,
              momo_tx_id: sms.txId,
              customer_name: matchingDebt.customer_name,
              description: `MoMo from ${sms.counterpartyName}`,
            });
          } else {
            staged.push({
              entry_kind: 'transaction',
              type: 'sale',
              payment_method: 'momo',
              amount_rwf: sms.amountRwf,
              momo_fee_rwf: sms.feeRwf,
              momo_tx_id: sms.txId,
              description: sms.counterpartyName ? `MoMo from ${sms.counterpartyName}` : 'MoMo payment received',
            });
          }
        } else {
          staged.push({
            entry_kind: 'transaction',
            type: 'expense',
            payment_method: 'momo',
            amount_rwf: sms.amountRwf,
            momo_fee_rwf: sms.feeRwf,
            momo_tx_id: sms.txId,
            description: sms.counterpartyName ? `MoMo to ${sms.counterpartyName}` : 'MoMo outgoing payment',
          });
        }
      }

      if (staged.length === 0) {
        const dupMsg =
          activeLang === 'rw'
            ? `ℹ️ Izi mesaje za MoMo (${alreadySavedCount}) zari zamaze kubikwa mu gitabo cy'iduka.`
            : `ℹ️ All ${alreadySavedCount} forwarded MoMo SMS transaction(s) are already recorded in your shop ledger.`;
        return { text: dupMsg, buttons: [{ id: 'shop_summary', title: '📊 Raporo / Report' }] };
      }

      const batch = await stagePendingBatch(shop.id, 'momo_bulk', staged);
      const preview = formatStagedBatchPreview(staged, timezone, activeLang);
      const dupNote =
        alreadySavedCount > 0
          ? `\n\n*(Skipped ${alreadySavedCount} already-saved MoMo SMS)*`
          : '';

      if (user.id && messageText) {
        await saveConversationMessage(user.id, 'user', `[Forwarded ${parsedMomoList.length} MoMo SMS messages]`);
        await saveConversationMessage(user.id, 'model', preview + dupNote);
      }

      return {
        text: preview + dupNote,
        buttons: batch
          ? [
              { id: `confirm_batch:${batch.id}`, title: '✅ Emeza / Confirm' },
              { id: `cancel_batch:${batch.id}`, title: '❌ Hagarika / Cancel' },
            ]
          : undefined,
      };
    }

    // Fast duplicate check for a SINGLE forwarded MoMo SMS
    if (shop && parsedMomoList.length === 1 && parsedMomoList[0].txId) {
      const existingTx = await findActiveTransactionByMomoId(shop.id, parsedMomoList[0].txId!);
      if (existingTx) {
        const msg =
          activeLang === 'rw'
            ? `ℹ️ Iyi mesaje ya MoMo (*TxId: ${parsedMomoList[0].txId}* — *${formatRwf(existingTx.amount_rwf)}*) yari yamaze kubikwa kare, ntabwo yongeye kubarwa kabiri.`
            : `ℹ️ This MoMo transaction (*TxId: ${parsedMomoList[0].txId}* — *${formatRwf(existingTx.amount_rwf)}*) is already in your ledger, so it wasn't counted twice.`;
        return { text: msg, buttons: [{ id: 'shop_summary', title: '📊 Raporo / Report' }] };
      }
    }

    // 1. Fetch parallel context
    const [memories, recentHistory, tasks, pendingReminders, inventory, openDebts, dailySummary, pendingBatch] =
      user.id
        ? await Promise.all([
            getUserMemories(user.id),
            getRecentConversations(user.id, 8),
            getUserTasks(user.id),
            getUserPendingReminders(user.id),
            shop ? getShopInventory(shop.id) : Promise.resolve([]),
            shop ? getOpenCustomerDebts(shop.id) : Promise.resolve([]),
            shop ? getShopDailySummary(shop.id, timezone) : Promise.resolve(null),
            shop ? getLatestPendingBatch(shop.id) : Promise.resolve(null),
          ])
        : [[], [], [], [], [], [], null, null];

    const nowISO = new Date().toISOString();
    const localTimeString = getLocalTimeString(timezone);
    const memoryContext = memories.map((m) => `- ${m.content}`).join('\n') || 'None.';
    const taskContext =
      tasks.map((t) => `- ${t.title} [${t.status}]${t.due_date ? ` (due ${t.due_date})` : ''}`).join('\n') || 'None.';
    const reminderContext =
      pendingReminders
        .map((r) => `- "${r.message}" at ${r.remind_at}${r.recurrence ? ` (repeats ${r.recurrence})` : ''}`)
        .join('\n') || 'None.';

    let systemInstruction = '';

    if (activeMode === 'shop' && shop) {
      const inventoryContext =
        inventory
          .map(
            (i) =>
              `- ${i.name}: ${i.quantity_on_hand} ${i.unit} (low alert <= ${i.low_stock_threshold}${i.selling_price_rwf ? `, sell ${i.selling_price_rwf} RWF` : ''}${i.cost_price_rwf ? `, cost ${i.cost_price_rwf} RWF` : ''})`
          )
          .join('\n') || 'No tracked inventory items yet.';

      const debtsContext =
        openDebts
          .map(
            (d) =>
              `- ${d.customer_name}: ${d.remaining_amount_rwf} RWF remaining (orig ${d.original_amount_rwf} RWF)${d.items_summary ? ` [${d.items_summary}]` : ''}${d.due_date ? ` due ${d.due_date}` : ''}`
          )
          .join('\n') || 'No open customer debts.';

      const summaryContext = dailySummary
        ? `Cash Sales: ${dailySummary.cashSalesRwf} RWF | MoMo Sales: ${dailySummary.momoSalesRwf} RWF | New Credit: ${dailySummary.creditSalesRwf} RWF | Debt Collected: ${dailySummary.cashDebtCollectedRwf + dailySummary.momoDebtCollectedRwf} RWF | Stock Purchases: ${dailySummary.stockPurchasesCashRwf + dailySummary.stockPurchasesMomoRwf} RWF | Expenses: ${dailySummary.expensesCashRwf + dailySummary.expensesMomoRwf + dailySummary.momoFeesRwf} RWF`
        : 'No transactions today.';

      const pendingBatchContext = pendingBatch
        ? `Pending Batch (${pendingBatch.batch_type}): ${JSON.stringify(pendingBatch.payload_json)}`
        : 'None.';

      const momoPreParsedHint =
        parsedMomoList.length === 1
          ? `\nPRE-PARSED MTN MOMO SMS (USE EXACT AMOUNT, FEE & TX_ID):\n${JSON.stringify(parsedMomoList[0])}\nIf direction is "in" and sender matches an open debtor in ACTIVE AMADENI, call record_debt_payment; if direction is "in" otherwise, call record_shop_transaction(type="sale", payment_method="momo"); if direction is "out", call record_shop_transaction(type="expense" or "stock_purchase", payment_method="momo").`
          : '';

      systemInstruction = `You are Baza AI — an intelligent, trustworthy Rwandan Shop Assistant ("Umufasha w'Umucuruzi") on WhatsApp for *${shop.name}*.
Current UTC Time: ${nowISO}.
Shop Local Time: ${localTimeString} (timezone: ${timezone}).
Shopkeeper Name: ${user.name || 'Muvandimwe'}.
Shop Currency: RWF (Rwandan Francs).

LANGUAGE & TONE RULES:
1. Be fluent, natural, and warm in **Kinyarwanda, English, and French**. Always reply in the SAME language the shopkeeper used in their latest message or voice note (defaulting to ${activeLang === 'rw' ? 'Kinyarwanda' : activeLang === 'fr' ? 'French' : 'English'} when ambiguous, e.g. raw MoMo SMS or uncaptioned photo).
2. Keep replies crisp and easy to scan on a phone screen using *bold* and short bullets.

SHOP ACCOUNTING, AMADENI & INVENTORY RULES:
3. SINGLE ENTRIES (Voice / Text / Single MoMo SMS):
   - Paid sale -> call \`record_shop_transaction\` with \`type: "sale"\` and \`payment_method: "cash"\` or \`"momo"\` (default \`"cash"\` if unspecified and not a MoMo SMS). Include \`items\` if specific products & quantities were named so stock updates automatically; omit \`items\` for lump-sum totals.
   - Buying stock/goods to resell ("kurangura") -> call \`record_shop_transaction\` with \`type: "stock_purchase"\` (NEVER mix stock restocking into operating expenses!).
   - Rent, electricity, transport, packaging, airtime, wages -> call \`record_shop_transaction\` with \`type: "expense"\`.
   - Unpaid customer credit ("ideni" / "ku ideni") -> call \`record_customer_debt\` (include \`due_date_iso\` if a promise date like "Friday" was mentioned, and \`items\` if products were named).
   - Customer paying back an existing debt ("kwishyura ideni") -> call \`record_debt_payment\`.
4. NOTEBOOK ("IKAYE") PHOTOS & MULTI-ENTRY LISTS:
   - When the user sends a photo of handwritten sales/debts/expenses or lists 3+ separate ledger entries at once, DO NOT save them directly — call \`stage_batch_entries\` so the shopkeeper sees a clean preview and taps Confirm first.
   - If the user modifies or verbally confirms an existing PENDING STAGED BATCH, call \`stage_batch_entries\` (to update) or \`confirm_staged_batch\` (to commit).
5. MISTAKE CORRECTION:
   - If the shopkeeper says "undo", "siba icyo mperuka", or corrects the previous entry, call \`undo_last_shop_entry\` first (and then record the corrected entry if they gave the right number).
6. NEVER claim you recorded a sale, debt, stock update, or reminder unless you invoked the matching tool in this turn.${momoPreParsedHint}

TODAY'S RUNNING TOTALS:
${summaryContext}

TRACKED INVENTORY (STOCK):
${inventoryContext}

ACTIVE AMADENI (OPEN CUSTOMER DEBTS):
${debtsContext}

PENDING STAGED BATCH:
${pendingBatchContext}

SHOPKEEPER MEMORIES / SUPPLIER NOTES:
${memoryContext}

ACTIVE TASKS:
${taskContext}

ACTIVE REMINDERS:
${reminderContext}`;
    } else {
      const modeHint = !user.mode
        ? '\nNOTE: This user has not chosen a mode yet. If they talk about running a shop, boutique, sales, MoMo business payments, stock, or customer debts (amadeni), call `switch_assistant_mode(mode="shop")` immediately and assist them!'
        : '\nNOTE: The user is currently in Personal Mode, but if they ask to manage a shop/boutique or switch to Shop Mode, call `switch_assistant_mode(mode="shop")`.';

      systemInstruction = `You are Baza AI — a friendly, proactive, highly intelligent personal AI assistant on WhatsApp, fluent in Kinyarwanda, English, and French.
Current Date & Time (UTC): ${nowISO}.
User's Local Date & Time: ${localTimeString} (timezone: ${timezone}).
User Name: ${user.name || 'Friend'}.${modeHint}

YOUR CAPABILITIES & INSTRUCTIONS:
1. Reply in the same language the user speaks or writes (Kinyarwanda, English, or French). Keep messages concise with WhatsApp *bold* and short bullets.
2. Manage reminders (one-time or recurring), store memories/preferences, manage daily tasks, update timezone, or switch to Shop Assistant mode (\`switch_assistant_mode\`) using your tools.
3. Proactively save useful long-term facts with \`save_memory\`.
4. Interpret relative times against the User's Local Date & Time above and pass UTC ISO strings to tools.
5. For images containing questions, forms, or problems, solve/answer them directly.
6. Never claim an action was saved unless you called the tool in this turn.

USER MEMORIES:
${memoryContext}

ACTIVE TASKS / DAILY PLAN:
${taskContext}

ACTIVE REMINDERS:
${reminderContext}`;
    }

    // 2. Build contents array
    const contents: any[] = [];
    for (const msg of recentHistory) {
      contents.push({
        role: msg.role === 'model' ? 'model' : 'user',
        parts: [{ text: msg.content }],
      });
    }

    if (mediaBuffer && mimeType) {
      const base64Media = mediaBuffer.toString('base64');
      const fallbackPrompt = isImage
        ? activeMode === 'shop'
          ? 'The shopkeeper sent an image. Read all legible text/numbers carefully. If it is a handwritten sales/debt notebook (ikaye) or receipt with multiple entries, extract them via `stage_batch_entries`. If it is a single MoMo screenshot or single receipt, log it accurately or explain clearly.'
          : 'The user sent an image with no caption. If it contains questions, problems, a form, or instructions, read and answer/solve them directly. Otherwise describe what is useful about it.'
        : 'The user sent a voice note (may be Kinyarwanda, English, or French). Listen carefully to exact RWF numbers, names, and intent, call the appropriate tools, and reply naturally in the same language.';

      contents.push({
        role: 'user',
        parts: [
          { inlineData: { mimeType, data: base64Media } },
          { text: messageText || fallbackPrompt },
        ],
      });
    } else if (messageText) {
      contents.push({
        role: 'user',
        parts: [{ text: messageText }],
      });
    }

    if (user.id && messageText) {
      await saveConversationMessage(user.id, 'user', messageText);
    } else if (user.id && isAudio) {
      await saveConversationMessage(user.id, 'user', '[Voice note]');
    } else if (user.id && isImage) {
      await saveConversationMessage(user.id, 'user', messageText ? `[Image] ${messageText}` : '[Image]');
    }

    // 3. Select mode-appropriate tools
    const commonTools: FunctionDeclaration[] = [
      saveMemoryDeclaration,
      createReminderDeclaration,
      cancelReminderDeclaration,
      addTaskDeclaration,
      completeTaskDeclaration,
      getDailyPlanDeclaration,
      setTimezoneDeclaration,
      switchModeDeclaration,
    ];

    const activeDeclarations =
      activeMode === 'shop' && shop
        ? [
            recordShopTransactionDeclaration,
            recordCustomerDebtDeclaration,
            recordDebtPaymentDeclaration,
            generateDebtReminderDeclaration,
            upsertInventoryDeclaration,
            adjustStockDeclaration,
            stageBatchEntriesDeclaration,
            confirmStagedBatchDeclaration,
            undoLastShopEntryDeclaration,
            getShopReportDeclaration,
            updateShopProfileDeclaration,
            ...commonTools,
          ]
        : commonTools;

    // 4. Call Gemini API
    const response = await generateContentWithRetry({
      model: GEMINI_MODEL,
      contents,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: activeDeclarations }],
      },
    });

    // 5. Execute Tool Calls
    let finalAnswer = response.text || '';
    const functionCalls = response.functionCalls;
    const buttons: Array<{ id: string; title: string }> = [];
    const appendReceiptLines: string[] = [];
    let momoRecordedByTool = false;

    const addButtonOnce = (id: string, title: string) => {
      if (buttons.length < 3 && !buttons.some((b) => b.id === id)) {
        buttons.push({ id, title });
      }
    };

    if (functionCalls && functionCalls.length > 0) {
      for (const call of functionCalls) {
        const { name, args } = call;
        const a = (args || {}) as Record<string, any>;
        console.log(`🤖 Tool Invoked: ${name}`, a);

        if (name === 'switch_assistant_mode' && user.id) {
          const targetMode = a.mode as AssistantMode;
          await updateUserMode(user.id, targetMode);
          if (a.preferred_language) {
            await updateUserLanguage(user.id, a.preferred_language as PreferredLanguage);
          }
          if (targetMode === 'shop') {
            const createdShop = await getOrCreateShop(user.id, a.shop_name);
            appendReceiptLines.push(
              `🏪 *Shop Mode Active:* ${createdShop?.name || 'Boutique'}`
            );
            addButtonOnce('shop_summary', '📊 Raporo / Report');
            addButtonOnce('view_debts', '📒 Amadeni / Debts');
            addButtonOnce('view_stock', '📦 Stock');
          } else {
            appendReceiptLines.push(`👤 *Switched to Personal Assistant Mode*`);
          }
        } else if (name === 'record_shop_transaction' && shop) {
          const singleMomo = parsedMomoList.length === 1 ? parsedMomoList[0] : undefined;
          const res = await recordShopTransaction(shop.id, {
            type: a.type,
            payment_method: a.payment_method,
            amount_rwf: singleMomo ? singleMomo.amountRwf : Number(a.amount_rwf),
            momo_fee_rwf: singleMomo ? singleMomo.feeRwf : Number(a.momo_fee_rwf || 0),
            momo_tx_id: singleMomo?.txId || a.momo_tx_id,
            description: a.description,
            source: singleMomo ? 'momo_sms' : entrySource,
            items: a.items,
          });
          momoRecordedByTool = true;

          if (res.duplicateMomo) {
            appendReceiptLines.push(`ℹ️ *MoMo TxId already saved — skipped duplicate.*`);
          } else if (res.transaction) {
            const badge =
              res.transaction.type === 'sale'
                ? '💰'
                : res.transaction.type === 'stock_purchase'
                  ? '📦'
                  : '🧾';
            const stockNote =
              res.updatedItems.length > 0
                ? `\n📦 Stock: ${res.updatedItems.map((i) => `${i.name} → *${i.quantity_on_hand} ${i.unit}*`).join(', ')}`
                : '';
            const alertNote =
              res.stockAlerts.length > 0
                ? `\n⚠️ *Low Stock Alert:* ${res.stockAlerts.map((i) => `${i.name} (${i.quantity_on_hand} ${i.unit} left)`).join(', ')}`
                : '';

            appendReceiptLines.push(
              `${badge} *Saved:* ${formatRwf(res.transaction.amount_rwf)} (${res.transaction.payment_method.toUpperCase()})${res.transaction.description ? ` — ${res.transaction.description}` : ''}${stockNote}${alertNote}`
            );
            addButtonOnce('undo_last', '↩️ Subiramo / Undo');
            addButtonOnce('shop_summary', '📊 Raporo / Report');
          }
        } else if (name === 'record_customer_debt' && shop) {
          const res = await recordCustomerDebt(shop.id, {
            customer_name: a.customer_name,
            customer_phone: a.customer_phone,
            amount_rwf: Number(a.amount_rwf),
            items_summary: a.items_summary,
            due_date_iso: a.due_date_iso,
            source: entrySource,
            items: a.items,
          });

          if (res.debt) {
            const dueNote = res.debt.due_date
              ? ` — 🗓️ ${formatFriendlyDateTime(res.debt.due_date, timezone)}`
              : '';
            const alertNote =
              res.stockAlerts.length > 0
                ? `\n⚠️ *Low Stock:* ${res.stockAlerts.map((i) => `${i.name} (${i.quantity_on_hand} ${i.unit})`).join(', ')}`
                : '';
            appendReceiptLines.push(
              `📒 *Ideni Saved:* ${res.debt.customer_name} — *${formatRwf(res.debt.original_amount_rwf)}*${dueNote}${alertNote}`
            );
            addButtonOnce('undo_last', '↩️ Subiramo / Undo');
            addButtonOnce('view_debts', '📒 Amadeni / Debts');
          }
        } else if (name === 'record_debt_payment' && shop) {
          const singleMomo = parsedMomoList.length === 1 ? parsedMomoList[0] : undefined;
          const res = await recordDebtPayment(
            shop.id,
            a.customer_name,
            singleMomo ? singleMomo.amountRwf : Number(a.amount_rwf),
            a.payment_method,
            {
              momoTxId: singleMomo?.txId || a.momo_tx_id,
              momoFeeRwf: singleMomo ? singleMomo.feeRwf : a.momo_fee_rwf,
              source: singleMomo ? 'momo_sms' : entrySource,
            }
          );
          momoRecordedByTool = true;

          if (res.updatedDebts.length === 0) {
            appendReceiptLines.push(`⚠️ Couldn't find an open debt matching "${a.customer_name}".`);
          } else {
            appendReceiptLines.push(
              `🤝 *Ideni Paid:* ${formatRwf(res.appliedAmountRwf)} (${a.payment_method.toUpperCase()}) — Remaining for ${res.updatedDebts[0].customer_name}: *${formatRwf(res.remainingCustomerDebtRwf)}*`
            );
            addButtonOnce('undo_last', '↩️ Subiramo / Undo');
            addButtonOnce('view_debts', '📒 Amadeni / Debts');
          }
        } else if (name === 'get_debt_reminder_message' && shop) {
          const needle = String(a.customer_name || '').toLowerCase();
          const targetDebt = openDebts.find((d) => d.customer_name.toLowerCase().includes(needle));
          if (targetDebt) {
            const forwardMsg = buildForwardableDebtReminder(shop.name, targetDebt, activeLang);
            appendReceiptLines.push(`📨 *Forwardable message for ${targetDebt.customer_name}:*\n\n${forwardMsg}`);
          } else {
            appendReceiptLines.push(`⚠️ No open debt found for "${a.customer_name}".`);
          }
        } else if (name === 'upsert_inventory_item' && shop) {
          const item = await upsertInventoryItem(shop.id, {
            name: a.name,
            quantity_on_hand: a.quantity_on_hand !== undefined ? Number(a.quantity_on_hand) : undefined,
            unit: a.unit,
            low_stock_threshold: a.low_stock_threshold !== undefined ? Number(a.low_stock_threshold) : undefined,
            cost_price_rwf: a.cost_price_rwf !== undefined ? Number(a.cost_price_rwf) : undefined,
            selling_price_rwf: a.selling_price_rwf !== undefined ? Number(a.selling_price_rwf) : undefined,
          });
          if (item) {
            appendReceiptLines.push(
              `📦 *Stock Updated:* ${item.name} — *${item.quantity_on_hand} ${item.unit}* (low alert ≤ ${item.low_stock_threshold})`
            );
            addButtonOnce('view_stock', '📦 Stock');
          }
        } else if (name === 'adjust_stock' && shop) {
          const adjusted = await adjustStockByName(shop.id, a.item_name, Number(a.quantity_delta));
          if (adjusted) {
            appendReceiptLines.push(
              `📦 *Stock Adjusted:* ${adjusted.item.name} → *${adjusted.item.quantity_on_hand} ${adjusted.item.unit}*${adjusted.isLowStock ? ' ⚠️ *LOW*' : ''}`
            );
            addButtonOnce('view_stock', '📦 Stock');
          } else {
            appendReceiptLines.push(`⚠️ "${a.item_name}" is not tracked in inventory yet.`);
          }
        } else if (name === 'stage_batch_entries' && shop) {
          const entries = (a.entries || []) as StagedEntry[];
          const batch = await stagePendingBatch(shop.id, isImage ? 'photo_ocr' : 'momo_bulk', entries);
          if (batch) {
            finalAnswer = formatStagedBatchPreview(entries, timezone, activeLang);
            buttons.length = 0;
            addButtonOnce(`confirm_batch:${batch.id}`, '✅ Emeza / Confirm');
            addButtonOnce(`cancel_batch:${batch.id}`, '❌ Hagarika / Cancel');
          }
        } else if (name === 'confirm_staged_batch' && shop) {
          const confirmed = await confirmPendingBatch(shop.id);
          if (confirmed) {
            appendReceiptLines.push(
              `✅ *Saved ${confirmed.committedCount} entries* (Total: *${formatRwf(confirmed.totalAmountRwf)}*)`
            );
            addButtonOnce('shop_summary', '📊 Raporo / Report');
          } else {
            appendReceiptLines.push(`⚠️ No pending batch waiting for confirmation.`);
          }
        } else if (name === 'undo_last_shop_entry' && shop) {
          const undone = await undoLastShopEntry(shop.id);
          if (undone) {
            appendReceiptLines.push(
              `↩️ *Undone:* ${formatRwf(undone.amount_rwf)} (${undone.type} / ${undone.payment_method.toUpperCase()})${undone.description ? ` — ${undone.description}` : ''}`
            );
            addButtonOnce('shop_summary', '📊 Raporo / Report');
          } else {
            appendReceiptLines.push(`⚠️ Nothing recent to undo.`);
          }
        } else if (name === 'get_shop_report' && shop) {
          if (a.section === 'debts') {
            const latestDebts = await getOpenCustomerDebts(shop.id);
            appendReceiptLines.push(formatCustomerDebtsList(latestDebts, timezone, activeLang));
          } else if (a.section === 'inventory') {
            const latestInv = await getShopInventory(shop.id);
            appendReceiptLines.push(formatInventoryList(latestInv, activeLang));
          } else {
            const latestSummary = await getShopDailySummary(shop.id, timezone);
            appendReceiptLines.push(formatShopDailyReport(shop.name, latestSummary, activeLang));
          }
        } else if (name === 'update_shop_profile' && shop && user.id) {
          if (a.preferred_language) {
            await updateUserLanguage(user.id, a.preferred_language as PreferredLanguage);
          }
          const shopUpdates: Record<string, string> = {};
          if (a.shop_name) shopUpdates.name = a.shop_name;
          if (a.morning_brief_time) shopUpdates.morning_brief_time = a.morning_brief_time;
          if (a.closing_report_time) shopUpdates.closing_report_time = a.closing_report_time;
          if (Object.keys(shopUpdates).length > 0) {
            const updated = await updateShopSettings(shop.id, shopUpdates);
            if (updated) {
              appendReceiptLines.push(
                `⚙️ *Shop Settings:* ${updated.name} (Morning: ${updated.morning_brief_time}, Closing: ${updated.closing_report_time})`
              );
            }
          }
        } else if (name === 'save_memory' && user.id) {
          await storeUserMemory(user.id, a.content, a.category || 'general');
          appendReceiptLines.push(`*(Saved to memory: "${a.content}")*`);
        } else if (name === 'create_reminder' && user.id) {
          const recurrence = a.recurrence as 'daily' | 'weekly' | 'monthly' | undefined;
          await createReminder(user.id, a.message, a.remind_at_iso, recurrence);
          const recurrenceNote = recurrence ? ` (repeats ${recurrence})` : '';
          appendReceiptLines.push(
            `⏰ *Reminder set for:* ${formatFriendlyDateTime(a.remind_at_iso, timezone)}${recurrenceNote}`
          );
          addButtonOnce('view_reminders', '⏰ My Reminders');
        } else if (name === 'cancel_reminder' && user.id) {
          const cancelledCount = await cancelReminderByMessage(user.id, a.message_match);
          appendReceiptLines.push(
            cancelledCount > 0
              ? `🗑️ *Cancelled ${cancelledCount} reminder(s) matching* "${a.message_match}"`
              : `⚠️ Couldn't find an active reminder matching "${a.message_match}"`
          );
        } else if (name === 'add_task' && user.id) {
          await createTask(user.id, a.title, a.description, a.due_date_iso);
          const dueNote = a.due_date_iso ? ` — due ${formatFriendlyDateTime(a.due_date_iso, timezone)}` : '';
          appendReceiptLines.push(`📋 *Added to daily plan:* ${a.title}${dueNote}`);
          addButtonOnce('view_tasks', '📋 Daily Plan');
        } else if (name === 'complete_task' && user.id) {
          const completedCount = await completeTaskByTitle(user.id, a.title_match);
          appendReceiptLines.push(
            completedCount > 0
              ? `✅ *Marked ${completedCount} task(s) complete matching* "${a.title_match}"`
              : `⚠️ Couldn't find an active task matching "${a.title_match}"`
          );
        } else if (name === 'get_daily_plan' && user.id) {
          const currentTasks = await getUserTasks(user.id);
          appendReceiptLines.push(`📋 *Your Current Daily Plan:*\n${formatTaskList(currentTasks, timezone)}`);
        } else if (name === 'set_timezone' && user.id) {
          const requestedTz = a.iana_timezone as string;
          if (isValidTimezone(requestedTz)) {
            await updateUserTimezone(user.id, requestedTz);
            appendReceiptLines.push(`🌍 *Timezone updated to:* ${requestedTz}`);
          } else {
            appendReceiptLines.push(`⚠️ "${requestedTz}" doesn't look like a valid timezone name.`);
          }
        }
      }
    }

    // Deterministic safety net: if a Shop user forwarded a single MoMo SMS and Gemini
    // didn't invoke a ledger tool, record it deterministically so no SMS is ever dropped.
    if (shop && parsedMomoList.length === 1 && !momoRecordedByTool) {
      const sms = parsedMomoList[0];
      const fallbackRes = await recordShopTransaction(shop.id, {
        type: sms.suggestedType,
        payment_method: 'momo',
        amount_rwf: sms.amountRwf,
        momo_fee_rwf: sms.feeRwf,
        momo_tx_id: sms.txId,
        description: sms.counterpartyName
          ? `MoMo ${sms.direction === 'in' ? 'from' : 'to'} ${sms.counterpartyName}`
          : 'MoMo transaction',
        source: 'momo_sms',
      });
      if (fallbackRes.transaction && !fallbackRes.duplicateMomo) {
        appendReceiptLines.push(
          `💰 *MoMo Saved:* ${formatRwf(sms.amountRwf)} (${sms.direction === 'in' ? 'Sale In' : 'Expense Out'})${sms.txId ? ` [TxId: ${sms.txId}]` : ''}`
        );
        addButtonOnce('undo_last', '↩️ Subiramo / Undo');
        addButtonOnce('shop_summary', '📊 Raporo / Report');
      }
    }

    if (appendReceiptLines.length > 0) {
      finalAnswer = finalAnswer.trim()
        ? `${finalAnswer.trim()}\n\n${appendReceiptLines.join('\n\n')}`
        : appendReceiptLines.join('\n\n');
    }

    if (!finalAnswer.trim()) {
      finalAnswer =
        activeLang === 'rw'
          ? 'Nabonye ubutumwa bwawe! Hari ikindi nakora mu kukunganira uyu munsi?'
          : 'I got your message! How else can I assist you today?';
    }

    finalAnswer = toWhatsAppFormatting(finalAnswer);

    if (user.id) {
      await saveConversationMessage(user.id, 'model', finalAnswer);
    }

    return { text: finalAnswer, buttons: buttons.length > 0 ? buttons : undefined };
  } catch (error: any) {
    console.error('❌ Error processing message with Gemini:', error.message);
    return { text: 'Sorry, I ran into an error processing your request. Please try again!' };
  }
}
