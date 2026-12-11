import { getAllUsers, claimDigestSlot, getUserTasks, getUserPendingReminders } from './supabase';
import {
  getAllShopsWithOwners,
  claimShopMorningBriefSlot,
  claimShopClosingReportSlot,
  getLowStockItems,
  getDueCustomerDebts,
  getShopDailySummary,
} from './shop';
import { sendWhatsAppMessage, sendWhatsAppButtons, sendWhatsAppTemplate } from './whatsapp';
import { getLocalDateAndHour, getLocalDayBoundsUTC } from '../utils/timezone';
import {
  formatTaskList,
  formatReminderList,
  formatShopDailyReport,
  formatRwf,
  formatShortDate,
  buildForwardableDebtReminder,
} from '../utils/formatting';
import { PreferredLanguage } from '../types';

const PERSONAL_DIGEST_HOUR = 8; // 8:00 AM local time for Personal Assistant mode
const SCHEDULE_GRACE_MINUTES = 90; // Tolerate cold-start delays up to 90 min without missing a report

function isWithinScheduleWindow(currentHour: number, currentMinute: number, targetHHMM: string): boolean {
  const [targetH, targetM] = (targetHHMM || '07:30').split(':').map((n) => Number(n));
  if (!Number.isFinite(targetH) || !Number.isFinite(targetM)) return false;

  const nowTotal = currentHour * 60 + currentMinute;
  const targetTotal = targetH * 60 + targetM;
  return nowTotal >= targetTotal && nowTotal <= targetTotal + SCHEDULE_GRACE_MINUTES;
}

async function deliverProactiveMessage(
  phoneNumber: string,
  templateName: string,
  paramKey: string,
  body: string
): Promise<boolean> {
  let sent = await sendWhatsAppTemplate(phoneNumber, templateName, 'en', { [paramKey]: body });
  if (!sent) {
    sent = await sendWhatsAppMessage(phoneNumber, body);
  }
  return sent;
}

/**
 * Personal Mode 8:00 AM daily digest (skips users currently in Shop Mode, who get
 * the tailored Shop Morning Brief instead).
 */
export async function checkAndSendDailyDigests(): Promise<number> {
  const users = await getAllUsers();
  let sentCount = 0;

  for (const user of users) {
    if (!user.id || user.mode === 'shop') continue;

    const timezone = user.timezone || 'Africa/Kigali';
    const { date: localDate, hour: localHour } = getLocalDateAndHour(timezone);

    if (localHour !== PERSONAL_DIGEST_HOUR) continue;
    if (user.last_digest_date === localDate) continue;

    const claimed = await claimDigestSlot(user.id, localDate);
    if (!claimed) continue;

    try {
      const [tasks, reminders] = await Promise.all([
        getUserTasks(user.id),
        getUserPendingReminders(user.id),
      ]);

      if (tasks.length === 0 && reminders.length === 0) continue;

      const sections: string[] = [];
      if (tasks.length > 0) sections.push(`📋 *Tasks:*\n${formatTaskList(tasks, timezone)}`);
      if (reminders.length > 0) sections.push(`⏰ *Reminders:*\n${formatReminderList(reminders, timezone)}`);

      const digestBody = `☀️ Good morning, ${user.name || 'there'}! Here's your day:\n\n${sections.join('\n\n')}`;
      const sent = await deliverProactiveMessage(user.phone_number, 'daily_digest', 'digest_body', digestBody);

      if (sent) {
        console.log(`✅ Sent personal daily digest to ${user.phone_number}`);
        sentCount++;
      }
    } catch (error: any) {
      console.error(`❌ Error building/sending personal digest for ${user.phone_number}:`, error.message);
    }
  }

  return sentCount;
}

/**
 * Shop Mode Morning Brief (default 07:30 local time) + Evening Closing Summary (default 21:00 local time).
 */
