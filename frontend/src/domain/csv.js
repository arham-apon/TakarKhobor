/** CSV export (plan 7.4): RFC-style escaping, CRLF, formula-injection protection. */

export function escapeCsvField(value) {
  let s = String(value ?? '');
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function buildCsv(headers, rows) {
  const lines = [headers.map(escapeCsvField).join(',')];
  for (const row of rows) lines.push(row.map(escapeCsvField).join(','));
  return lines.join('\r\n');
}

export const CSV_COLUMNS = [
  'entry_id', 'date', 'centre', 'borrower_id', 'borrower_name', 'member_no', 'week',
  'entry_type', 'amount_bdt', 'officer', 'source', 'sync_state', 'is_sample',
  'replanned', 'replan_type', 'vouchers_used', 'days_overdue', 'loan_class',
];
