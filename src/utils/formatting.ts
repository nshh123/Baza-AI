import {
  Task,
  Reminder,
  DailyShopSummary,
  CustomerDebt,
  InventoryItem,
  StagedEntry,
  PreferredLanguage,
} from '../types';

/**
 * Normalize standard Markdown bold/list markers into WhatsApp-native formatting.
 */
export function toWhatsAppFormatting(text: string): string {
  return text
    .replace(/^[ \t]*([*-])(?!\*)\s+/gm, '   • ')
    .replace(/\*\*(.+?)\*\*/g, '*$1*')
    .replace(/__(.+?)__/g, '*$1*');
}

/** Format an integer amount as Rwandan Francs, e.g. "12,500 RWF". */
export function formatRwf(amount: number): string {
  const rounded = Math.round(Number(amount || 0));
  return `${rounded.toLocaleString('en-US')} RWF`;
}

/** Human-readable date/time in the user's timezone, e.g. "Wed, Aug 12, 6:00 PM". */
export function formatFriendlyDateTime(iso: string, timezone: string): string {
  try {
    return new Date(iso).toLocaleString('en-US', {
      timeZone: timezone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return iso;
  }
}

/** Short date only in the user's timezone, e.g. "Fri, Nov 27". */
export function formatShortDate(iso: string, timezone: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      timeZone: timezone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

/** Formats a user's active task list for display (caller supplies any header). */
export function formatTaskList(tasks: Task[], timezone: string): string {
  if (tasks.length === 0) return 'Your daily task list is currently empty!';
  return tasks
    .map((t, i) => `${i + 1}. *${t.title}*${t.due_date ? ` — due ${formatFriendlyDateTime(t.due_date, timezone)}` : ''}`)
    .join('\n');
}

/** Formats a user's active reminder list for display (caller supplies any header). */
export function formatReminderList(reminders: Reminder[], timezone: string): string {
  if (reminders.length === 0) return 'You have no active reminders right now!';
  return reminders
    .map((r, i) => `${i + 1}. "${r.message}" — ${formatFriendlyDateTime(r.remind_at, timezone)}${r.recurrence ? ` (repeats ${r.recurrence})` : ''}`)
    .join('\n');
}

// ============================================================================
// SHOP ASSISTANT MULTILINGUAL FORMATTERS (RW / EN / FR)
// ============================================================================

export function formatShopDailyReport(
  shopName: string,
  summary: DailyShopSummary,
  lang: PreferredLanguage = 'rw'
): string {
  const totalSales = summary.cashSalesRwf + summary.momoSalesRwf;
  const totalDebtCollected = summary.cashDebtCollectedRwf + summary.momoDebtCollectedRwf;
  const totalStockPurchases = summary.stockPurchasesCashRwf + summary.stockPurchasesMomoRwf;
  const totalExpenses = summary.expensesCashRwf + summary.expensesMomoRwf + summary.momoFeesRwf;

  if (lang === 'rw') {
    const lines = [
      `🏪 *Raporo y'Umunsi — ${shopName}* (${summary.dateLabel})`,
      '',
      `💰 *Ibyacurujwe uyu munsi:* *${formatRwf(totalSales)}*`,
      `   • Cash yinjiye: ${formatRwf(summary.cashSalesRwf)}`,
      `   • MoMo yinjiye: ${formatRwf(summary.momoSalesRwf)}`,
    ];

    if (summary.creditSalesRwf > 0) {
      lines.push(`   • Amadeni mashya yatanzwe: ${formatRwf(summary.creditSalesRwf)}`);
    }
    if (totalDebtCollected > 0) {
      lines.push(
        `🤝 *Amadeni yishyuwe:* *${formatRwf(totalDebtCollected)}* (Cash: ${formatRwf(summary.cashDebtCollectedRwf)} | MoMo: ${formatRwf(summary.momoDebtCollectedRwf)})`
      );
    }
    if (totalStockPurchases > 0) {
      lines.push(`📦 *Kurangura ibicuruzwa:* *${formatRwf(totalStockPurchases)}*`);
    }
    if (totalExpenses > 0) {
      lines.push(
        `🧾 *Depanse z'iduka:* *${formatRwf(totalExpenses)}*${summary.momoFeesRwf > 0 ? ` (harimo ${formatRwf(summary.momoFeesRwf)} ikiguzi cya MoMo)` : ''}`
      );
    }

    lines.push(
      '',
      `📊 *Amafaranga asigaye y'uyu munsi:*`,
      `   • Mu isanduku (Cash): *${summary.netCashChangeRwf >= 0 ? '+' : ''}${formatRwf(summary.netCashChangeRwf)}*`,
      `   • Kuri MoMo: *${summary.netMomoChangeRwf >= 0 ? '+' : ''}${formatRwf(summary.netMomoChangeRwf)}*`
    );

    if (summary.estimatedGrossMarginRwf !== undefined) {
      lines.push(`   • Inyungu ibarirwa ku bicuruzwa: *${formatRwf(summary.estimatedGrossMarginRwf)}*`);
    }

    lines.push(
      '',
      `📒 *Amadeni atarishyurwa yose:* ${formatRwf(summary.totalOpenDebtsRwf)} (abakiriya ${summary.openDebtsCount})`
    );

    if (summary.lowStockItems.length > 0) {
      lines.push(
        `⚠️ *Ibicuruzwaenda gushira:* ${summary.lowStockItems.map((i) => `${i.name} (${i.quantity_on_hand} ${i.unit})`).join(', ')}`
      );
    }

    return lines.join('\n');
  }

  if (lang === 'fr') {
    const lines = [
      `🏪 *Bilan du Jour — ${shopName}* (${summary.dateLabel})`,
      '',
      `💰 *Ventes du jour :* *${formatRwf(totalSales)}*`,
      `   • Cash : ${formatRwf(summary.cashSalesRwf)}`,
      `   • MoMo : ${formatRwf(summary.momoSalesRwf)}`,
    ];
    if (summary.creditSalesRwf > 0) lines.push(`   • Nouveaux crédits clients : ${formatRwf(summary.creditSalesRwf)}`);
    if (totalDebtCollected > 0) lines.push(`🤝 *Crédits remboursés :* *${formatRwf(totalDebtCollected)}*`);
    if (totalStockPurchases > 0) lines.push(`📦 *Achats de stock :* *${formatRwf(totalStockPurchases)}*`);
    if (totalExpenses > 0) lines.push(`🧾 *Dépenses boutique :* *${formatRwf(totalExpenses)}*`);

    lines.push(
      '',
      `📊 *Variation nette aujourd'hui :*`,
      `   • Caisse (Cash) : *${summary.netCashChangeRwf >= 0 ? '+' : ''}${formatRwf(summary.netCashChangeRwf)}*`,
      `   • Compte MoMo : *${summary.netMomoChangeRwf >= 0 ? '+' : ''}${formatRwf(summary.netMomoChangeRwf)}*`,
      '',
      `📒 *Total crédits clients ouverts :* ${formatRwf(summary.totalOpenDebtsRwf)} (${summary.openDebtsCount})`
    );

    if (summary.lowStockItems.length > 0) {
      lines.push(
        `⚠️ *Stock faible :* ${summary.lowStockItems.map((i) => `${i.name} (${i.quantity_on_hand} ${i.unit})`).join(', ')}`
      );
    }
    return lines.join('\n');
  }

  // English default
  const lines = [
    `🏪 *Daily Shop Report — ${shopName}* (${summary.dateLabel})`,
    '',
    `💰 *Today's Sales:* *${formatRwf(totalSales)}*`,
    `   • Cash In: ${formatRwf(summary.cashSalesRwf)}`,
    `   • MoMo In: ${formatRwf(summary.momoSalesRwf)}`,
  ];

  if (summary.creditSalesRwf > 0) {
    lines.push(`   • New Credit Given: ${formatRwf(summary.creditSalesRwf)}`);
  }
  if (totalDebtCollected > 0) {
    lines.push(
      `🤝 *Debts Collected:* *${formatRwf(totalDebtCollected)}* (Cash: ${formatRwf(summary.cashDebtCollectedRwf)} | MoMo: ${formatRwf(summary.momoDebtCollectedRwf)})`
    );
  }
  if (totalStockPurchases > 0) {
    lines.push(`📦 *Stock Purchases:* *${formatRwf(totalStockPurchases)}*`);
  }
  if (totalExpenses > 0) {
    lines.push(
      `🧾 *Shop Expenses:* *${formatRwf(totalExpenses)}*${summary.momoFeesRwf > 0 ? ` (incl. ${formatRwf(summary.momoFeesRwf)} MoMo fees)` : ''}`
    );
  }

  lines.push(
    '',
    `📊 *Today's Net Cashflow:*`,
    `   • Cash Drawer: *${summary.netCashChangeRwf >= 0 ? '+' : ''}${formatRwf(summary.netCashChangeRwf)}*`,
    `   • MoMo Wallet: *${summary.netMomoChangeRwf >= 0 ? '+' : ''}${formatRwf(summary.netMomoChangeRwf)}*`
  );

  if (summary.estimatedGrossMarginRwf !== undefined) {
    lines.push(`   • Est. Item Margin: *${formatRwf(summary.estimatedGrossMarginRwf)}*`);
  }

  lines.push(
    '',
    `📒 *Total Open Credit (Amadeni):* ${formatRwf(summary.totalOpenDebtsRwf)} (${summary.openDebtsCount} customer${summary.openDebtsCount === 1 ? '' : 's'})`
  );

  if (summary.lowStockItems.length > 0) {
    lines.push(
      `⚠️ *Low Stock:* ${summary.lowStockItems.map((i) => `${i.name} (${i.quantity_on_hand} ${i.unit})`).join(', ')}`
    );
  }

  return lines.join('\n');
}

export function formatCustomerDebtsList(
  debts: CustomerDebt[],
  timezone: string,
  lang: PreferredLanguage = 'rw'
): string {
  if (debts.length === 0) {
    if (lang === 'rw') return '🎉 Nta madeni atarishyurwa ahari ubu!';
    if (lang === 'fr') return '🎉 Aucun crédit client en attente !';
    return '🎉 You have no open customer debts right now!';
  }

  const total = debts.reduce((s, d) => s + d.remaining_amount_rwf, 0);
  const rows = debts.map((d, idx) => {
    const dueStr = d.due_date ? ` — 🗓️ ${formatShortDate(d.due_date, timezone)}` : '';
    const itemsStr = d.items_summary ? ` (${d.items_summary})` : '';
    return `${idx + 1}. *${d.customer_name}*: *${formatRwf(d.remaining_amount_rwf)}*${itemsStr}${dueStr}`;
  });

  const footer =
    lang === 'rw'
      ? `\n\n*Igiteranyo cy'amadeni:* *${formatRwf(total)}*`
      : lang === 'fr'
        ? `\n\n*Total à recouvrer :* *${formatRwf(total)}*`
        : `\n\n*Total Outstanding:* *${formatRwf(total)}*`;

  return rows.join('\n') + footer;
}

export function formatInventoryList(items: InventoryItem[], lang: PreferredLanguage = 'rw'): string {
  if (items.length === 0) {
    if (lang === 'rw') return '📦 Nta bicuruzwa birashyirwa muri stock. Mbwira nk\'uti: *" mfite imifuka 5 y\'umuceri"* tubitangire!';
    if (lang === 'fr') return '📦 Aucun article suivi en stock pour le moment.';
    return '📦 No inventory items tracked yet. Tell me e.g. *"Stock: 20 kg sugar, alert at 5 kg"* to start!';
  }

  return items
    .map((item, idx) => {
      const lowBadge = item.quantity_on_hand <= item.low_stock_threshold ? ' ⚠️ *LOW*' : '';
      const priceNote = item.selling_price_rwf ? ` @ ${formatRwf(item.selling_price_rwf)}/${item.unit}` : '';
      return `${idx + 1}. *${item.name}*: *${item.quantity_on_hand} ${item.unit}*${priceNote}${lowBadge}`;
    })
    .join('\n');
}

/**
 * Generates a polite, ready-to-forward WhatsApp reminder message that the shopkeeper
 * can forward directly to an owing customer.
 */
export function buildForwardableDebtReminder(
  shopName: string,
  debt: CustomerDebt,
  lang: PreferredLanguage = 'rw'
): string {
  const itemsNoteRw = debt.items_summary ? ` (${debt.items_summary})` : '';
  const itemsNoteEn = debt.items_summary ? ` (${debt.items_summary})` : '';

  if (lang === 'fr') {
    return `Bonjour ${debt.customer_name} 👋, petit rappel amical de *${shopName}* concernant votre solde de *${formatRwf(debt.remaining_amount_rwf)}*${itemsNoteEn}. Vous pouvez régler par MoMo ou à la boutique. Merci beaucoup ! 🙏`;
  }

  if (lang === 'en') {
    return `Hello ${debt.customer_name} 👋, friendly reminder from *${shopName}* regarding your balance of *${formatRwf(debt.remaining_amount_rwf)}*${itemsNoteEn}. Feel free to pass by or send via MoMo whenever convenient. Thank you! 🙏`;
  }

  // Kinyarwanda default — polite, respectful Rwandan business tone
  return `Muraho neza ${debt.customer_name} 👋, twabibutsaga neza ku iduka *${shopName}* ideni rya *${formatRwf(debt.remaining_amount_rwf)}*${itemsNoteRw}. mushobora kwishyura kuri MoMo cyangwa mukanyura ku iduka. Murakoze cyane! 🙏`;
}

/**
 * Formats a staged photo/SMS batch preview before committing to the ledger.
 */
export function formatStagedBatchPreview(
  entries: StagedEntry[],
  timezone: string,
  lang: PreferredLanguage = 'rw'
): string {
  const rows = entries.map((e, i) => {
    const methodBadge = e.payment_method.toUpperCase();
    if (e.entry_kind === 'debt') {
      const due = e.due_date_iso ? ` (due ${formatShortDate(e.due_date_iso, timezone)})` : '';
      return `${i + 1}. 📒 *Ideni / Credit* — ${e.customer_name}: *${formatRwf(e.amount_rwf)}*${e.description ? ` (${e.description})` : ''}${due}`;
    }
    if (e.entry_kind === 'debt_payment') {
      return `${i + 1}. 🤝 *Kwishyura ideni* (${methodBadge}) — ${e.customer_name}: *${formatRwf(e.amount_rwf)}*`;
    }
    const kindIcon = e.type === 'stock_purchase' ? '📦' : e.type === 'expense' ? '🧾' : '💰';
    const kindLabel =
      e.type === 'stock_purchase'
        ? lang === 'rw' ? 'Kurangura' : 'Stock'
        : e.type === 'expense'
          ? lang === 'rw' ? 'Depanse' : 'Expense'
          : lang === 'rw' ? 'Igurisha' : 'Sale';
    return `${i + 1}. ${kindIcon} *${kindLabel}* (${methodBadge}): *${formatRwf(e.amount_rwf)}*${e.description ? ` — ${e.description}` : ''}`;
  });

  const totalRwf = entries.reduce((sum, e) => sum + Number(e.amount_rwf || 0), 0);
  const header =
    lang === 'rw'
      ? `📝 *Nasanze ibikorwa ${entries.length} (Igiteranyo: ${formatRwf(totalRwf)}):*\n Suzuma niba ari byo ubundi ukande *✅ Emeza*:`
      : lang === 'fr'
        ? `📝 *${entries.length} opérations détectées (Total : ${formatRwf(totalRwf)}) :*\nVérifiez puis appuyez sur *✅ Confirmer* :`
        : `📝 *Extracted ${entries.length} entries (Total: ${formatRwf(totalRwf)}):*\nReview below and tap *✅ Confirm* to save to your books:`;

  return `${header}\n\n${rows.join('\n')}`;
}
