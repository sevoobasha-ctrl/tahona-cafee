import * as XLSX from 'xlsx';

export interface ParsedTabularSheet {
  sheetName: string;
  headers: string[];
  rows: (string | number | boolean | null)[][];
  totalRows: number;
}

export interface PreparedAiFilePayload {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'tabular' | 'document' | 'image';
  sheetNames?: string[];
  rowCount: number;
  sheets?: ParsedTabularSheet[];
  base64Data?: string;
  originalFile: File;
}

function normalizeCellValue(val: unknown): string | number | boolean | null {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return null;
    const yyyy = val.getFullYear();
    const mm = String(val.getMonth() + 1).padStart(2, '0');
    const dd = String(val.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val === 'boolean') return val;
  const s = String(val).trim();
  return s === '' ? null : s;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`تعذر قراءة الملف "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export function isSupportedAiImportFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  const mime = (file.type || '').toLowerCase();
  return (
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.csv') ||
    lower.endsWith('.pdf') ||
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    mime === 'application/pdf' ||
    mime.startsWith('image/')
  );
}

/**
 * Parses Excel/CSV multi-sheet files accurately (preserving dates, numbers, and formulas)
 * and reads PDF/image files as base64 for multimodal Gemini analysis.
 */
export async function prepareFileForAiImport(file: File): Promise<PreparedAiFilePayload> {
  const lower = file.name.toLowerCase();
  const mime = (file.type || '').toLowerCase();

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    const buffer = await file.arrayBuffer();
    const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
    const sheets: ParsedTabularSheet[] = [];
    let totalRowCount = 0;

    for (const sheetName of wb.SheetNames) {
      const ws = wb.Sheets[sheetName];
      if (!ws) continue;
      const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
        header: 1,
        defval: null,
        raw: true,
      });

      const nonEmptyRows = rawMatrix
        .map((row) => (Array.isArray(row) ? row.map(normalizeCellValue) : []))
        .filter((row) => row.some((c) => c !== null));

      if (nonEmptyRows.length === 0) continue;

      const headerRow = nonEmptyRows[0].map((c, idx) =>
        c !== null ? String(c) : `عمود_${idx + 1}`
      );
      const dataRows = nonEmptyRows.slice(1);
      totalRowCount += dataRows.length;

      sheets.push({
        sheetName,
        headers: headerRow,
        rows: dataRows,
        totalRows: dataRows.length,
      });
    }

    return {
      fileName: file.name,
      mimeType:
        mime ||
        (lower.endsWith('.csv')
          ? 'text/csv'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
      sizeBytes: file.size,
      kind: 'tabular',
      sheetNames: wb.SheetNames,
      rowCount: totalRowCount,
      sheets,
      originalFile: file,
    };
  }

  if (lower.endsWith('.pdf') || mime === 'application/pdf') {
    const base64Data = await readFileAsBase64(file);
    return {
      fileName: file.name,
      mimeType: 'application/pdf',
      sizeBytes: file.size,
      kind: 'document',
      rowCount: 0,
      base64Data,
      originalFile: file,
    };
  }

  if (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    mime.startsWith('image/')
  ) {
    const base64Data = await readFileAsBase64(file);
    const resolvedMime =
      mime && mime.startsWith('image/')
        ? mime
        : lower.endsWith('.png')
          ? 'image/png'
          : lower.endsWith('.webp')
            ? 'image/webp'
            : 'image/jpeg';
    return {
      fileName: file.name,
      mimeType: resolvedMime,
      sizeBytes: file.size,
      kind: 'image',
      rowCount: 0,
      base64Data,
      originalFile: file,
    };
  }

  throw new Error(
    `صيغة الملف "${file.name}" غير مدعومة. الصيغ المدعومة: XLSX, XLS, CSV, PDF, PNG, JPG, WEBP.`
  );
}
