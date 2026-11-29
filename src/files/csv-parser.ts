import type { Theme } from '../theme';
import { themeToCssVars } from '../reader/template';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Parses CSV or TSV text into rows of cells, handling quoted fields and escaped quotes ("").
 */
export function parseDelimitedText(
  raw: string,
  delimiter: ',' | '\t' = ',',
): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];

    if (inQuotes) {
      if (ch === '"' && normalized[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

/**
 * Renders CSV/TSV data into an offline themed HTML table page.
 */
export function renderCsvToHtml(
  title: string,
  rawText: string,
  delimiter: ',' | '\t',
  theme: Theme,
): string {
  const rows = parseDelimitedText(rawText, delimiter);
  const vars = themeToCssVars(theme);
  const cssVars = Object.entries(vars)
    .map(([k, v]) => `  ${k}: ${v};`)
    .join('\n');

  const maxRows = 1500;
  const truncated = rows.length > maxRows;
  const visibleRows = truncated ? rows.slice(0, maxRows) : rows;
  const header = visibleRows[0] ?? [];
  const bodyRows = visibleRows.slice(1);

  const thead = header.length
    ? `<thead><tr>${header
        .map((c) => `<th dir="auto">${escapeHtml(c)}</th>`)
        .join('')}</tr></thead>`
    : '';
  const tbody = bodyRows
    .map(
      (r) =>
        `<tr>${header
          .map((_, idx) => `<td dir="auto">${escapeHtml(r[idx] ?? '')}</td>`)
          .join('')}</tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
  <style>
    :root {
${cssVars}
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 14px;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Tahoma, Arial, sans-serif;
      font-size: 14px;
    }
    h1 {
      font-size: 18px;
      margin: 0 0 6px;
      color: var(--h2);
    }
    .meta {
      font-size: 12px;
      color: var(--muted);
      margin-bottom: 12px;
    }
    .wrap {
      overflow-x: auto;
      border: 1px solid var(--border);
      border-radius: 10px;
    }
    table {
      border-collapse: collapse;
      width: 100%;
      min-width: 320px;
    }
    th, td {
      border-bottom: 1px solid var(--border);
      border-inline-end: 1px solid var(--border);
      padding: 8px 11px;
      text-align: start;
      white-space: nowrap;
    }
    th {
      background: var(--panel);
      font-weight: 700;
      color: var(--h4);
      position: sticky;
      top: 0;
    }
    tr:nth-child(even) td { background: var(--panel3); }
    tr:last-child td { border-bottom: none; }
  </style>
</head>
<body>
  <h1 dir="auto">${escapeHtml(title)}</h1>
  <div class="meta">${rows.length} rows · ${header.length} columns${truncated ? ' (showing first 1,500 rows)' : ''}</div>
  <div class="wrap">
    <table>${thead}<tbody>${tbody}</tbody></table>
  </div>
</body>
</html>`;
}