export async function checkAndSendShopReports(): Promise<{ morningBriefsSent: number; closingReportsSent: number }> {
  const shops = await getAllShopsWithOwners();
  let morningBriefsSent = 0;
  let closingReportsSent = 0;

  for (const shop of shops) {
    const owner = shop.users;
    if (!owner || !owner.id || !owner.phone_number || owner.mode !== 'shop') continue;

    const timezone = owner.timezone || 'Africa/Kigali';
    const lang: PreferredLanguage = owner.preferred_language || 'rw';
    const { date: localDate, hour: localHour, minute: localMinute } = getLocalDateAndHour(timezone);

    // 1. Morning Shop Brief (low stock + due amadeni + forwardable customer messages + tasks)
    if (
      shop.last_morning_brief_date !== localDate &&
      isWithinScheduleWindow(localHour, localMinute, shop.morning_brief_time || '07:30')
    ) {
      const claimed = await claimShopMorningBriefSlot(shop.id, localDate);
      if (claimed) {
        try {
          const { endUTC } = getLocalDayBoundsUTC(timezone);
          const [lowStock, dueDebts, tasks] = await Promise.all([
            getLowStockItems(shop.id),
            getDueCustomerDebts(shop.id, endUTC),
            getUserTasks(owner.id),
          ]);

          if (lowStock.length > 0 || dueDebts.length > 0 || tasks.length > 0) {
            const sections: string[] = [];

            if (lowStock.length > 0) {
              const title = lang === 'rw' ? '⚠️ *Ibicuruzwa byenda gushira (Kurangura):*' : '⚠️ *Low Stock to Restock:*';
              const list = lowStock.map((i) => `   • *${i.name}*: ${i.quantity_on_hand} ${i.unit}`).join('\n');
              sections.push(`${title}\n${list}`);
            }

            if (dueDebts.length > 0) {
              const title = lang === 'rw' ? '📒 *Amadeni agomba kwishyurwa uyu munsi:*' : '📒 *Customer Debts Due Today:*';
              const list = dueDebts
                .map(
                  (d) =>
                    `   • *${d.customer_name}*: *${formatRwf(d.remaining_amount_rwf)}*${d.due_date ? ` (${formatShortDate(d.due_date, timezone)})` : ''}`
                )
                .join('\n');
              sections.push(`${title}\n${list}`);
            }

            if (tasks.length > 0) {
              const title = lang === 'rw' ? '📋 *Imirimo iteganyijwe:*' : '📋 *Pending Tasks:*';
              sections.push(`${title}\n${formatTaskList(tasks, timezone)}`);
            }

            const greeting =
              lang === 'rw'
                ? `☀️ *Mwaramutse neza, ${owner.name || 'Mucuruzi'}!* Dore incamake ya *${shop.name}* uyu munsi:`
                : lang === 'fr'
                  ? `☀️ *Bonjour ${owner.name || ''} !* Voici le point du matin pour *${shop.name}* :`
                  : `☀️ *Good morning, ${owner.name || 'there'}!* Here is today's brief for *${shop.name}*:`;

            const briefText = `${greeting}\n\n${sections.join('\n\n')}`;
            const sent = await deliverProactiveMessage(owner.phone_number, 'daily_digest', 'digest_body', briefText);

            if (sent) {
              morningBriefsSent++;
              // Also send ready-to-forward polite reminders for up to 3 due customer debts
              for (const debt of dueDebts.slice(0, 3)) {
                const forwardMsg = buildForwardableDebtReminder(shop.name, debt, lang);
                await sendWhatsAppMessage(owner.phone_number, forwardMsg);
              }
            }
          }
        } catch (error: any) {
          console.error(`❌ Error sending morning brief for shop ${shop.id}:`, error.message);
        }
      }
    }

    // 2. Evening Closing Summary (21:00 local time by default)
    if (
      shop.last_closing_report_date !== localDate &&
      isWithinScheduleWindow(localHour, localMinute, shop.closing_report_time || '21:00')
    ) {
      const claimed = await claimShopClosingReportSlot(shop.id, localDate);
      if (claimed) {
        try {
          const summary = await getShopDailySummary(shop.id, timezone);
          if (summary.transactionCount > 0 || summary.openDebtsCount > 0 || summary.lowStockItems.length > 0) {
            const reportBody = formatShopDailyReport(shop.name, summary, lang);
            const sent = await deliverProactiveMessage(owner.phone_number, 'daily_digest', 'digest_body', reportBody);
            if (sent) {
              closingReportsSent++;
              await sendWhatsAppButtons(owner.phone_number, lang === 'rw' ? 'Reba ibisobanuro:' : 'Details:', [
                { id: 'view_debts', title: '📒 Amadeni / Debts' },
                { id: 'view_stock', title: '📦 Stock' },
              ]);
            }
          }
        } catch (error: any) {
          console.error(`❌ Error sending closing report for shop ${shop.id}:`, error.message);
        }
      }
    }
  }

  return { morningBriefsSent, closingReportsSent };
}
