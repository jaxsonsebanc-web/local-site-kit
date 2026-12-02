const TOLL_FREE = new Set(['800', '833', '844', '855', '866', '877', '888']);

/** Returns 10 digits (a leading country code 1 is dropped), or null if it is not a full number. */
export function normalizePhone(raw) {
  let digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1);
  return digits.length === 10 ? digits : null;
}

export function isTollFree(p10) {
  return TOLL_FREE.has(String(p10).slice(0, 3));
}

export function formatPhone(p10) {
  return `(${p10.slice(0, 3)}) ${p10.slice(3, 6)}-${p10.slice(6)}`;
}
