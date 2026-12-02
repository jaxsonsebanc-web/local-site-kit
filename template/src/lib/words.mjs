// Words for numbers on the page. No imports, so the kit's tests can load it.

/** The number and the word, with an s unless the number is exactly 1: "1 review", "23 reviews", "4.5 stars". */
export function counted(n, word) {
  return `${n} ${Number(n) === 1 ? word : `${word}s`}`;
}
