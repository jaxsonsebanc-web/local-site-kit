import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** RFC 4180 parser. Strips a leading BOM; accepts CRLF, LF or CR line endings. */
export function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false; // inside quotes
  let wasQuoted = false; // the current field started with a quote
  let any = false; // the current row has content

  const endField = () => {
    row.push(field);
    field = '';
    wasQuoted = false;
  };
  const endRow = () => {
    endField();
    // A blank line is not a row; a lone quoted empty field ("") is.
    if (!(row.length === 1 && row[0] === '' && !any)) rows.push(row);
    row = [];
    any = false;
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += c;
      }
      continue;
    }
    if (c === '"' && field === '' && !wasQuoted) {
      quoted = true;
      wasQuoted = true;
      any = true;
    } else if (c === ',') {
      endField();
      any = true;
    } else if (c === '\r') {
      if (text[i + 1] === '\n') i++;
      endRow();
    } else if (c === '\n') {
      endRow();
    } else {
      field += c;
      any = true;
    }
  }
  if (any || field !== '' || row.length > 0) endRow();
  return rows;
}

function quoteField(value) {
  const s = value == null ? '' : String(value);
  if (/[",\r\n]/.test(s) || s.startsWith(' ') || s.endsWith(' ')) return `"${s.replaceAll('"', '""')}"`;
  return s;
}

/** CRLF line endings. Quotes only fields that need it. `bom` helps Excel read UTF-8. */
export function toCsv(rows, { bom = false } = {}) {
  const body = rows
    .map((row) => {
      // A single empty field would read back as a blank line, so quote it.
      if (row.length === 1 && (row[0] == null || row[0] === '')) return '""';
      return row.map(quoteField).join(',');
    })
    .map((line) => line + '\r\n')
    .join('');
  return (bom ? '\uFEFF' : '') + body;
}

export function readCsvObjects(path) {
  const [header, ...rows] = parseCsv(readFileSync(path, 'utf8'));
  if (!header) return [];
  return rows.map((row) => Object.fromEntries(header.map((name, i) => [name, row[i] ?? ''])));
}

export function writeCsvObjects(path, columns, objects, { bom = false } = {}) {
  const rows = [columns, ...objects.map((o) => columns.map((c) => o[c] ?? ''))];
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, toCsv(rows, { bom }), 'utf8');
}
