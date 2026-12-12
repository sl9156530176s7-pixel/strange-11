import React, { useState } from 'react';
import {
  BookOpen,
  Calculator,
  Calendar,
  CheckSquare,
  CloudSun,
  Download,
  FileText,
  GraduationCap,
  Languages,
  Mail,
  Plus,
  Presentation,
  Trash2,
} from 'lucide-react';
import type {
  LanguageCode,
  NoteItem,
  ReminderItem,
  TodoItem,
} from '../types/strange';
import { apiFetch, apiJson, downloadBlob } from '../utils/api';
import { ConfirmDialog } from './ConfirmDialog';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ToolsHubViewProps {
  language: LanguageCode;
  notes: NoteItem[];
  todos: TodoItem[];
  reminders: ReminderItem[];
  onNotesChange: (next: NoteItem[]) => void;
  onTodosChange: (next: TodoItem[]) => void;
  onRemindersChange: (next: ReminderItem[]) => void;
}

type ToolSubTab =
  | 'notes'
  | 'todos'
  | 'reminders'
  | 'calc'
  | 'weather'
  | 'translate'
  | 'workspace';

// Safe recursive-descent math expression evaluator (no eval/Function)
function evaluateMathExpression(expr: string): number {
  const cleaned = expr.replace(/\s+/g, '');
  if (!cleaned) throw new Error('Empty expression');
  let pos = 0;

  const peek = () => cleaned[pos];
  const consume = () => cleaned[pos++];

  const parseNumber = (): number => {
    const start = pos;
    if (peek() === '+' || peek() === '-') pos++;
    while (pos < cleaned.length && /[0-9.]/.test(cleaned[pos])) pos++;
    const numStr = cleaned.slice(start, pos);
    const val = Number(numStr);
    if (!Number.isFinite(val)) throw new Error('Invalid number');
    return val;
  };

  const parseFactor = (): number => {
    if (peek() === '(') {
      consume();
      const val = parseExpr();
      if (consume() !== ')') throw new Error('Unmatched parenthesis');
      return val;
    }
    const fnMatch = cleaned.slice(pos).match(/^(sqrt|sin|cos|tan|log|abs)\(/);
    if (fnMatch) {
      const fn = fnMatch[1];
      pos += fn.length + 1;
      const arg = parseExpr();
      if (consume() !== ')') throw new Error('Unmatched parenthesis');
      if (fn === 'sqrt') return Math.sqrt(arg);
      if (fn === 'sin') return Math.sin(arg);
      if (fn === 'cos') return Math.cos(arg);
      if (fn === 'tan') return Math.tan(arg);
      if (fn === 'log') return Math.log10(arg);
      return Math.abs(arg);
    }
    return parseNumber();
  };

  const parsePower = (): number => {
    let left = parseFactor();
    while (peek() === '^') {
      consume();
      left = Math.pow(left, parseFactor());
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = consume();
      const right = parsePower();
      if (op === '*') left *= right;
      else if (op === '/') {
        if (right === 0) throw new Error('Division by zero');
        left /= right;
      } else {
        left %= right;
      }
    }
    return left;
  };

  const parseExpr = (): number => {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const result = parseExpr();
  if (pos < cleaned.length) throw new Error('Unexpected character in expression');
  return result;
}

const UNIT_GROUPS: Record<
  string,
  { units: Record<string, number>; isTemp?: boolean }
> = {
  Length: {
    units: { Meter: 1, Kilometer: 1000, Centimeter: 0.01, Mile: 1609.344, Foot: 0.3048, Inch: 0.0254 },
  },
  Mass: {
    units: { Kilogram: 1, Gram: 0.001, Pound: 0.45359237, Ounce: 0.0283495, MetricTon: 1000 },
  },
  Data: {
    units: { Byte: 1, Kilobyte: 1024, Megabyte: 1048576, Gigabyte: 1073741824, Terabyte: 1099511627776 },
  },
  Time: {
    units: { Second: 1, Minute: 60, Hour: 3600, Day: 86400 },
  },
  Temperature: {
    isTemp: true,
    units: { Celsius: 1, Fahrenheit: 1, Kelvin: 1 },
  },
};

export const ToolsHubView: React.FC<ToolsHubViewProps> = ({
  language,
  notes,
  todos,
  reminders,
  onNotesChange,
  onTodosChange,
  onRemindersChange,
}) => {
  const [subTab, setSubTab] = useState<ToolSubTab>('notes');

  // Notes state
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [deleteNoteTarget, setDeleteNoteTarget] = useState<NoteItem | null>(null);

  // Todos state
  const [todoTitle, setTodoTitle] = useState('');
  const [todoPriority, setTodoPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [todoDue, setTodoDue] = useState('');

  // Reminders state
  const [remTitle, setRemTitle] = useState('');
  const [remDateTime, setRemDateTime] = useState('');
  const [remNotes, setRemNotes] = useState('');

  // Calculator & Unit Converter
  const [calcExpr, setCalcExpr] = useState('(42 * 18) + sqrt(144)');
  const [calcResult, setCalcResult] = useState<string>('768');
  const [calcError, setCalcError] = useState<string | null>(null);
  const [unitGroup, setUnitGroup] = useState('Length');
  const [unitVal, setUnitVal] = useState('10');
  const [unitFrom, setUnitFrom] = useState('Kilometer');
  const [unitTo, setUnitTo] = useState('Mile');

  // Weather
  const [city, setCity] = useState('Mumbai');
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherData, setWeatherData] = useState<{
    location: string;
    weather: {
      current?: {
        temperature_2m: number;
        apparent_temperature: number;
        relative_humidity_2m: number;
        wind_speed_10m: number;
      };
      daily?: {
        time: string[];
        temperature_2m_max: number[];
        temperature_2m_min: number[];
      };
    };
  } | null>(null);
  const [weatherErr, setWeatherErr] = useState<string | null>(null);

  // Translate & Dictionary
  const [transText, setTransText] = useState('');
  const [transTarget, setTransTarget] = useState('Hindi');
  const [dictTerm, setDictTerm] = useState('');
  const [transOutput, setTransOutput] = useState('');
  const [transBusy, setTransBusy] = useState(false);

  // AI Workspace Generators (Study / Quiz / Summarize / Email / Document / Presentation)
  const [genKind, setGenKind] = useState<
    'study' | 'quiz' | 'summarize' | 'email' | 'document' | 'presentation'
  >('email');
  const [genFieldA, setGenFieldA] = useState('');
  const [genFieldB, setGenFieldB] = useState('');
  const [genFieldC, setGenFieldC] = useState('');
  const [genOutput, setGenOutput] = useState('');
  const [genBusy, setGenBusy] = useState(false);

  const handleSaveNote = () => {
    if (!noteTitle.trim() && !noteContent.trim()) return;
    if (editingNoteId) {
      onNotesChange(
        notes.map((n) =>
          n.id === editingNoteId
            ? {
                ...n,
                title: noteTitle.trim() || 'Untitled Note',
                content: noteContent,
                updatedAt: new Date().toISOString(),
              }
            : n
        )
      );
      setEditingNoteId(null);
    } else {
      onNotesChange([
        {
          id: `note_${Date.now()}`,
          title: noteTitle.trim() || 'Untitled Note',
          content: noteContent,
          tags: [],
          updatedAt: new Date().toISOString(),
        },
        ...notes,
      ]);
    }
    setNoteTitle('');
    setNoteContent('');
  };

  const handleAddTodo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!todoTitle.trim()) return;
    onTodosChange([
      {
        id: `todo_${Date.now()}`,
        title: todoTitle.trim(),
        priority: todoPriority,
        dueDate: todoDue || undefined,
        completed: false,
        createdAt: new Date().toISOString(),
      },
      ...todos,
    ]);
    setTodoTitle('');
    setTodoDue('');
  };

  const handleAddReminder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim() || !remDateTime) return;
    onRemindersChange([
      {
        id: `rem_${Date.now()}`,
        title: remTitle.trim(),
        datetime: remDateTime,
        notes: remNotes.trim() || undefined,
        notified: false,
      },
      ...reminders,
    ]);
    setRemTitle('');
    setRemDateTime('');
    setRemNotes('');
  };

  const exportCalendarIcs = (rem: ReminderItem) => {
    const dt = new Date(rem.datetime)
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}Z$/, 'Z');
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//STRANGE CREATION//STRANGE 11//EN',
      'BEGIN:VEVENT',
      `UID:${rem.id}@strange11`,
      `DTSTAMP:${dt}`,
      `DTSTART:${dt}`,
      `SUMMARY:${rem.title}`,
      `DESCRIPTION:${rem.notes || 'Scheduled via STRANGE 11'}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    downloadBlob(`${rem.title.replace(/\s+/g, '_')}.ics`, ics, 'text/calendar');
  };

  const computeUnits = (): string => {
    const n = Number(unitVal);
    if (!Number.isFinite(n)) return '—';
    const grp = UNIT_GROUPS[unitGroup];
    if (!grp) return '—';
    if (grp.isTemp) {
      let celsius = n;
      if (unitFrom === 'Fahrenheit') celsius = (n - 32) * (5 / 9);
      else if (unitFrom === 'Kelvin') celsius = n - 273.15;
      if (unitTo === 'Celsius') return `${celsius.toFixed(2)} °C`;
      if (unitTo === 'Fahrenheit') return `${(celsius * (9 / 5) + 32).toFixed(2)} °F`;
      return `${(celsius + 273.15).toFixed(2)} K`;
    }
    const base = n * (grp.units[unitFrom] || 1);
    const out = base / (grp.units[unitTo] || 1);
    return `${out.toLocaleString(undefined, { maximumFractionDigits: 6 })} ${unitTo}`;
  };

  const handleWeatherLookup = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!city.trim()) return;
    setWeatherLoading(true);
    setWeatherErr(null);
    try {
      const res = await apiJson<typeof weatherData>(
        `/api/tools/weather?city=${encodeURIComponent(city.trim())}`
      );
      setWeatherData(res);
    } catch (err) {
      setWeatherErr(err instanceof Error ? err.message : 'Weather lookup failed');
    } finally {
      setWeatherLoading(false);
    }
  };

  const runTranslatorOrDict = async (mode: 'translate' | 'dictionary') => {
    setTransBusy(true);
    try {
      const res = await apiJson<{ output: string }>('/api/ai/tool-run', {
        method: 'POST',
        body: JSON.stringify({
          tool: mode,
          payload:
            mode === 'translate'
              ? { text: transText, targetLanguage: transTarget }
              : { term: dictTerm, language },
        }),
      });
      setTransOutput(res.output);
    } catch (err) {
      setTransOutput(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setTransBusy(false);
    }
  };

  const runWorkspaceGenerator = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenBusy(true);
    try {
      const payloadMap: Record<typeof genKind, Record<string, string>> = {
        study: { topic: genFieldA, level: genFieldB || 'Intermediate', language },
        quiz: {
          topic: genFieldA,
          difficulty: genFieldB || 'Mixed',
          count: genFieldC || '6',
          language,
        },
        summarize: {
          text: genFieldB || genFieldA,
          style: genFieldA || 'Executive Bullets',
          language,
        },
        email: { recipient: genFieldA, purpose: genFieldB, points: genFieldC, language },
        document: { title: genFieldA, instructions: genFieldB },
        presentation: {
          topic: genFieldA,
          audience: genFieldB || 'Executive Team',
          slideCount: genFieldC || '8',
        },
      };
      const res = await apiJson<{ output: string }>('/api/ai/tool-run', {
        method: 'POST',
        body: JSON.stringify({ tool: genKind, payload: payloadMap[genKind] }),
      });
      setGenOutput(res.output);
    } catch (err) {
      setGenOutput(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      setGenBusy(false);
    }
  };

  const handleExportToolReport = async (format: 'md' | 'pdf' | 'docx') => {
    if (!genOutput) return;
    if (format === 'md') {
      downloadBlob(
        `strange11-${genKind}-${Date.now()}.md`,
        genOutput,
        'text/markdown; charset=utf-8'
      );
      return;
    }
    try {
      const resp = await apiFetch('/api/files/generate-report', {
        method: 'POST',
        body: JSON.stringify({
          title: `STRANGE 11 ${genKind.toUpperCase()}`,
          format,
          content: genOutput,
        }),
      });
      if (!resp.ok) throw new Error('Export failed');
      const blob = await resp.blob();
      downloadBlob(
        `strange11-${genKind}-${Date.now()}.${format}`,
        blob,
        resp.headers.get('Content-Type') || 'application/octet-stream'
      );
    } catch (err) {
      setGenOutput((prev) => `${prev}\n\n> Export error: ${err instanceof Error ? err.message : 'Failed'}`);
    }
  };

  const subTabs: Array<{ id: ToolSubTab; label: string; icon: React.ReactNode }> = [
    { id: 'notes', label: 'Notes', icon: <FileText className="h-3.5 w-3.5" /> },
    { id: 'todos', label: 'To-Do Tasks', icon: <CheckSquare className="h-3.5 w-3.5" /> },
    { id: 'reminders', label: 'Calendar & Reminders', icon: <Calendar className="h-3.5 w-3.5" /> },
    { id: 'calc', label: 'Calculator & Units', icon: <Calculator className="h-3.5 w-3.5" /> },
    { id: 'weather', label: 'Weather', icon: <CloudSun className="h-3.5 w-3.5" /> },
    { id: 'translate', label: 'Translate & Dictionary', icon: <Languages className="h-3.5 w-3.5" /> },
    { id: 'workspace', label: 'Study, Email & Docs', icon: <Presentation className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="flex h-full flex-col gap-5 p-6 overflow-y-auto">
      <div className="border-b border-slate-200 dark:border-slate-800/80 pb-4">
        <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
          Smart Assistant & Computer Workspace
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Integrated productivity tools, real-time weather, multilingual translation, and document builders.
        </p>
      </div>

      {/* Tool Selector Strip */}
      <div className="flex flex-wrap items-center gap-1.5">
        {subTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === t.id
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* NOTES MANAGER */}
      {subTab === 'notes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-4 space-y-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              {editingNoteId ? 'Edit Note' : 'New Note'}
            </h3>
            <input
              type="text"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Note title..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
            <textarea
              rows={8}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Write Markdown notes..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSaveNote}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{editingNoteId ? 'Update Note' : 'Save Note'}</span>
              </button>
              {editingNoteId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingNoteId(null);
                    setNoteTitle('');
                    setNoteContent('');
                  }}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 space-y-3">
            {notes.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-8 text-center text-sm text-slate-500">
                No notes yet. Create one manually or ask STRANGE 11 in chat to save notes for you.
              </div>
            ) : (
              notes.map((n) => (
                <div
                  key={n.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        {n.title}
                      </h4>
                      <p className="text-xs text-slate-500 tabular-nums">
                        Updated {new Date(n.updatedAt).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          downloadBlob(`${n.title.replace(/\s+/g, '_')}.md`, `# ${n.title}\n\n${n.content}`, 'text/markdown')
                        }
                        className="text-xs text-blue-600 dark:text-cyan-400 hover:underline"
                      >
                        Export
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNoteId(n.id);
                          setNoteTitle(n.title);
                          setNoteContent(n.content);
                        }}
                        className="text-xs text-slate-600 dark:text-slate-300 hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteNoteTarget(n)}
                        aria-label="Delete note"
                        className="text-slate-400 hover:text-red-500"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 border-t border-slate-100 dark:border-slate-800/70 pt-3">
                    <MarkdownRenderer content={n.content} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TO-DO MANAGER */}
      {subTab === 'todos' && (
        <div className="space-y-4 max-w-3xl">
          <form onSubmit={handleAddTodo} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={todoTitle}
              onChange={(e) => setTodoTitle(e.target.value)}
              placeholder="Add project task or to-do..."
              className="flex-1 min-w-[200px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
            <select
              value={todoPriority}
              onChange={(e) => setTodoPriority(e.target.value as 'low' | 'medium' | 'high')}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] px-3 py-2 text-xs text-slate-700 dark:text-slate-200"
            >
              <option value="low">Low priority</option>
              <option value="medium">Medium priority</option>
              <option value="high">High priority</option>
            </select>
            <input
              type="date"
              value={todoDue}
              onChange={(e) => setTodoDue(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] px-3 py-2 text-xs text-slate-700 dark:text-slate-200"
            />
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
            >
              Add Task
            </button>
          </form>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A]">
            {todos.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-500">No tasks queued.</p>
            ) : (
              todos.map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <label className="flex items-center gap-3 cursor-pointer min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={t.completed}
                      onChange={() =>
                        onTodosChange(
                          todos.map((x) => (x.id === t.id ? { ...x, completed: !x.completed } : x))
                        )
                      }
                      className="h-4 w-4 rounded accent-blue-600"
                    />
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-medium ${
                          t.completed
                            ? 'line-through text-slate-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {t.title}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        Priority: {t.priority}
                        {t.dueDate ? ` · Due ${t.dueDate}` : ''}
                      </p>
                    </div>
                  </label>
                  <button
                    type="button"
                    onClick={() => onTodosChange(todos.filter((x) => x.id !== t.id))}
                    aria-label="Delete task"
                    className="text-slate-400 hover:text-red-500"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* REMINDERS & CALENDAR */}
      {subTab === 'reminders' && (
        <div className="space-y-4 max-w-3xl">
          <form onSubmit={handleAddReminder} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={remTitle}
              onChange={(e) => setRemTitle(e.target.value)}
              placeholder="Reminder / Event title..."
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
            <input
              type="datetime-local"
              value={remDateTime}
              onChange={(e) => setRemDateTime(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] px-3 py-2 text-xs text-slate-700 dark:text-slate-200"
            />
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
            >
              Schedule Reminder
            </button>
          </form>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A]">
            {reminders.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-500">
                No scheduled reminders. Export any reminder as an .ICS calendar invite.
              </p>
            ) : (
              reminders.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {r.title}
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {new Date(r.datetime).toLocaleString()}
                      {r.notes ? ` · ${r.notes}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => exportCalendarIcs(r)}
                      className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-cyan-400 hover:underline"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>.ICS</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemindersChange(reminders.filter((x) => x.id !== r.id))}
                      aria-label="Delete reminder"
                      className="text-slate-400 hover:text-red-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* CALCULATOR & UNIT CONVERTER */}
      {subTab === 'calc' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-4xl">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-5 space-y-3">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Scientific Calculator
            </h3>
            <p className="text-xs text-slate-500">
              Supports +, -, *, /, ^, %, parentheses, sqrt(), sin(), cos(), tan(), log(), abs().
            </p>
            <input
              type="text"
              value={calcExpr}
              onChange={(e) => {
                setCalcExpr(e.target.value);
                try {
                  const res = evaluateMathExpression(e.target.value);
                  setCalcResult(String(res));
                  setCalcError(null);
                } catch (err) {
                  setCalcError(err instanceof Error ? err.message : 'Invalid expression');
                }
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3.5 py-2.5 font-mono text-sm text-slate-900 dark:text-white focus:border-cyan-500 focus:outline-none"
            />
            <div className="rounded-lg bg-slate-100 dark:bg-slate-900/90 px-4 py-3 font-mono text-xl font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
              {calcError ? <span className="text-xs text-red-500">{calcError}</span> : `= ${calcResult}`}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-5 space-y-3">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Unit Converter
            </h3>
            <select
              value={unitGroup}
              onChange={(e) => {
                const g = e.target.value;
                setUnitGroup(g);
                const keys = Object.keys(UNIT_GROUPS[g].units);
                setUnitFrom(keys[0]);
                setUnitTo(keys[1] || keys[0]);
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            >
              {Object.keys(UNIT_GROUPS).map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                value={unitVal}
                onChange={(e) => setUnitVal(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-2 font-mono text-sm text-slate-900 dark:text-white"
              />
              <select
                value={unitFrom}
                onChange={(e) => setUnitFrom(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-2 py-2 text-xs text-slate-800 dark:text-slate-200"
              >
                {Object.keys(UNIT_GROUPS[unitGroup].units).map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
              <select
                value={unitTo}
                onChange={(e) => setUnitTo(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-2 py-2 text-xs text-slate-800 dark:text-slate-200"
              >
                {Object.keys(UNIT_GROUPS[unitGroup].units).map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div className="rounded-lg bg-slate-100 dark:bg-slate-900/90 px-4 py-3 font-mono text-lg font-semibold text-cyan-700 dark:text-cyan-300 tabular-nums">
              {computeUnits()}
            </div>
          </div>
        </div>
      )}

      {/* LIVE WEATHER */}
      {subTab === 'weather' && (
        <div className="max-w-2xl space-y-4">
          <form onSubmit={handleWeatherLookup} className="flex items-center gap-2">
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Enter city (e.g. Pune, Mumbai, London, Tokyo)..."
              className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={weatherLoading}
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-medium text-white hover:bg-blue-500"
            >
              {weatherLoading ? 'Loading...' : 'Get Live Weather'}
            </button>
          </form>

          {weatherErr && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-500">
              {weatherErr}
            </div>
          )}

          {weatherData?.weather.current && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-5 space-y-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                  {weatherData.location}
                </h3>
                <p className="mt-1 font-mono text-3xl font-semibold text-cyan-600 dark:text-cyan-300 tabular-nums">
                  {weatherData.weather.current.temperature_2m}°C
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Feels like {weatherData.weather.current.apparent_temperature}°C · Humidity{' '}
                  {weatherData.weather.current.relative_humidity_2m}% · Wind{' '}
                  {weatherData.weather.current.wind_speed_10m} km/h
                </p>
              </div>
              {weatherData.weather.daily && (
                <div className="grid grid-cols-3 sm:grid-cols-7 gap-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                  {weatherData.weather.daily.time.map((day, idx) => (
                    <div key={day} className="text-center text-xs tabular-nums">
                      <p className="text-slate-500">{day.slice(5)}</p>
                      <p className="mt-1 font-mono font-medium text-slate-900 dark:text-slate-100">
                        {weatherData.weather.daily!.temperature_2m_max[idx]}°
                      </p>
                      <p className="font-mono text-slate-400">
                        {weatherData.weather.daily!.temperature_2m_min[idx]}°
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TRANSLATOR & DICTIONARY */}
      {subTab === 'translate' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-5 space-y-3">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Multilingual Translator
            </h3>
            <select
              value={transTarget}
              onChange={(e) => setTransTarget(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-2 text-xs text-slate-800 dark:text-slate-200"
            >
              <option value="Hindi">Hindi (हिन्दी)</option>
              <option value="Marathi">Marathi (मराठी)</option>
              <option value="English">English</option>
              <option value="Spanish">Spanish</option>
              <option value="French">French</option>
              <option value="German">German</option>
              <option value="Japanese">Japanese</option>
            </select>
            <textarea
              rows={4}
              value={transText}
              onChange={(e) => setTransText(e.target.value)}
              placeholder="Enter text in any language..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] p-3 text-sm text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={transBusy || !transText.trim()}
              onClick={() => runTranslatorOrDict('translate')}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {transBusy ? 'Translating...' : 'Translate'}
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-5 space-y-3">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-cyan-500" />
              <span>Dictionary & Etymology</span>
            </h3>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={dictTerm}
                onChange={(e) => setDictTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && dictTerm.trim()) void runTranslatorOrDict('dictionary');
                }}
                placeholder="Look up any word or technical term..."
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={transBusy || !dictTerm.trim()}
                onClick={() => runTranslatorOrDict('dictionary')}
                className="rounded-lg bg-slate-900 dark:bg-slate-800 px-4 py-2 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50"
              >
                Define
              </button>
            </div>
            {transOutput && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] p-4 max-h-64 overflow-y-auto">
                <MarkdownRenderer content={transOutput} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* STUDY / QUIZ / SUMMARIZER / EMAIL / DOCUMENT / PRESENTATION WORKSPACE */}
      {subTab === 'workspace' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={runWorkspaceGenerator}
            className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-5 space-y-3"
          >
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'email', label: 'Email Draft', icon: <Mail className="h-3.5 w-3.5" /> },
                  { id: 'study', label: 'Study Tutor', icon: <GraduationCap className="h-3.5 w-3.5" /> },
                  { id: 'quiz', label: 'Quiz Generator', icon: <CheckSquare className="h-3.5 w-3.5" /> },
                  { id: 'summarize', label: 'Summarizer', icon: <BookOpen className="h-3.5 w-3.5" /> },
                  { id: 'document', label: 'Document', icon: <FileText className="h-3.5 w-3.5" /> },
                  { id: 'presentation', label: 'Slides', icon: <Presentation className="h-3.5 w-3.5" /> },
                ] as const
              ).map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => {
                    setGenKind(k.id);
                    setGenFieldA('');
                    setGenFieldB('');
                    setGenFieldC('');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                    genKind === k.id
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {k.icon}
                  <span>{k.label}</span>
                </button>
              ))}
            </div>

            <input
              type="text"
              value={genFieldA}
              onChange={(e) => setGenFieldA(e.target.value)}
              placeholder={
                genKind === 'email'
                  ? 'Recipient (e.g. Engineering Lead)'
                  : genKind === 'study'
                    ? 'Study topic (e.g. Quantum Entanglement)'
                    : genKind === 'quiz'
                      ? 'Quiz topic (e.g. Linear Algebra Eigenvalues)'
                      : genKind === 'summarize'
                        ? 'Summary style (e.g. Executive Bullets, One Paragraph, Study Notes)'
                        : genKind === 'document'
                          ? 'Document title'
                          : 'Presentation topic'
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
            <textarea
              rows={genKind === 'summarize' ? 7 : 4}
              value={genFieldB}
              onChange={(e) => setGenFieldB(e.target.value)}
              placeholder={
                genKind === 'email'
                  ? 'Purpose of email...'
                  : genKind === 'study'
                    ? 'Level (Beginner / Intermediate / Advanced)'
                    : genKind === 'quiz'
                      ? 'Difficulty (Beginner / Intermediate / Advanced / Mixed)'
                      : genKind === 'summarize'
                        ? 'Paste article, transcript, or notes to summarize...'
                        : genKind === 'document'
                          ? 'Instructions and required sections...'
                          : 'Target audience (e.g. Investors, Students)'
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
            {(genKind === 'email' || genKind === 'presentation' || genKind === 'quiz') && (
              <input
                type="text"
                value={genFieldC}
                onChange={(e) => setGenFieldC(e.target.value)}
                placeholder={
                  genKind === 'email'
                    ? 'Key points to include...'
                    : genKind === 'quiz'
                      ? 'Number of questions (e.g. 6)'
                      : 'Slide count (e.g. 8)'
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#060911] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            )}

            <button
              type="submit"
              disabled={genBusy || (!genFieldA.trim() && !genFieldB.trim())}
              className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {genBusy ? 'Generating...' : 'Generate'}
            </button>
          </form>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A0F1A] p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
              <span className="text-xs font-medium text-slate-500">Workspace Output</span>
              {genOutput && (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleExportToolReport('md')}
                    className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-cyan-400 hover:underline whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>.MD</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportToolReport('pdf')}
                    className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-cyan-400 hover:underline whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>.PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportToolReport('docx')}
                    className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-cyan-400 hover:underline whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>.DOCX</span>
                  </button>
                </div>
              )}
            </div>
            {genOutput ? (
              <MarkdownRenderer content={genOutput} />
            ) : (
              <p className="text-sm text-slate-500 py-8 text-center">
                Select a tool on the left to draft an email, generate a practice quiz, summarize text, build a study guide, write a document, or outline a presentation.
              </p>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteNoteTarget)}
        title="Delete Note"
        description={`Delete "${deleteNoteTarget?.title}" permanently?`}
        confirmLabel="Delete Note"
        onConfirm={() => {
          if (deleteNoteTarget) {
            onNotesChange(notes.filter((n) => n.id !== deleteNoteTarget.id));
          }
          setDeleteNoteTarget(null);
        }}
        onCancel={() => setDeleteNoteTarget(null)}
      />
    </div>
  );
};
