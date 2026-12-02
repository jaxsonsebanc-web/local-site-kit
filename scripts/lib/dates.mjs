/** The person's local calendar date as YYYY-MM-DD. Never use toISOString() for this: UTC is already tomorrow in the US evening. */
export function localDate(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}
