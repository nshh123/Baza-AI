import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { WhatsAppWebhookPayload } from '../types';
import {
  getOrCreateUser,
  claimMessageId,
  getUserTasks,
  getUserPendingReminders,
  updateUserMode,
} from '../services/supabase';
import {
  getOrCreateShop,
  getShopDailySummary,
  getOpenCustomerDebts,
  getShopInventory,
  undoLastShopEntry,
  confirmPendingBatch,
  cancelPendingBatch,
} from '../services/shop';
import { processUserMessage } from '../services/gemini';
import {
  sendWhatsAppMessage,
  sendWhatsAppButtons,
  sendTypingIndicator,
  getWhatsAppMediaBuffer,
} from '../services/whatsapp';
import {
  formatTaskList,
  formatReminderList,
  formatShopDailyReport,
  formatCustomerDebtsList,
  formatInventoryList,
  formatRwf,
} from '../utils/formatting';

const META_VERIFY_TOKEN = process.env.META_VERIFY_TOKEN || 'my_secret_whatsapp_verify_token_123';
const META_APP_SECRET = process.env.META_APP_SECRET || '';

const WELCOME_MESSAGE = `👋 Murakaza neza kuri *Baza AI*! / Welcome to *Baza AI*!

Ndi umufasha wawe kuri WhatsApp ( mu Kinyarwanda, English & Français):
   • 🏪 *Umucuruzi (Shop Assistant):* kubara ibyacurujwe (Cash & MoMo), amadeni y'abakiriya, stock, na raporo y'umunsi.
   • 👤 *Personal Assistant:* kwibuka gahunda, urutonde rw'imirimo, n'amakuru yawe.

Hitamo uko wakoresha Baza AI / Choose your mode below:`;

/**
 * Verify that incoming webhook POSTs are genuinely signed by Meta.
 */
export function verifyWebhookSignature(req: Request, res: Response, next: NextFunction): void {
  if (!META_APP_SECRET) {
    console.warn('⚠️ META_APP_SECRET is not set — webhook signature verification is DISABLED. Anyone can post fake events to /webhook.');
    next();
    return;
  }

  const signatureHeader = req.header('x-hub-signature-256');
  const rawBody = (req as any).rawBody as Buffer | undefined;

  if (!signatureHeader || !rawBody) {
    console.warn('⚠️ Rejected webhook POST: missing signature header or raw body.');
    res.sendStatus(401);
    return;
  }

  const expectedSignature = 'sha256=' + crypto.createHmac('sha256', META_APP_SECRET).update(rawBody).digest('hex');
  const actual = Buffer.from(signatureHeader);
  const expected = Buffer.from(expectedSignature);

  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
    console.warn('⚠️ Rejected webhook POST: signature mismatch.');
    res.sendStatus(401);
    return;
  }

  next();
}

/**
 * Verification Endpoint for Meta Developer Portal (GET)
 */
export function verifyWebhook(req: Request, res: Response): void {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode && token) {
    if (mode === 'subscribe' && token === META_VERIFY_TOKEN) {
      console.log('✅ Webhook verified successfully by Meta!');
      res.status(200).send(challenge);
      return;
    } else {
      console.warn('⚠️ Webhook verification failed. Token mismatch.');
      res.sendStatus(403);
      return;
    }
  }

  res.sendStatus(400);
}

/**
 * Handle incoming WhatsApp Messages & Events (POST)
 */
