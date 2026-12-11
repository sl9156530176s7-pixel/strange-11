import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import type { WorkspaceFile } from '../../src/types/strange.ts';

export interface ParsedUploadResult {
  previewType: WorkspaceFile['previewType'];
  extractedText: string;
  tablePreview?: string[][];
}

const TEXT_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.json',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.py',
  '.html',
  '.css',
  '.xml',
  '.yaml',
  '.yml',
  '.log',
]);

export async function parseUploadedFile(
  fileName: string,
  mimeType: string,
  buffer: Buffer
): Promise<ParsedUploadResult> {
  const lower = fileName.toLowerCase();
  const ext = lower.includes('.') ? lower.slice(lower.lastIndexOf('.')) : '';

  if (ext === '.docx') {
    try {
      const result = await mammoth.extractRawText({ buffer });
      return {
        previewType: 'text',
        extractedText: result.value.slice(0, 120000),
      };
    } catch {
      return {
        previewType: 'binary',
        extractedText: 'DOCX uploaded (could not parse plain text).',
      };
    }
  }

  if (ext === '.xlsx' || ext === '.xls' || ext === '.csv' || mimeType.includes('spreadsheet') || mimeType === 'text/csv') {
    try {
      const workbook = XLSX.read(buffer, { type: 'buffer' });
      const sheetsText: string[] = [];
      let tablePreview: string[][] | undefined;

      for (const sheetName of workbook.SheetNames.slice(0, 5)) {
        const sheet = workbook.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 });
        if (!tablePreview && rows.length > 0) {
          tablePreview = rows.slice(0, 50).map((r) => r.slice(0, 16).map((c) => String(c ?? '')));
        }
        const csv = XLSX.utils.sheet_to_csv(sheet);
        sheetsText.push(`### Sheet: ${sheetName}\n${csv.slice(0, 40000)}`);
      }
      return {
        previewType: 'table',
        extractedText: sheetsText.join('\n\n').slice(0, 120000),
        tablePreview,
      };
    } catch {
      const fallbackText = buffer.toString('utf8').slice(0, 120000);
      return {
        previewType: 'text',
        extractedText: fallbackText,
      };
    }
  }

  if (TEXT_EXTENSIONS.has(ext) || mimeType.startsWith('text/') || mimeType === 'application/json') {
    return {
      previewType: 'text',
      extractedText: buffer.toString('utf8').slice(0, 120000),
    };
  }

  if (mimeType === 'application/pdf' || ext === '.pdf') {
    return {
      previewType: 'pdf',
      extractedText: '',
    };
  }

  if (mimeType.startsWith('image/')) {
    return {
      previewType: 'image',
      extractedText: '',
    };
  }

  if (mimeType.startsWith('audio/')) {
    return {
      previewType: 'audio',
      extractedText: '',
    };
  }

  if (mimeType.startsWith('video/')) {
    return {
      previewType: 'video',
      extractedText: '',
    };
  }

  return {
    previewType: 'binary',
    extractedText: '',
  };
}

export function buildSpreadsheetBuffer(
  rows: string[][],
  format: 'xlsx' | 'csv'
): Buffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'STRANGE_11_Report');
  if (format === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(ws);
    return Buffer.from(csv, 'utf8');
  }
  const out = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  return Buffer.from(out);
}
