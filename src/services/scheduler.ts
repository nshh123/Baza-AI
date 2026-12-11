import cron from 'node-cron';
import { getDueReminders, claimReminder, revertReminderToPending, rescheduleRecurringReminder } from './supabase';
import { sendWhatsAppMessage, sendWhatsAppTemplate } from './whatsapp';
import { checkAndSendDailyDigests, checkAndSendShopReports } from './digest';

/**
 * Check for due reminders and dispatch them over WhatsApp.
 */
export async function checkAndDispatchReminders(): Promise<number> {
  try {
    const dueReminders = await getDueReminders();

    if (dueReminders.length === 0) return 0;

    console.log(`⏰ Found ${dueReminders.length} due reminder(s). Dispatching...`);

    for (const reminder of dueReminders) {
      const recipientPhone = reminder.users?.phone_number;
      if (!recipientPhone) continue;

      const claimed = await claimReminder(reminder.id!);
      if (!claimed) {
        console.log(`⏭️ Skipping reminder ${reminder.id} — already claimed by a concurrent run`);
        continue;
      }

      const recurrenceSuffix = reminder.recurrence ? ` (repeats ${reminder.recurrence})` : '';
      const reminderMessage = `${reminder.message}${recurrenceSuffix}`;

      let sentSuccess = await sendWhatsAppTemplate(recipientPhone, 'reminder_notification', 'en', {
        reminder_message: reminderMessage,
      });
      if (!sentSuccess) {
        const reminderText = `⏰ *REMINDER!*\n\n${reminderMessage}`;
        sentSuccess = await sendWhatsAppMessage(recipientPhone, reminderText);
      }

      if (sentSuccess) {
        console.log(`✅ Sent reminder "${reminder.message}" to ${recipientPhone}`);
        if (reminder.recurrence) {
          await rescheduleRecurringReminder(reminder.id!, reminder.recurrence, reminder.remind_at);
        }
      } else {
        console.error(`❌ Failed to send reminder "${reminder.message}" to ${recipientPhone}`);
        await revertReminderToPending(reminder.id!);
      }
    }

    return dueReminders.length;
  } catch (error: any) {
    console.error('❌ Error checking due reminders:', error.message);
    return 0;
  }
}

/**
 * Runs all scheduled jobs — reminder dispatch, personal digests, and shop morning/closing reports.
 */
export async function runScheduledTasks(): Promise<{
  remindersDispatched: number;
  digestsSent: number;
  shopMorningBriefsSent: number;
  shopClosingReportsSent: number;
}> {
  const [remindersDispatched, digestsSent, shopReports] = await Promise.all([
    checkAndDispatchReminders(),
    checkAndSendDailyDigests(),
    checkAndSendShopReports(),
  ]);
  return {
    remindersDispatched,
    digestsSent,
    shopMorningBriefsSent: shopReports.morningBriefsSent,
    shopClosingReportsSent: shopReports.closingReportsSent,
  };
}

/**
 * Initialize background cron job to run scheduled tasks every minute.
 */
export function initScheduler(): void {
  console.log('⏰ Scheduler initialized. Polling every minute...');
  cron.schedule('* * * * *', runScheduledTasks);
}
