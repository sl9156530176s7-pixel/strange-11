import React, { useMemo, useRef, useState } from 'react';
import { BarChart3, Download, Sparkles, TrendingUp, Upload, Wand2 } from 'lucide-react';
import type { WorkspaceFile } from '../types/strange';
import { apiFetch, apiJson, downloadBlob } from '../utils/api';
import { MarkdownRenderer } from './MarkdownRenderer';

interface DataAnalysisViewProps {
  files: WorkspaceFile[];
  onFilesChange: (next: WorkspaceFile[]) => void;
}

function parseCsvRows(text: string): string[][] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 500)
    .map((line) => {
      const cols: string[] = [];
      let cur = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          inQuotes = !inQuotes;
        } else if (ch === ',' && !inQuotes) {
          cols.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
      cols.push(cur.trim());
      return cols;
    });
}

export const DataAnalysisView: React.FC<DataAnalysisViewProps> = ({
  files,
  onFilesChange,
}) => {
  const tabularFiles = useMemo(
    () =>
      files.filter(
        (f) =>
          f.previewType === 'table' ||
          f.name.toLowerCase().endsWith('.csv') ||
          f.name.toLowerCase().endsWith('.xlsx')
      ),
    [files]
  );

  const [selectedFileId, setSelectedFileId] = useState<string>(tabularFiles[0]?.id || '');
  const [pastedCsv, setPastedCsv] = useState('');
  const [question, setQuestion] = useState('');
  const [labelColIdx, setLabelColIdx] = useState(0);
  const [valueColIdx, setValueColIdx] = useState(1);
  const [chartType, setChartType] = useState<'bar' | 'line'>('bar');
  const [cleanNotice, setCleanNotice] = useState('');
  const [aiReport, setAiReport] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileRef = useRef<HTMLInputElement | null>(null);

  const selectedFile = useMemo(
    () => files.find((f) => f.id === selectedFileId) || null,
    [files, selectedFileId]
  );

  const rows = useMemo(() => {
    if (pastedCsv.trim()) return parseCsvRows(pastedCsv);
    if (selectedFile?.tablePreview && selectedFile.tablePreview.length > 0) {
      return selectedFile.tablePreview;
    }
    if (selectedFile?.extractedText) return parseCsvRows(selectedFile.extractedText);
    return [];
  }, [pastedCsv, selectedFile]);

  const headers = rows[0] || [];
  const dataRows = rows.slice(1);

  const numericStats = useMemo(() => {
    if (headers.length === 0 || dataRows.length === 0) return [];
    return headers
      .map((name, idx) => {
        const nums = dataRows
          .map((r) => Number(String(r[idx] ?? '').replace(/[,$%]/g, '')))
          .filter((n) => Number.isFinite(n));
        if (nums.length === 0) return null;
        const sum = nums.reduce((a, b) => a + b, 0);
        return {
          colIndex: idx,
          name,
          count: nums.length,
          min: Math.min(...nums),
          max: Math.max(...nums),
          mean: sum / nums.length,
          sum,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [headers, dataRows]);

  const chartSeries = useMemo(() => {
    if (dataRows.length === 0) return [];
    return dataRows.slice(0, 14).map((r, i) => {
      const rawVal = Number(String(r[valueColIdx] ?? '0').replace(/[,$%]/g, ''));
      return {
        label: String(r[labelColIdx] || `Row ${i + 1}`).slice(0, 16),
        value: Number.isFinite(rawVal) ? rawVal : 0,
      };
    });
  }, [dataRows, labelColIdx, valueColIdx]);

  const maxChartVal = Math.max(1, ...chartSeries.map((s) => Math.abs(s.value)));

  const handleUploadDataset = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read dataset'));
        reader.readAsDataURL(file);
      });
      const res = await apiJson<{ file: WorkspaceFile }>('/api/files/upload', {
        method: 'POST',
        body: JSON.stringify({
          name: file.name,
          mimeType: file.type || 'text/csv',
          base64Data,
          folder: 'Datasets',
        }),
      });
      onFilesChange([res.file, ...files]);
      setSelectedFileId(res.file.id);
      setPastedCsv('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dataset upload failed');
    } finally {
      e.target.value = '';
    }
  };

  const handleAiAnalyze = async () => {
    const csvPayload =
      pastedCsv.trim() ||
      rows.map((r) => r.join(',')).join('\n') ||
      selectedFile?.extractedText ||
      '';
    if (!csvPayload.trim()) {
      setError('Upload or paste a dataset first.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiJson<{ analysis: string }>('/api/data/analyze', {
        method: 'POST',
        body: JSON.stringify({
          csvText: csvPayload,
          question: question.trim() || 'Compute key statistics, trends, anomalies, and recommendations.',
        }),
      });
      setAiReport(res.analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Data analysis failed');
    } finally {
      setBusy(false);
    }
  };

  const applyCleaning = (mode: 'trim' | 'dedupe' | 'drop_empty' | 'normalize_headers') => {
    if (rows.length === 0) return;
    let nextRows = rows.map((r) => [...r]);
    if (mode === 'trim') {
      nextRows = nextRows.map((r) => r.map((cell) => cell.trim().replace(/\s+/g, ' ')));
      setCleanNotice('Trimmed extra whitespace across all cells.');
    } else if (mode === 'drop_empty') {
      nextRows = [
        nextRows[0],
        ...nextRows.slice(1).filter((r) => r.some((cell) => cell.trim() !== '')),
      ];
      setCleanNotice('Removed rows with entirely empty values.');
    } else if (mode === 'dedupe') {
      const seen = new Set<string>();
      const body: string[][] = [];
      for (const r of nextRows.slice(1)) {
        const key = JSON.stringify(r);
        if (!seen.has(key)) {
          seen.add(key);
          body.push(r);
        }
      }
      nextRows = [nextRows[0], ...body];
      setCleanNotice(`Deduplicated rows (${rows.length - nextRows.length} removed).`);
    } else if (mode === 'normalize_headers' && nextRows[0]) {
      nextRows[0] = nextRows[0].map((h, i) =>
        (h || `column_${i + 1}`)
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '')
      );
      setCleanNotice('Normalized header column names to snake_case.');
    }
    const serialized = nextRows
      .map((r) => r.map((c) => (c.includes(',') ? `"${c.replace(/"/g, '""')}"` : c)).join(','))
      .join('\n');
    setPastedCsv(serialized);
  };

  const handleExport = async (format: 'csv' | 'xlsx' | 'md' | 'pdf') => {
    try {
      const resp = await apiFetch('/api/files/generate-report', {
        method: 'POST',
        body: JSON.stringify({
          title: selectedFile?.name || 'dataset_analysis',
          format,
          rows,
          content:
            aiReport ||
            `# Data Analysis Report\n\nRows: ${dataRows.length} | Columns: ${headers.length}\n\n${rows
              .slice(0, 40)
              .map((r) => r.join(' | '))
              .join('\n')}`,
        }),
      });
      if (!resp.ok) throw new Error('Export failed');
      const blob = await resp.blob();
      downloadBlob(
        `strange11-data-analysis.${format}`,
        blob,
        resp.headers.get('Content-Type') || 'application/octet-stream'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed');
    }
  };

  return (
    <div className="flex h-full flex-col gap-5 p-6 overflow-y-auto">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800/80 pb-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
            Data Analysis Studio
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            CSV/XLSX inspection, descriptive numeric statistics, interactive SVG visualization, and AI trend analysis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select dataset file"
            value={selectedFileId}
            onChange={(e) => {
              setSelectedFileId(e.target.value);
              setPastedCsv('');
            }}
            className="max-w-[210px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] px-3 py-2 text-xs"
          >
            <option value="">Select workspace dataset...</option>
            {tabularFiles.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>

          <input
            ref={fileRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={handleUploadDataset}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload CSV / XLSX</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-400">
          {error}
        </div>
      )}

      {/* Paste CSV Box (when no file selected or custom data) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-4 space-y-2">
        <label className="block text-xs font-medium text-slate-500">
          Or paste CSV rows directly
        </label>
        <textarea
          rows={3}
          value={pastedCsv}
          onChange={(e) => setPastedCsv(e.target.value)}
          placeholder="Month,Revenue,Expenses&#10;Jan,12400,8200&#10;Feb,14900,8600&#10;Mar,17200,9100"
          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] p-2.5 font-mono text-xs focus:border-cyan-500 focus:outline-none"
        />
      </div>

      {rows.length > 0 && (
        <>
          {/* Exact Computed Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-4">
              <p className="text-[11px] text-slate-500">Rows</p>
              <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
                {dataRows.length}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-4">
              <p className="text-[11px] text-slate-500">Columns</p>
              <p className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
                {headers.length}
              </p>
            </div>
            {numericStats.slice(0, 2).map((st) => (
              <div
                key={st.colIndex}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-4"
              >
                <p className="truncate text-[11px] text-slate-500">
                  {st.name} (Mean / Max)
                </p>
                <p className="mt-1 font-mono text-lg font-semibold text-cyan-500 tabular-nums">
                  {st.mean.toFixed(1)} / {st.max}
                </p>
              </div>
            ))}
          </div>

          {/* Data Cleaning Tools */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                <Wand2 className="h-3.5 w-3.5 text-cyan-500" />
                <span>Data Cleaning:</span>
              </span>
              <button
                type="button"
                onClick={() => applyCleaning('trim')}
                className="rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 hover:border-cyan-500"
              >
                Trim Whitespace
              </button>
              <button
                type="button"
                onClick={() => applyCleaning('dedupe')}
                className="rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 hover:border-cyan-500"
              >
                Deduplicate Rows
              </button>
              <button
                type="button"
                onClick={() => applyCleaning('drop_empty')}
                className="rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 hover:border-cyan-500"
              >
                Drop Empty Rows
              </button>
              <button
                type="button"
                onClick={() => applyCleaning('normalize_headers')}
                className="rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 hover:border-cyan-500"
              >
                Normalize Headers
              </button>
            </div>
            {cleanNotice && <span className="text-[11px] text-cyan-500">{cleanNotice}</span>}
          </div>

          {/* Interactive SVG Chart */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {chartType === 'bar' ? (
                  <BarChart3 className="h-4 w-4 text-cyan-500" />
                ) : (
                  <TrendingUp className="h-4 w-4 text-cyan-500" />
                )}
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Visual Distribution
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setChartType('bar')}
                    className={`px-2.5 py-1 ${
                      chartType === 'bar'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Bar
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartType('line')}
                    className={`px-2.5 py-1 ${
                      chartType === 'line'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Line
                  </button>
                </div>
                <select
                  aria-label="Label Column"
                  value={labelColIdx}
                  onChange={(e) => setLabelColIdx(Number(e.target.value))}
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1"
                >
                  {headers.map((h, i) => (
                    <option key={h + i} value={i}>
                      X: {h || `Col ${i + 1}`}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Numeric Metric Column"
                  value={valueColIdx}
                  onChange={(e) => setValueColIdx(Number(e.target.value))}
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1"
                >
                  {headers.map((h, i) => (
                    <option key={h + i} value={i}>
                      Y: {h || `Col ${i + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {chartSeries.length > 0 && (
              <svg viewBox="0 0 640 210" className="w-full max-h-56">
                {chartType === 'bar' ? (
                  chartSeries.map((bar, idx) => {
                    const barW = Math.max(18, Math.floor(580 / chartSeries.length) - 8);
                    const x = 30 + idx * (barW + 8);
                    const h = Math.max(4, (Math.abs(bar.value) / maxChartVal) * 140);
                    const y = 165 - h;
                    return (
                      <g key={bar.label + idx}>
                        <rect
                          x={x}
                          y={y}
                          width={barW}
                          height={h}
                          rx="4"
                          fill="#22D3EE"
                          opacity="0.85"
                        />
                        <text
                          x={x + barW / 2}
                          y={y - 5}
                          textAnchor="middle"
                          fill="#94A3B8"
                          fontSize="10"
                        >
                          {bar.value}
                        </text>
                        <text
                          x={x + barW / 2}
                          y={185}
                          textAnchor="middle"
                          fill="#64748B"
                          fontSize="10"
                        >
                          {bar.label.slice(0, 8)}
                        </text>
                      </g>
                    );
                  })
                ) : (
                  <>
                    <polyline
                      fill="none"
                      stroke="#22D3EE"
                      strokeWidth="2.5"
                      points={chartSeries
                        .map((pt, idx) => {
                          const step = chartSeries.length > 1 ? 560 / (chartSeries.length - 1) : 0;
                          const x = 40 + idx * step;
                          const y = 165 - (Math.abs(pt.value) / maxChartVal) * 138;
                          return `${x},${y}`;
                        })
                        .join(' ')}
                    />
                    {chartSeries.map((pt, idx) => {
                      const step = chartSeries.length > 1 ? 560 / (chartSeries.length - 1) : 0;
                      const x = 40 + idx * step;
                      const y = 165 - (Math.abs(pt.value) / maxChartVal) * 138;
                      return (
                        <g key={pt.label + idx}>
                          <circle cx={x} cy={y} r="4" fill="#3B82F6" stroke="#22D3EE" strokeWidth="1.5" />
                          <text x={x} y={y - 8} textAnchor="middle" fill="#94A3B8" fontSize="10">
                            {pt.value}
                          </text>
                          <text x={x} y={185} textAnchor="middle" fill="#64748B" fontSize="10">
                            {pt.label.slice(0, 8)}
                          </text>
                        </g>
                      );
                    })}
                  </>
                )}
              </svg>
            )}
          </div>
        </>
      )}

      {/* AI Analysis Query + Report */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask STRANGE 11 to detect trends, outliers, forecasts, or correlations..."
            className="flex-1 min-w-[220px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] px-3 py-2 text-xs focus:border-cyan-500 focus:outline-none"
          />
          <button
            type="button"
            disabled={busy || rows.length === 0}
            onClick={handleAiAnalyze}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40 whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{busy ? 'Analyzing...' : 'Run AI Analysis'}</span>
          </button>
          {rows.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => handleExport('xlsx')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>XLSX</span>
              </button>
              <button
                type="button"
                onClick={() => handleExport('csv')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handleExport('pdf')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>PDF</span>
              </button>
            </>
          )}
        </div>

        {aiReport && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#050912] p-4">
            <MarkdownRenderer content={aiReport} />
          </div>
        )}
      </div>
    </div>
  );
};
