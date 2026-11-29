/**
 * CSV as spreadsheets write it (RFC 4180): comma separated, fields in double quotes when they hold a
 * comma, a quote or a line break, a doubled quote inside quotes. Excel saves UTF-8 with a BOM, and
 * needs that BOM to open Thai text correctly, so the writer adds it and the reader drops it.
 */

export type CsvCell = string | number | null | undefined;

/** Rows of cells; a row with every cell blank is left out */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"' && cell === '') {
      quoted = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  row.push(cell);
  rows.push(row);
  return rows.filter((cells) => cells.some((value) => value.trim() !== ''));
}

function field(value: CsvCell): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\r\n]/.test(text) || text !== text.trim() ? `"${text.replace(/"/g, '""')}"` : text;
}

/** A whole file: BOM first, CRLF line ends, as Excel writes it */
export function toCsv(rows: CsvCell[][]): string {
  return `﻿${rows.map((cells) => cells.map(field).join(',')).join('\r\n')}\r\n`;
}

/** Header cell to a comparable key: trimmed, lower case, no inner spaces */
const keyOf = (value: string) => value.trim().toLowerCase().replace(/\s+/g, '');

/**
 * The column index of each known field, found by the header row. A column may be headed by its Thai
 * label or its field name, so an export (Thai) and a hand-made file (field names) both read.
 * Unknown headers are ignored.
 */
export function columnIndex<K extends string>(
  header: string[],
  columns: readonly { key: K; label: string }[],
): Partial<Record<K, number>> {
  const found: Partial<Record<K, number>> = {};
  header.forEach((cell, index) => {
    const key = keyOf(cell);
    const column = columns.find((c) => keyOf(c.key) === key || keyOf(c.label) === key);
    if (column && found[column.key] === undefined) found[column.key] = index;
  });
  return found;
}
