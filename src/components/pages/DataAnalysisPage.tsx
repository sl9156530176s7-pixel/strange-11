import React, { useEffect, useRef, useState } from 'react';
import { BarChart3, Download, Sparkles, Upload } from 'lucide-react';
import { DatasetAnalysis, WorkspaceFile } from '../../types/platform.ts';
import { apiDownloadBlob, apiFetch, fileToBase64 } from '../../services/apiClient.ts';
import { MarkdownRenderer } from '../MarkdownRenderer.tsx';

export const DataAnalysisPage: React.FC = () => {
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [selectedFileId, setSelectedFileId] = useState<string>('');
  const [filename, setFilename] = useState('');
  const [rawRows, setRawRows] = useState<string[][]>([]);
  const [analysis, setAnalysis] = useState<DatasetAnalysis | null>(null);
  const [trimWhitespace, setTrimWhitespace] = useState(true);
  const [dropEmptyRows, setDropEmptyRows] = useState(true);
  const [deduplicate, setDeduplicate] = useState(false);
  const [fillZero, setFillZero] = useState(false);
  const [chartColIdx, setChartColIdx] = useState<number>(0);
  const [labelColIdx, setLabelColIdx] = useState<number>(0);
  const [question, setQuestion] = useState('');
  const [aiExplanation, setAiExplanation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const uploadRef = useRef<HTMLInputElement | null>(null);

  const loadTabularFiles = async () => {
    const res = await apiFetch<{ files: WorkspaceFile[] }>('/api/files');
    const tabular = res.files.filter((f) => f.previewType === 'table');
    setFiles(tabular);
    if (!selectedFileId && tabular[0]) {
      void analyzeStoredFile(tabular[0].id);
    }
  };

  useEffect(() => {
    void loadTabularFiles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const analyzeStoredFile = async (fid: string) => {
    setSelectedFileId(fid);
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ filename: string; analysis: DatasetAnalysis; totalRowsRaw: string[][] }>(
        '/api/data/analyze',
        {
          method: 'POST',
          body: JSON.stringify({ fileId: fid }),
        }
      );
      setFilename(res.filename);
      setAnalysis(res.analysis);
      setRawRows(res.totalRowsRaw);
      const firstNum = res.analysis.columns.find((c) => c.type === 'numeric');
      if (firstNum) setChartColIdx(firstNum.index);
      const firstCat = res.analysis.columns.find((c) => c.type === 'categorical');
      if (firstCat) setLabelColIdx(firstCat.index);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dataset load failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadCsvXlsx = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const base64Data = await fileToBase64(file);
      const res = await apiFetch<{ file: WorkspaceFile }>('/api/files/upload', {
        method: 'POST',
        body: JSON.stringify({
          filename: file.name,
          mimeType: file.type || 'text/csv',
          base64Data,
        }),
      });
      setFiles((prev) => [res.file, ...prev]);
      await analyzeStoredFile(res.file.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleApplyCleaning = async () => {
    if (rawRows.length === 0) return;
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ cleanedRows: string[][]; analysis: DatasetAnalysis }>(
        '/api/data/clean',
        {
          method: 'POST',
          body: JSON.stringify({
            rows: rawRows,
            options: {
              trimWhitespace,
              dropEmptyRows,
              deduplicate,
              fillMissingNumericZero: fillZero,
            },
          }),
        }
      );
      setRawRows(res.cleanedRows);
      setAnalysis(res.analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cleaning failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadCleaned = async (format: 'csv' | 'xlsx') => {
    if (rawRows.length === 0) return;
    await apiDownloadBlob(
      '/api/data/clean',
      {
        method: 'POST',
        body: JSON.stringify({
          rows: rawRows,
          options: {
            trimWhitespace,
            dropEmptyRows,
            deduplicate,
            fillMissingNumericZero: fillZero,
          },
          exportFormat: format,
        }),
      },
      `cleaned-dataset.${format}`
    );
  };

  const handleExplainData = async () => {
    if (!analysis) return;
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ text: string }>('/api/data/explain', {
        method: 'POST',
        body: JSON.stringify({ filename, analysis, question }),
      });
      setAiExplanation(res.text);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI explanation failed.');
    } finally {
      setBusy(false);
    }
  };

  const chartSeries = (() => {
    if (!analysis || analysis.previewRows.length < 2) return [];
    return analysis.previewRows
      .slice(1, 16)
      .map((row, idx) => ({
        label: (row[labelColIdx] || `Row ${idx + 1}`).slice(0, 14),
        value: Number(String(row[chartColIdx] ?? '').replace(/,/g, '')),
      }))
      .filter((p) => Number.isFinite(p.value));
  })();

  const maxChartValue = chartSeries.reduce((m, p) => Math.max(m, Math.abs(p.value)), 1);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Data Analysis Studio
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Upload CSV or Excel datasets for deterministic statistics, interactive cleaning, charts, and data-grounded AI interpretation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedFileId}
            onChange={(e) => {
              if (e.target.value) void analyzeStoredFile(e.target.value);
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111E] px-3 py-2 text-xs"
          >
            <option value="">Select dataset...</option>
            {files.map((f) => (
              <option key={f.id} value={f.id}>
                {f.originalName}
              </option>
            ))}
          </select>

          <input
            ref={uploadRef}
            type="file"
            accept=".csv,.xlsx"
            onChange={(e) => void handleUploadCsvXlsx(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => uploadRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload CSV / XLSX</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">
          {error}
        </div>
      )}

      {!analysis ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-12 text-center text-sm text-slate-500">
          Upload a `.csv` or `.xlsx` spreadsheet to inspect statistics, clean anomalies, and plot charts.
        </div>
      ) : (
        <>
          {/* Computed Dataset KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Rows', value: analysis.rowCount },
              { label: 'Columns', value: analysis.columnCount },
              { label: 'Missing Cells', value: analysis.missingCells },
              { label: 'Duplicate Rows', value: analysis.duplicateRows },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-4"
              >
                <div className="text-xs text-slate-500">{kpi.label}</div>
                <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {kpi.value}
                </div>
              </div>
            ))}
          </div>

          {/* Data Cleaning Toolbar */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={trimWhitespace}
                  onChange={(e) => setTrimWhitespace(e.target.checked)}
                />
                <span>Trim Whitespace</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dropEmptyRows}
                  onChange={(e) => setDropEmptyRows(e.target.checked)}
                />
                <span>Drop Empty Rows</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deduplicate}
                  onChange={(e) => setDeduplicate(e.target.checked)}
                />
                <span>Remove Duplicates</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fillZero}
                  onChange={(e) => setFillZero(e.target.checked)}
                />
                <span>Fill Missing Numeric = 0</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleApplyCleaning()}
                disabled={busy}
                className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
              >
                Clean Dataset
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadCleaned('csv')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadCleaned('xlsx')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>XLSX</span>
              </button>
            </div>
          </div>

          {/* Chart Visualizer */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <BarChart3 className="w-4 h-4 text-sky-400" />
                <span>Column Visualization (First 15 Rows)</span>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <select
                  value={labelColIdx}
                  onChange={(e) => setLabelColIdx(Number(e.target.value))}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-2.5 py-1.5"
                >
                  {analysis.columns.map((c) => (
                    <option key={c.index} value={c.index}>
                      Label: {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={chartColIdx}
                  onChange={(e) => setChartColIdx(Number(e.target.value))}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-2.5 py-1.5"
                >
                  {analysis.columns.map((c) => (
                    <option key={c.index} value={c.index}>
                      Value: {c.name} ({c.type})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {chartSeries.length === 0 ? (
              <div className="text-xs text-slate-500 py-8 text-center">
                Select a numeric column under "Value" to plot real chart bars.
              </div>
            ) : (
              <div className="space-y-2">
                {chartSeries.map((pt, i) => {
                  const pct = Math.max(2, Math.round((Math.abs(pt.value) / maxChartValue) * 100));
                  return (
                    <div key={i} className="grid grid-cols-12 items-center gap-3 text-xs">
                      <div className="col-span-3 truncate text-slate-600 dark:text-slate-300">
                        {pt.label}
                      </div>
                      <div className="col-span-7 h-5 rounded bg-slate-100 dark:bg-[#05070B] overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-blue-600 to-sky-400 rounded"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="col-span-2 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {pt.value}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Column Stats Table */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-white">
              Computed Column Statistics
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="bg-slate-100 dark:bg-[#080C16] text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Column</th>
                    <th className="px-4 py-2.5">Type</th>
                    <th className="px-4 py-2.5">Non-Empty</th>
                    <th className="px-4 py-2.5">Missing</th>
                    <th className="px-4 py-2.5">Min / Max</th>
                    <th className="px-4 py-2.5">Mean / Median</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {analysis.columns.map((c) => (
                    <tr key={c.index}>
                      <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">{c.name}</td>
                      <td className="px-4 py-2.5">{c.type}</td>
                      <td className="px-4 py-2.5">{c.nonEmptyCount}</td>
                      <td className="px-4 py-2.5">{c.missingCount}</td>
                      <td className="px-4 py-2.5 font-mono">
                        {c.type === 'numeric' ? `${c.min} / ${c.max}` : `${c.uniqueCount} unique`}
                      </td>
                      <td className="px-4 py-2.5 font-mono">
                        {c.type === 'numeric' ? `${c.mean} / ${c.median}` : c.topValues?.[0]?.value || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* AI Trend Explanation */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              AI Statistical Interpretation
            </h3>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask a trend or anomaly question grounded in these computed statistics..."
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#05070B] px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={() => void handleExplainData()}
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{busy ? 'Analyzing...' : 'Explain Trends'}</span>
              </button>
            </div>
            {aiExplanation && <MarkdownRenderer content={aiExplanation} />}
          </div>
        </>
      )}
    </div>
  );
};
