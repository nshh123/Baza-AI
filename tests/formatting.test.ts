import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toWhatsAppFormatting,
  formatRwf,
  buildForwardableDebtReminder,
} from '../src/utils/formatting';
import { CustomerDebt } from '../src/types';

test('toWhatsAppFormatting converts Markdown bold and unordered lists to WhatsApp syntax', () => {
  const raw = [
    'Here is your **Daily Summary**:',
    '* **Sugar**: 4,000 RWF',
    '  - __Rice__: 6,500 RWF',
  ].join('\n');

  const formatted = toWhatsAppFormatting(raw);
  assert.equal(
    formatted,
    [
      'Here is your *Daily Summary*:',
      '   • *Sugar*: 4,000 RWF',
      '   • *Rice*: 6,500 RWF',
    ].join('\n')
  );
});

test('formatRwf rounds and formats integer Rwandan Franc amounts', () => {
  assert.equal(formatRwf(0), '0 RWF');
  assert.equal(formatRwf(12500), '12,500 RWF');
  assert.equal(formatRwf(1999.6), '2,000 RWF');
});

test('buildForwardableDebtReminder generates polite Kinyarwanda, English, and French messages', () => {
  const sampleDebt: CustomerDebt = {
    id: 'debt-1',
    shop_id: 'shop-1',
    customer_name: 'Eric',
    original_amount_rwf: 10000,
    remaining_amount_rwf: 6500,
    items_summary: '2kg isukari',
    status: 'partial',
    created_at: '2026-08-10T10:00:00.000Z',
  };

  const rw = buildForwardableDebtReminder('Simba Corner', sampleDebt, 'rw');
  const en = buildForwardableDebtReminder('Simba Corner', sampleDebt, 'en');
  const fr = buildForwardableDebtReminder('Simba Corner', sampleDebt, 'fr');

  assert.match(rw, /Muraho neza Eric/);
  assert.match(rw, /\*6,500 RWF\*/);
  assert.match(en, /Hello Eric/);
  assert.match(fr, /Bonjour Eric/);
});
