import JSZip from 'jszip';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';

export const ALLOWED_EXTENSIONS = new Set([
  'pdf', 'docx', 'txt', 'csv', 'xlsx', 'pptx', 'png', 'jpg', 'jpeg', 'webp',
]);

export const MAX_FILE_BYTES = 12 * 1024 * 1024; // 12 MB

export interface ParsedFileResult {
  previewType: 'text' | 'table' | 'image' | 'pdf';
  extractedText: string;
  tablePreview?: string[][];
  sheetNames?: string[];
  sections?: Array<{ label: string; excerpt: string }>;
}

export function getExtension(filename: string): string {
  const parts = filename.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

function extractPdfAsciiFallback(buffer: Buffer): string {
  // Lightweight readable text extractor for PDFs alongside full Gemini PDF inlineData support
  const raw = buffer.toString('latin1');
  const matches: string[] = [];
  const tjRegex = /\(([^()\\]{2,300})\)\s*Tj/g;
  let m: RegExpExecArray | null;
  while ((m = tjRegex.exec(raw)) !== null && matches.length < 400) {
    const clean = m[1].replace(/[^\x20-\x7E\n]/g, ' ').trim();
    if (clean.length > 1) matches.push(clean);
  }
  const pageCount = (raw.match(/\/Type\s*\/Page\b/g) || []).length || 1;
  if (matches.length === 0) {
    return `[PDF Document · ~${pageCount} page(s). Binary/encoded streams will be read directly by multimodal AI analysis.]`;
  }
  return `[PDF Document · ~${pageCount} page(s)]\n` + matches.join(' ');
}

export async function parseUploadedBuffer(
  filename: string,
  mimeType: string,
  buffer: Buffer
): Promise<ParsedFileResult> {
  const ext = getExtension(filename);
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported file format ".${ext}". Allowed: PDF, DOCX, TXT, CSV, XLSX, PPTX, PNG, JPG, JPEG, WEBP.`);
  }
  if (buffer.length > MAX_FILE_BYTES) {
    throw new Error(`File exceeds maximum size limit of ${Math.round(MAX_FILE_BYTES / (1024 * 1024))} MB.`);
  }

  if (ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'webp' || mimeType.startsWith('image/')) {
    return {
      previewType: 'image',
      extractedText: `[Image file: ${filename} (${Math.round(buffer.length / 1024)} KB)]`,
    };
  }

  if (ext === 'txt') {
    const text = buffer.toString('utf8');
    const lines = text.split('\n');
    const sections = [];
    for (let i = 0; i < lines.length; i += 40) {
      sections.push({
        label: `Lines ${i + 1}-${Math.min(i + 40, lines.length)}`,
        excerpt: lines.slice(i, i + 40).join('\n').slice(0, 600),
      });
    }
    return { previewType: 'text', extractedText: text, sections };
  }

  if (ext === 'docx') {
    const res = await mammoth.extractRawText({ buffer });
    const text = res.value || '';
    const paragraphs = text.split(/\n{2,}/).filter((p) => p.trim());
    const sections = paragraphs.slice(0, 30).map((p, idx) => ({
      label: `Section ${idx + 1}`,
      excerpt: p.slice(0, 500),
    }));
    return { previewType: 'text', extractedText: text, sections };
  }

  if (ext === 'pptx') {
    const zip = await JSZip.loadAsync(buffer);
    const slideFiles = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => {
        const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
        const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
        return na - nb;
      });

    const slidesText: string[] = [];
    const sections: Array<{ label: string; excerpt: string }> = [];

    for (let i = 0; i < slideFiles.length; i++) {
      const xml = await zip.files[slideFiles[i]].async('string');
      const texts = Array.from(xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)).map((m) =>
        m[1]
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .trim()
      );
      const body = texts.filter(Boolean).join(' ');
      const label = `Slide ${i + 1}`;
      slidesText.push(`[${label}]\n${body}`);
      sections.push({ label, excerpt: body.slice(0, 500) });
    }

    return {
      previewType: 'text',
      extractedText: slidesText.join('\n\n') || '[Empty PPTX presentation]',
      sections,
    };
  }

  if (ext === 'csv' || ext === 'xlsx') {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const sheetNames = workbook.SheetNames;
    const firstSheet = sheetNames[0] ? workbook.Sheets[sheetNames[0]] : undefined;
    const rows: string[][] = firstSheet
      ? (XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' }) as unknown[][]).map((row) =>
          row.map((cell) => String(cell ?? ''))
        )
      : [];

    const textBlocks: string[] = [];
    const sections: Array<{ label: string; excerpt: string }> = [];
    for (const sName of sheetNames) {
      const csv = XLSX.utils.sheet_to_csv(workbook.Sheets[sName]);
      textBlocks.push(`[Sheet: ${sName}]\n${csv}`);
      sections.push({ label: `Sheet: ${sName}`, excerpt: csv.slice(0, 600) });
    }

    return {
      previewType: 'table',
      extractedText: textBlocks.join('\n\n'),
      tablePreview: rows.slice(0, 120),
      sheetNames,
      sections,
    };
  }

  if (ext === 'pdf') {
    const extracted = extractPdfAsciiFallback(buffer);
    return {
      previewType: 'pdf',
      extractedText: extracted,
      sections: [{ label: 'PDF Document', excerpt: extracted.slice(0, 600) }],
    };
  }

  throw new Error('Unhandled file format');
}

export interface ColumnProfile {
  name: string;
  index: number;
  type: 'numeric' | 'categorical';
  nonEmptyCount: number;
  missingCount: number;
  uniqueCount: number;
  min?: number;
  max?: number;
  mean?: number;
  median?: number;
  stdDev?: number;
  sum?: number;
  topValues?: Array<{ value: string; count: number }>;
}

export interface DatasetAnalysisResult {
  rowCount: number;
  columnCount: number;
  duplicateRows: number;
  missingCells: number;
  headers: string[];
  previewRows: string[][];
  columns: ColumnProfile[];
}

export function analyzeTabularRows(rawRows: string[][]): DatasetAnalysisResult {
  if (rawRows.length === 0) {
    return {
      rowCount: 0,
      columnCount: 0,
      duplicateRows: 0,
      missingCells: 0,
      headers: [],
      previewRows: [],
      columns: [],
    };
  }

  const headers = rawRows[0].map((h, i) => h.trim() || `Column_${i + 1}`);
  const dataRows = rawRows.slice(1);
  const columnCount = headers.length;

  let duplicateRows = 0;
  const seenRowKeys = new Set<string>();
  for (const row of dataRows) {
    const key = row.slice(0, columnCount).map((c) => c.trim()).join('\u0001');
    if (seenRowKeys.has(key)) duplicateRows++;
    else seenRowKeys.add(key);
  }

  let missingCells = 0;
  const columns: ColumnProfile[] = [];

  for (let colIdx = 0; colIdx < columnCount; colIdx++) {
    const values = dataRows.map((r) => (r[colIdx] ?? '').trim());
    const nonEmpty = values.filter((v) => v !== '');
    const missingCount = values.length - nonEmpty.length;
    missingCells += missingCount;

    const numericValues = nonEmpty
      .map((v) => Number(v.replace(/,/g, '')))
      .filter((n) => Number.isFinite(n));

    const isNumeric = nonEmpty.length > 0 && numericValues.length >= Math.ceil(nonEmpty.length * 0.75);
    const uniqueCount = new Set(nonEmpty).size;

    if (isNumeric && numericValues.length > 0) {
      const sorted = [...numericValues].sort((a, b) => a - b);
      const sum = sorted.reduce((acc, v) => acc + v, 0);
      const mean = sum / sorted.length;
      const mid = Math.floor(sorted.length / 2);
      const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
      const variance = sorted.reduce((acc, v) => acc + (v - mean) ** 2, 0) / sorted.length;

      columns.push({
        name: headers[colIdx],
        index: colIdx,
        type: 'numeric',
        nonEmptyCount: nonEmpty.length,
        missingCount,
        uniqueCount,
        min: sorted[0],
        max: sorted[sorted.length - 1],
        mean: Number(mean.toFixed(4)),
        median: Number(median.toFixed(4)),
        stdDev: Number(Math.sqrt(variance).toFixed(4)),
        sum: Number(sum.toFixed(4)),
      });
    } else {
      const freq = new Map<string, number>();
      for (const v of nonEmpty) freq.set(v, (freq.get(v) || 0) + 1);
      const topValues = Array.from(freq.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([value, count]) => ({ value, count }));

      columns.push({
        name: headers[colIdx],
        index: colIdx,
        type: 'categorical',
        nonEmptyCount: nonEmpty.length,
        missingCount,
        uniqueCount,
        topValues,
      });
    }
  }

  return {
    rowCount: dataRows.length,
    columnCount,
    duplicateRows,
    missingCells,
    headers,
    previewRows: [headers, ...dataRows.slice(0, 100)],
    columns,
  };
}

export function cleanTabularRows(
  rawRows: string[][],
  options: {
    trimWhitespace?: boolean;
    dropEmptyRows?: boolean;
    deduplicate?: boolean;
    fillMissingNumericZero?: boolean;
  }
): string[][] {
  if (rawRows.length === 0) return [];
  const headers = rawRows[0].map((h) => (options.trimWhitespace ? h.trim() : h));
  let rows = rawRows.slice(1).map((r) =>
    headers.map((_, idx) => {
      const v = r[idx] ?? '';
      return options.trimWhitespace ? v.trim() : v;
    })
  );

  if (options.dropEmptyRows) {
    rows = rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  }

  if (options.deduplicate) {
    const seen = new Set<string>();
    rows = rows.filter((r) => {
      const key = r.join('\u0001');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  if (options.fillMissingNumericZero) {
    const profile = analyzeTabularRows([headers, ...rows]);
    const numericCols = new Set(profile.columns.filter((c) => c.type === 'numeric').map((c) => c.index));
    rows = rows.map((r) =>
      r.map((cell, idx) => (numericCols.has(idx) && cell.trim() === '' ? '0' : cell))
    );
  }

  return [headers, ...rows];
}

export function buildSpreadsheetBuffer(rows: string[][], format: 'csv' | 'xlsx'): Buffer {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  if (format === 'csv') {
    return Buffer.from(XLSX.utils.sheet_to_csv(sheet), 'utf8');
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, 'STRANGE11_Data');
  return Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
}

export function buildPdfReportBuffer(title: string, body: string): Buffer {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.setFontSize(16);
  doc.text(title.slice(0, 90), 40, 50);
  doc.setFontSize(9);
  doc.setTextColor(110);
  doc.text(`Generated by STRANGE 11 · ${new Date().toLocaleDateString()}`, 40, 68);
  doc.setTextColor(25);
  doc.setFontSize(11);
  const lines = doc.splitTextToSize(body, 515) as string[];
  let y = 96;
  for (const line of lines) {
    if (y > 780) {
      doc.addPage();
      y = 50;
    }
    doc.text(line, 40, y);
    y += 15;
  }
  return Buffer.from(doc.output('arraybuffer'));
}

export async function buildDocxReportBuffer(title: string, body: string): Promise<Buffer> {
  const paragraphs = body.split(/\r?\n/).map((line) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('# ')) {
      return new Paragraph({ text: trimmed.slice(2), heading: HeadingLevel.HEADING_1 });
    }
    if (trimmed.startsWith('## ')) {
      return new Paragraph({ text: trimmed.slice(3), heading: HeadingLevel.HEADING_2 });
    }
    return new Paragraph({
      children: [new TextRun(line)],
    });
  });

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: title, heading: HeadingLevel.TITLE }),
          new Paragraph({
            children: [new TextRun({ text: 'Generated by STRANGE 11 (STRANGE CREATION)', italics: true })],
          }),
          ...paragraphs,
        ],
      },
    ],
  });
  return Packer.toBuffer(doc);
}
