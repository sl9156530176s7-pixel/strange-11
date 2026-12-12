import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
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
  '.sql',
  '.xml',
  '.yaml',
  '.yml',
  '.log',
]);

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

export async function parseUploadedFile(
  fileName: string,
  mimeType: string,
  buffer: Buffer
): Promise<ParsedUploadResult> {
  const lower = fileName.toLowerCase();
  const ext = lower.includes('.') ? lower.slice(lower.lastIndexOf('.')) : '';

  if (
    ext === '.pptx' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ) {
    try {
      const zip = await JSZip.loadAsync(buffer);
      const slideNames = Object.keys(zip.files)
        .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
        .sort((a, b) => {
          const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
          const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
          return na - nb;
        });

      const slideBlocks: string[] = [];
      for (const sName of slideNames.slice(0, 100)) {
        const xml = await zip.files[sName].async('text');
        const runs = Array.from(xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g))
          .map((m) => decodeXmlEntities(m[1]).trim())
          .filter(Boolean);
        const slideNum = sName.match(/slide(\d+)\.xml/i)?.[1] || '?';
        slideBlocks.push(`=== Slide ${slideNum} ===\n${runs.join(' ')}`);
      }
      return {
        previewType: 'text',
        extractedText:
          slideBlocks.join('\n\n').slice(0, 120000) ||
          'PPTX presentation uploaded (no slide text found).',
      };
    } catch {
      return {
        previewType: 'binary',
        extractedText: 'PPTX presentation uploaded (could not extract slide XML).',
      };
    }
  }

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

  if (
    ext === '.xlsx' ||
    ext === '.xls' ||
    ext === '.csv' ||
    mimeType.includes('spreadsheet') ||
    mimeType === 'text/csv'
  ) {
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

export function buildPdfBuffer(title: string, markdownText: string): Buffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  let y = 54;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  const titleLines = doc.splitTextToSize(title || 'STRANGE 11 V3 Report', maxWidth) as string[];
  for (const line of titleLines) {
    doc.text(line, margin, y);
    y += 20;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(110, 120, 135);
  doc.text(`Generated by STRANGE 11 V3 · STRANGE CREATION · ${new Date().toISOString().slice(0, 10)}`, margin, y);
  y += 20;

  doc.setTextColor(25, 30, 40);
  doc.setFontSize(10.5);

  const rawLines = (markdownText || '').replace(/\r\n/g, '\n').split('\n');
  for (const rawLine of rawLines) {
    const clean = rawLine.replace(/^#{1,6}\s+/, '').replace(/\*\*(.*?)\*\*/g, '$1');
    const isHeading = /^#{1,6}\s+/.test(rawLine);
    if (isHeading) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
    }
    const wrapped = (clean.trim() ? doc.splitTextToSize(clean, maxWidth) : ['']) as string[];
    for (const wLine of wrapped) {
      if (y > pageHeight - 48) {
        doc.addPage();
        y = 48;
      }
      if (wLine) doc.text(wLine, margin, y);
      y += isHeading ? 17 : 14;
    }
    if (isHeading) y += 3;
  }

  return Buffer.from(doc.output('arraybuffer'));
}

export async function buildDocxBuffer(title: string, markdownText: string): Promise<Buffer> {
  const children: Paragraph[] = [
    new Paragraph({
      text: title || 'STRANGE 11 V3 Report',
      heading: HeadingLevel.TITLE,
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Generated by STRANGE 11 V3 · STRANGE CREATION · ${new Date().toISOString().slice(0, 10)}`,
          italics: true,
          size: 18,
          color: '64748B',
        }),
      ],
    }),
  ];

  const lines = (markdownText || '').replace(/\r\n/g, '\n').split('\n');
  for (const raw of lines) {
    if (/^###\s+/.test(raw)) {
      children.push(
        new Paragraph({
          text: raw.replace(/^###\s+/, ''),
          heading: HeadingLevel.HEADING_3,
        })
      );
    } else if (/^##\s+/.test(raw)) {
      children.push(
        new Paragraph({
          text: raw.replace(/^##\s+/, ''),
          heading: HeadingLevel.HEADING_2,
        })
      );
    } else if (/^#\s+/.test(raw)) {
      children.push(
        new Paragraph({
          text: raw.replace(/^#\s+/, ''),
          heading: HeadingLevel.HEADING_1,
        })
      );
    } else {
      const clean = raw.replace(/\*\*(.*?)\*\*/g, '$1');
      children.push(new Paragraph({ text: clean }));
    }
  }

  const doc = new Document({
    creator: 'STRANGE 11 V3 — STRANGE CREATION',
    title: title || 'STRANGE 11 V3 Document',
    sections: [{ children }],
  });
  return Packer.toBuffer(doc);
}

