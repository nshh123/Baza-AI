import { ParsedMoMoSms } from '../types';

function parseRwfNumber(raw?: string): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[,\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

/**
 * Checks whether a text block looks like a genuine MTN Rwanda M-Money SMS notification
 * rather than ordinary conversational text mentioning MoMo.
 */
function looksLikeMoMoSmsBlock(block: string): boolean {
  const hasSmsStructure =
    /\b(?:TxId|Financial Transaction Id|Transaction Id|Nimero y'igikorwa)\s*[:#]?\s*\d+/i.test(block) ||
    /\*(?:162|165)\*/.test(block) ||
    /\b(?:new balance|asigaye|nuevo solde|nouveau solde)\s*[:is]*\s*[\d,]+\s*RWF/i.test(block) ||
    /\b(?:You have received|Your payment of|transferred to|Wakiriye|Wishyuye|Wohereje)\s+[\d,]+\s*RWF/i.test(block);

  return hasSmsStructure && /\bRWF\b/i.test(block);
}

/**
 * Parse a single MTN Rwanda M-Money SMS block (English, Kinyarwanda, or French).
 */
function parseSingleMoMoBlock(rawBlock: string): ParsedMoMoSms | null {
  const text = rawBlock.trim();
  if (!looksLikeMoMoSmsBlock(text)) return null;

  // 1. Extract Transaction ID
  const txIdMatch =
    text.match(/(?:Financial Transaction Id|Transaction Id|TxId|Nimero y'igikorwa)\s*[:#]?\s*(\d{5,20})/i) ||
    text.match(/\*162\*TxId[:\s]*(\d{5,20})/i);
  const txId = txIdMatch?.[1];

  // 2. Extract Fee (default 0)
  const feeMatch =
    text.match(/(?:Fee was|Fee|Ikiguzi|Frais)\s*[:is]*\s*([\d,]+(?:\.\d+)?)\s*RWF/i);
  const feeRwf = parseRwfNumber(feeMatch?.[1]);

  // 3. Extract Balance After
  const balanceMatch =
    text.match(/(?:Your new balance|New balance|Asigaye|Nouveau solde)\s*[:is]*\s*([\d,]+(?:\.\d+)?)\s*RWF/i);
  const balanceAfterRwf = balanceMatch ? parseRwfNumber(balanceMatch[1]) : undefined;

  // 4. Determine Direction, Amount, and Counterparty
  // Incoming patterns (EN / RW / FR)
  const incomingMatch =
    text.match(/(?:You have received|received)\s+([\d,]+(?:\.\d+)?)\s*RWF\s+from\s+([^\n.(]+?)(?:\s*\(([^)]+)\))?(?:\s+on\b|\.|,|$)/i) ||
    text.match(/Wakiriye\s+([\d,]+(?:\.\d+)?)\s*RWF\s+(?:avuye kuri|kuri)\s+([^\n.(]+?)(?:\s*\(([^)]+)\))?(?:\.|,|\s+ku\b|$)/i) ||
    text.match(/Vous avez re[cç]u\s+([\d,]+(?:\.\d+)?)\s*RWF\s+de\s+([^\n.(]+?)(?:\s*\(([^)]+)\))?(?:\.|,|$)/i);

  if (incomingMatch) {
    const amountRwf = parseRwfNumber(incomingMatch[1]);
    if (amountRwf <= 0) return null;

    const counterpartyName = incomingMatch[2]?.trim();
    const counterpartyPhone = incomingMatch[3]?.trim();

    return {
      rawText: text,
      txId,
      direction: 'in',
      amountRwf,
      feeRwf,
      counterpartyName,
      counterpartyPhone,
      balanceAfterRwf,
      suggestedType: 'sale',
    };
  }

  // Outgoing patterns (Payment / Transfer / Withdrawal in EN / RW / FR)
  const outgoingPaymentMatch =
    text.match(/Your payment of\s+([\d,]+(?:\.\d+)?)\s*RWF\s+to\s+([^\n.]+?)\s+(?:has been completed|was completed|at\b)/i) ||
    text.match(/([\d,]+(?:\.\d+)?)\s*RWF\s+transferred to\s+([^\n.(]+?)(?:\s*\(([^)]+)\))?(?:\s+from\b|\s+at\b|\.)/i) ||
    text.match(/You have withdrawn\s+([\d,]+(?:\.\d+)?)\s*RWF(?:\s+from\s+([^\n.]+?))?(?:\s+at\b|\.)/i) ||
    text.match(/(?:Wishyuye|Wohereje)\s+([\d,]+(?:\.\d+)?)\s*RWF\s+kuri\s+([^\n.(]+?)(?:\s*\(([^)]+)\))?(?:\.|,|\s+ku\b|$)/i) ||
    text.match(/(?:Paiement de|Vous avez envoy[eé])\s+([\d,]+(?:\.\d+)?)\s*RWF\s+[aà]\s+([^\n.(]+?)(?:\s*\(([^)]+)\))?(?:\.|,|$)/i);

  if (outgoingPaymentMatch) {
    const amountRwf = parseRwfNumber(outgoingPaymentMatch[1]);
    if (amountRwf <= 0) return null;

    const counterpartyName = outgoingPaymentMatch[2]?.trim();
    const counterpartyPhone = outgoingPaymentMatch[3]?.trim();

    return {
      rawText: text,
      txId,
      direction: 'out',
      amountRwf,
      feeRwf,
      counterpartyName,
      counterpartyPhone,
      balanceAfterRwf,
      suggestedType: 'expense',
    };
  }

  return null;
}

/**
 * Extract one or multiple forwarded MTN Rwanda M-Money SMS notifications from a message.
 * Returns an empty array if the message is normal chat/voice text rather than raw SMSes.
 */
export function parseMoMoSmsMessages(messageText: string): ParsedMoMoSms[] {
  if (!messageText || messageText.trim().length < 20) return [];

  // Split if the user pasted multiple forwarded SMS messages separated by blank lines
  // or repeated *162* / *165* / TxId headers.
  const normalized = messageText
    .replace(/\r\n/g, '\n')
    .replace(/(?=\*(?:162|165)\*)/g, '\n\n')
    .replace(/(?<=\s)(?=\bYou have received\s+[\d,]+\s*RWF)/gi, '\n\n')
    .replace(/(?<=\s)(?=\bTxId\s*:\s*\d+\s*\.\s*Your payment)/gi, '\n\n')
    .replace(/(?<=\s)(?=\bWakiriye\s+[\d,]+\s*RWF)/gi, '\n\n')
    .replace(/(?<=\s)(?=\bWishyuye\s+[\d,]+\s*RWF)/gi, '\n\n');

  const blocks = normalized
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const parsed: ParsedMoMoSms[] = [];
  for (const block of blocks) {
    const item = parseSingleMoMoBlock(block);
    if (item) parsed.push(item);
  }

  // Fallback: try whole text as one block if splitting broke a single SMS across paragraphs
  if (parsed.length === 0) {
    const single = parseSingleMoMoBlock(messageText);
    if (single) parsed.push(single);
  }

  return parsed;
}
