import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMoMoSmsMessages } from '../src/utils/momoParser';

test('parseMoMoSmsMessages extracts incoming English MTN M-Money SMS', () => {
  const sms =
    'You have received 15,500 RWF from JEAN CLAUDE NSHUTI (*********789) on your mobile money account at 2026-08-10 14:22:10. Your new balance: 84,200 RWF. Financial Transaction Id: 98765432101.';

  const parsed = parseMoMoSmsMessages(sms);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].direction, 'in');
  assert.equal(parsed[0].amountRwf, 15500);
  assert.equal(parsed[0].feeRwf, 0);
  assert.equal(parsed[0].txId, '98765432101');
  assert.equal(parsed[0].counterpartyName, 'JEAN CLAUDE NSHUTI');
  assert.equal(parsed[0].balanceAfterRwf, 84200);
  assert.equal(parsed[0].suggestedType, 'sale');
});

test('parseMoMoSmsMessages extracts outgoing Kinyarwanda M-Money payment with fee', () => {
  const sms =
    "Wishyuye 25,000 RWF kuri ALIMENTATION KIGALI (250780000000) ku wa 2026-08-10. Ikiguzi: 250 RWF. Asigaye: 58,950 RWF. Nimero y'igikorwa: 11223344556.";

  const parsed = parseMoMoSmsMessages(sms);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].direction, 'out');
  assert.equal(parsed[0].amountRwf, 25000);
  assert.equal(parsed[0].feeRwf, 250);
  assert.equal(parsed[0].txId, '11223344556');
  assert.equal(parsed[0].balanceAfterRwf, 58950);
  assert.equal(parsed[0].suggestedType, 'expense');
});

test('parseMoMoSmsMessages extracts incoming French M-Money receipt', () => {
  const sms =
    'Vous avez reçu 8,000 RWF de MARIE UWASE (*********123). Nouveau solde: 42,000 RWF. TxId: 55667788990.';

  const parsed = parseMoMoSmsMessages(sms);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].direction, 'in');
  assert.equal(parsed[0].amountRwf, 8000);
  assert.equal(parsed[0].txId, '55667788990');
  assert.equal(parsed[0].counterpartyName, 'MARIE UWASE');
});

test('parseMoMoSmsMessages splits multiple pasted SMS blocks in a single WhatsApp message', () => {
  const bulk = [
    '*162*TxId:10000000001*S*You have received 3,000 RWF from ALICE M. on 2026-08-10. Your new balance: 13,000 RWF.',
    '*165*S*5,000 RWF transferred to BOB K. (250780000001) from 123456 at 2026-08-10. Fee was: 100 RWF. New balance: 7,900 RWF. TxId: 10000000002.',
  ].join('\n');

  const parsed = parseMoMoSmsMessages(bulk);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].txId, '10000000001');
  assert.equal(parsed[0].direction, 'in');
  assert.equal(parsed[0].amountRwf, 3000);
  assert.equal(parsed[1].txId, '10000000002');
  assert.equal(parsed[1].direction, 'out');
  assert.equal(parsed[1].amountRwf, 5000);
  assert.equal(parsed[1].feeRwf, 100);
});

test('parseMoMoSmsMessages ignores ordinary conversational messages mentioning MoMo and RWF', () => {
  const chat = 'Nagurishije umuceri 12,000 RWF kuri MoMo uyu munsi';
  const parsed = parseMoMoSmsMessages(chat);
  assert.deepEqual(parsed, []);
});