export async function handleWebhookEvent(req: Request, res: Response): Promise<void> {
  // Always return HTTP 200 immediately to Meta so webhooks don't timeout or retry
  res.status(200).send('EVENT_RECEIVED');

  try {
    console.log('📥 Webhook POST Payload:', JSON.stringify(req.body, null, 2));
    const payload: WhatsAppWebhookPayload = req.body;

    if (payload.object !== 'whatsapp_business_account') return;

    const entry = payload.entry?.[0];
    const changes = entry?.changes?.[0];
    const value = changes?.value;

    if (!value || !value.messages || value.messages.length === 0) return;

    const message = value.messages[0];
    if (!message || !message.id) return;

    // Dispatch typing indicator immediately at T+0ms
    const typingShownAt = Date.now();
    const typingPromise = sendTypingIndicator(message.id);
    const typingIntervalId = setInterval(() => sendTypingIndicator(message.id), 20000);

    const senderPhone = message.from;
    const contactName = value.contacts?.[0]?.profile?.name || 'Friend';

    console.log(`📩 Incoming message from ${contactName} (${senderPhone}) [Type: ${message.type}]`);

    const mediaId = message.type === 'audio' && message.audio
      ? message.audio.id
      : message.type === 'image' && message.image
        ? message.image.id
        : undefined;

    const claimPromise = claimMessageId(message.id);
    const userPromise = getOrCreateUser(senderPhone, contactName);
    const mediaPromise = mediaId ? getWhatsAppMediaBuffer(mediaId) : Promise.resolve(null);

    const [_, isNewMessage, userResult, mediaData] = await Promise.all([
      typingPromise,
      claimPromise,
      userPromise,
      mediaPromise,
    ]);

    if (!isNewMessage) {
      if (typingIntervalId) clearInterval(typingIntervalId);
      console.log(`⏭️ Skipping duplicate webhook delivery for message ${message.id}`);
      return;
    }

    const user = userResult?.profile || {
      id: '',
      phone_number: senderPhone,
      name: contactName,
      timezone: 'Africa/Kigali',
      mode: null,
      preferred_language: 'rw',
      created_at: new Date().toISOString(),
    };

    // Greet brand-new users with dual-mode selection buttons
    if (userResult?.isNewUser) {
      await sendWhatsAppMessage(senderPhone, WELCOME_MESSAGE);
      await sendWhatsAppButtons(senderPhone, 'Hitamo / Select mode:', [
        { id: 'mode_shop', title: '🏪 Umucuruzi / Shop' },
        { id: 'mode_personal', title: '👤 Personal' },
      ]);
    }

    let replyText = '';
    let replyButtons: Array<{ id: string; title: string }> | undefined;

    try {
      // 1. Handle Interactive Quick-Reply Buttons deterministically (zero LLM call)
      if (message.type === 'interactive' && message.interactive?.button_reply) {
        const buttonId = message.interactive.button_reply.id;
        const timezone = user.timezone || 'Africa/Kigali';
        const lang = user.preferred_language || 'rw';

        if (buttonId === 'mode_shop' && user.id) {
          await updateUserMode(user.id, 'shop');
          const shop = await getOrCreateShop(user.id);
          replyText = `🏪 *Umucuruzi Mode Yafunguwe!* (${shop?.name || 'Boutique'})

Ubu ushobora:
   • 🎤 Kohereza *voice note* cyangwa wandike ibyo ugurishije, waranguye, cyangwa depanse (Cash / MoMo)
   • 📩 Ku-*forward*-inga mesaje za *M-Money* zikajya mu gitabo ako kanya
   • 📒 Kwandika *amadeni* y'abakiriya n'igihe bazishyurira
   • 📸 Kohereza ifoto y'*ikaye* y'umunsi Baza ikabibara

* Mbwira izina ry'iduka ryawe cyangwa utangire wandike igikorwa cya mbere!*`;
          replyButtons = [
            { id: 'shop_summary', title: '📊 Raporo / Report' },
            { id: 'view_debts', title: '📒 Amadeni / Debts' },
            { id: 'view_stock', title: '📦 Stock' },
          ];
        } else if (buttonId === 'mode_personal' && user.id) {
          await updateUserMode(user.id, 'personal');
          replyText = `👤 *Personal Assistant Mode Active!*

Send me text, voice notes, or photos anytime — I can set reminders, manage your daily tasks, remember important notes, and answer questions in Kinyarwanda, English, or French!`;
          replyButtons = [
            { id: 'view_tasks', title: '📋 Daily Plan' },
            { id: 'view_reminders', title: '⏰ My Reminders' },
          ];
        } else if (buttonId === 'view_tasks' && user.id) {
          const tasks = await getUserTasks(user.id);
          replyText = `📋 *Your Current Daily Plan:*\n${formatTaskList(tasks, timezone)}`;
        } else if (buttonId === 'view_reminders' && user.id) {
          const reminders = await getUserPendingReminders(user.id);
          replyText = `⏰ *Your Active Reminders:*\n${formatReminderList(reminders, timezone)}`;
        } else if (buttonId === 'shop_summary' && user.id) {
          const shop = await getOrCreateShop(user.id);
          if (shop) {
            const summary = await getShopDailySummary(shop.id, timezone);
            replyText = formatShopDailyReport(shop.name, summary, lang);
            replyButtons = [
              { id: 'view_debts', title: '📒 Amadeni / Debts' },
              { id: 'view_stock', title: '📦 Stock' },
            ];
          }
        } else if (buttonId === 'view_debts' && user.id) {
          const shop = await getOrCreateShop(user.id);
          if (shop) {
            const debts = await getOpenCustomerDebts(shop.id);
            const title = lang === 'rw' ? `📒 *Amadeni y'Abakiriya (${shop.name}):*` : `📒 *Open Customer Debts (${shop.name}):*`;
            replyText = `${title}\n\n${formatCustomerDebtsList(debts, timezone, lang)}`;
            replyButtons = [{ id: 'shop_summary', title: '📊 Raporo / Report' }];
          }
        } else if (buttonId === 'view_stock' && user.id) {
          const shop = await getOrCreateShop(user.id);
          if (shop) {
            const items = await getShopInventory(shop.id);
            const title = lang === 'rw' ? `📦 *Ububiko / Stock (${shop.name}):*` : `📦 *Current Inventory (${shop.name}):*`;
            replyText = `${title}\n\n${formatInventoryList(items, lang)}`;
            replyButtons = [{ id: 'shop_summary', title: '📊 Raporo / Report' }];
          }
        } else if (buttonId === 'undo_last' && user.id) {
          const shop = await getOrCreateShop(user.id);
          if (shop) {
            const undone = await undoLastShopEntry(shop.id);
            if (undone) {
              replyText =
                lang === 'rw'
                  ? `↩️ *Byasibwe neza:* ${formatRwf(undone.amount_rwf)} (${undone.type} / ${undone.payment_method.toUpperCase()})${undone.description ? ` — ${undone.description}` : ''}.\nStock cyangwa amadeni byasubijwe uko byari bimeze.`
                  : `↩️ *Undone:* ${formatRwf(undone.amount_rwf)} (${undone.type} / ${undone.payment_method.toUpperCase()})${undone.description ? ` — ${undone.description}` : ''}.\nAny linked stock or debt balances were restored.`;
            } else {
              replyText =
                lang === 'rw'
                  ? '⚠️ Nta gikorwa cya vuba cyo gusiba kibonetse.'
                  : '⚠️ No recent active entry found to undo.';
            }
            replyButtons = [{ id: 'shop_summary', title: '📊 Raporo / Report' }];
          }
        } else if (buttonId.startsWith('confirm_batch:') && user.id) {
          const batchId = buttonId.slice('confirm_batch:'.length);
          const shop = await getOrCreateShop(user.id);
          if (shop) {
            const confirmed = await confirmPendingBatch(shop.id, batchId);
            if (confirmed) {
              const alertNote =
                confirmed.stockAlerts.length > 0
                  ? `\n⚠️ *Low Stock:* ${confirmed.stockAlerts.map((i) => `${i.name} (${i.quantity_on_hand} ${i.unit})`).join(', ')}`
                  : '';
              const dupNote =
                confirmed.skippedDuplicates > 0
                  ? ` (${confirmed.skippedDuplicates} duplicate MoMo skipped)`
                  : '';
              replyText =
                lang === 'rw'
                  ? `✅ *Byabitswe neza!* Ibikorwa *${confirmed.committedCount}* byashyizwe mu gitabo (Igiteranyo: *${formatRwf(confirmed.totalAmountRwf)}*)${dupNote}.${alertNote}`
                  : `✅ *Saved!* Recorded *${confirmed.committedCount}* entries totaling *${formatRwf(confirmed.totalAmountRwf)}*${dupNote}.${alertNote}`;
              replyButtons = [
                { id: 'shop_summary', title: '📊 Raporo / Report' },
                { id: 'view_debts', title: '📒 Amadeni / Debts' },
              ];
            } else {
              replyText =
                lang === 'rw'
                  ? '⚠️ Iyi lisiti yamaze kwemezwa cyangwa yahagaritswe.'
                  : '⚠️ This batch was already confirmed or expired.';
            }
          }
        } else if (buttonId.startsWith('cancel_batch:') && user.id) {
          const batchId = buttonId.slice('cancel_batch:'.length);
          const shop = await getOrCreateShop(user.id);
          if (shop) {
            await cancelPendingBatch(shop.id, batchId);
            replyText =
              lang === 'rw'
                ? '❌ Byahagaritswe — nta kintu cyashyizwe mu gitabo.'
                : '❌ Cancelled — nothing was added to your ledger.';
          }
        }
      }
      // 2. Process Text Messages
      else if (message.type === 'text' && message.text) {
        const textContent = message.text.body;
        const result = await processUserMessage(user, textContent);
        replyText = result.text;
        replyButtons = result.buttons;
      }
      // 3. Process Voice Note Audio Messages
      else if (message.type === 'audio' && message.audio) {
        if (mediaData) {
          const result = await processUserMessage(user, undefined, mediaData.buffer, mediaData.mimeType);
          replyText = result.text;
          replyButtons = result.buttons;
        } else {
          replyText = '⚠️ Sorry, I could not process your voice note. Please try sending it again or type your message!';
        }
      }
      // 4. Process Image Messages
      else if (message.type === 'image' && message.image) {
        if (mediaData) {
          const result = await processUserMessage(user, message.image.caption, mediaData.buffer, mediaData.mimeType);
          replyText = result.text;
          replyButtons = result.buttons;
        } else {
          replyText = '⚠️ Sorry, I could not process your image. Please try sending it again or describe what you need in text!';
        }
      } else {
        replyText = `I received your ${message.type} message! Currently I work best with text messages, voice notes, and images. Feel free to ask me anything!`;
      }
    } finally {
      if (typingIntervalId) clearInterval(typingIntervalId);
    }

    // Pad minimum typing duration for natural WhatsApp feel
    const MIN_TYPING_DISPLAY_MS = 1500;
    if (typingShownAt !== undefined) {
      const remaining = MIN_TYPING_DISPLAY_MS - (Date.now() - typingShownAt);
      if (remaining > 0) {
        await new Promise((resolve) => setTimeout(resolve, remaining));
      }
    }

    const buttonPrompt = user.preferred_language === 'rw' ? 'Hitamo vuba:' : 'Quick actions:';

    if (replyText) {
      await sendWhatsAppMessage(senderPhone, replyText);
    }
    if (replyButtons && replyButtons.length > 0) {
      await sendWhatsAppButtons(senderPhone, buttonPrompt, replyButtons);
    }
  } catch (error: any) {
    console.error('❌ Error handling WhatsApp webhook event:', error.message);
  }
}
