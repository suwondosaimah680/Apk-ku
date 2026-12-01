import * as XLSX from 'xlsx';

export function downloadTextFile(content: string, filename: string, mimeType = 'text/csv;charset=utf-8;') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportRowsToCSV(rows: Record<string, string | number | boolean>[], filename: string) {
  if (rows.length === 0) {
    throw new Error('Tidak ada data untuk diexport.');
  }
  const headers = Object.keys(rows[0]);
  const escapeCell = (val: unknown) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => headers.map((h) => escapeCell(row[h])).join(',')),
  ];
  // UTF-8 BOM so Indonesian Excel opens cleanly
  downloadTextFile('\uFEFF' + lines.join('\r\n'), filename, 'text/csv;charset=utf-8;');
}

export function exportRowsToExcel(
  rows: Record<string, string | number | boolean>[],
  sheetName: string,
  filename: string
) {
  if (rows.length === 0) {
    throw new Error('Tidak ada data untuk diexport.');
  }
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, filename);
}

export async function parseSpreadsheetFile(file: File): Promise<Record<string, unknown>[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) {
    throw new Error('File spreadsheet tidak memiliki sheet.');
  }
  const sheet = workbook.Sheets[firstSheet];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
}
