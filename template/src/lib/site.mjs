// The one place pages read business facts from. Edit site.json, not the pages.
import data from '../../site.json';

export const site = data;

/** A dialable link for a US phone number: tel:+1 and 10 digits, or '' when it is not a full number. */
export function telHref(phone) {
  let digits = String(phone ?? '').replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1);
  return digits.length === 10 ? `tel:+1${digits}` : '';
}
