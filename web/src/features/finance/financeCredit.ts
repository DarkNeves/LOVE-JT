import type { FinanceCreditCard, UpdateCreditCardInput } from '../../types/domain';
import { formatBrlAmount, parseBrlAmount } from './financeEntry';

export const CREDIT_ISSUERS = [
  { code: 'nubank', name: 'Nubank', color: '#820AD1' },
  { code: 'picpay', name: 'PicPay', color: '#146C43' },
  { code: 'inter', name: 'Inter', color: '#F36A13' },
  { code: 'other', name: 'Outro', color: '#344054' },
] as const;
export interface CreditCardDraft {
  name: string; issuer: string; last4: string; amount: string; closing: string; due: string; color: string;
}
export function creditDraft(card?: FinanceCreditCard): CreditCardDraft {
  return card ? { name: card.name, issuer: card.issuer_code, last4: card.last4 ?? '', amount: formatBrlAmount(card.credit_limit_cents),
    closing: String(card.closing_day), due: String(card.due_day), color: card.color_hex ?? creditIssuer(card.issuer_code).color }
    : { name: '', issuer: 'nubank', last4: '', amount: '', closing: '', due: '', color: CREDIT_ISSUERS[0].color };
}
export function creditIssuer(code: string) { return CREDIT_ISSUERS.find(option => option.code === code) ?? CREDIT_ISSUERS[3]; }
export function createCreditCardFields(draft: CreditCardDraft): UpdateCreditCardInput {
  const name = draft.name.trim();
  if (!name || Array.from(name).length > 160) throw new Error('Informe o nome do cartão, com até 160 caracteres.');
  if (draft.last4 && !/^\d{4}$/.test(draft.last4)) throw new Error('Informe exatamente os quatro números finais do cartão.');
  const cents = parseBrlAmount(draft.amount);
  if (cents === null) throw new Error('Informe um limite maior que zero, com até duas casas decimais.');
  const day = (text: string, label: string) => {
    if (!/^\d{1,2}$/.test(text) || Number(text) < 1 || Number(text) > 31) throw new Error(`${label}: escolha um dia de 1 a 31.`);
    return Number(text);
  };
  if (!/^#[0-9a-f]{6}$/i.test(draft.color)) throw new Error('Escolha uma cor válida.');
  if (!draft.issuer.trim() || Array.from(draft.issuer.trim()).length > 50) throw new Error('Escolha a instituição.');
  return { name, issuer_code: draft.issuer, last4: draft.last4 || null, credit_limit_cents: cents,
    closing_day: day(draft.closing, 'Fechamento'), due_day: day(draft.due, 'Vencimento'), color_hex: draft.color, brand: null };
}
export function maskedCreditNumber(last4: string | null) { return last4 && /^\d{4}$/.test(last4) ? `•••• ${last4}` : '••••'; }
/** WCAG relative luminance, selecting whichever black/white text has more contrast. */
export function creditTextColor(hex: string) {
  const safe = /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#344054';
  const rgb = [1,3,5].map(i => parseInt(safe.slice(i, i + 2), 16) / 255)
    .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  const luminance = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
  return (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05) ? '#111111' : '#ffffff';
}
/** Only the visual bar is fractional; money always remains exact integer cents. */
export function creditUtilization(used: string, total: string) {
  const limit = BigInt(total), committed = BigInt(used);
  if (limit <= 0n || committed <= 0n) return 0;
  return Number((committed > limit ? limit : committed) * 10000n / limit) / 100;
}
