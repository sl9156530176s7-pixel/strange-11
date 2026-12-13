import { Type, type FunctionDeclaration } from '@google/genai';
import { getDb } from '../db/sqlite.ts';

export const WORKSPACE_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'list_user_files',
    description:
      'List the files uploaded to the current user workspace (PDF, DOCX, XLSX, CSV, PPTX, TXT, images) with IDs and upload dates.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: {
          type: Type.INTEGER,
          description: 'Maximum number of recent files to return (1 to 20).',
        },
      },
    },
  },
  {
    name: 'search_user_files',
    description:
      'Search inside the current user uploaded documents and spreadsheets by keyword to retrieve matching excerpts.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Keyword or phrase to search in filenames and extracted text.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_project_context',
    description:
      'Retrieve the current user project instructions, descriptions, and saved outputs by optional project name.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        projectName: {
          type: Type.STRING,
          description: 'Optional partial project name to filter by.',
        },
      },
    },
  },
  {
    name: 'list_saved_research',
    description:
      'List recent or bookmarked research runs and verified source links from the current user Research Center.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        savedOnly: {
          type: Type.BOOLEAN,
          description: 'If true, return only bookmarked reference runs.',
        },
      },
    },
  },
];

export function executeWorkspaceToolCall(
  userId: string,
  name: string,
  args: Record<string, unknown> = {}
): { result: Record<string, unknown>; summary: string } {
  const db = getDb();

  if (name === 'list_user_files') {
    const rawLimit = Number(args.limit ?? 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(20, Math.max(1, Math.round(rawLimit))) : 10;
    const rows = db
      .prepare(
        'SELECT id, original_name, mime_type, size_bytes, preview_type, created_at FROM files WHERE user_id = ? ORDER BY created_at DESC LIMIT ?'
      )
      .all(userId, limit) as Array<Record<string, unknown>>;

    return {
      result: {
        count: rows.length,
        files: rows.map((r) => ({
          id: r.id,
          name: r.original_name,
          mimeType: r.mime_type,
          sizeBytes: r.size_bytes,
          previewType: r.preview_type,
          createdAt: r.created_at,
        })),
      },
      summary: `Listed ${rows.length} workspace file(s)`,
    };
  }

  if (name === 'search_user_files') {
    const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
    if (!q) {
      return { result: { matches: [], note: 'Empty search query.' }, summary: 'No search keyword provided' };
    }
    const rows = db
      .prepare(
        'SELECT id, original_name, preview_type, extracted_text FROM files WHERE user_id = ? AND (LOWER(original_name) LIKE ? OR LOWER(extracted_text) LIKE ?) ORDER BY created_at DESC LIMIT 6'
      )
      .all(userId, `%${q}%`, `%${q}%`) as Array<{
      id: string;
      original_name: string;
      preview_type: string;
      extracted_text: string;
    }>;

    const matches = rows.map((r) => {
      const lower = (r.extracted_text || '').toLowerCase();
      const idx = lower.indexOf(q);
      const start = Math.max(0, idx - 180);
      const excerpt =
        idx >= 0
          ? r.extracted_text.slice(start, start + 650)
          : (r.extracted_text || '').slice(0, 450);
      return {
        id: r.id,
        name: r.original_name,
        previewType: r.preview_type,
        excerpt,
      };
    });

    return {
      result: { query: q, count: matches.length, matches },
      summary: `Found ${matches.length} file match(es) for "${q}"`,
    };
  }

  if (name === 'get_project_context') {
    const filter = typeof args.projectName === 'string' ? args.projectName.trim().toLowerCase() : '';
    let rows = db
      .prepare(
        'SELECT id, name, description, instructions, saved_outputs_json, updated_at FROM projects WHERE user_id = ? ORDER BY updated_at DESC LIMIT 8'
      )
      .all(userId) as Array<Record<string, unknown>>;

    if (filter) {
      rows = rows.filter((r) => String(r.name || '').toLowerCase().includes(filter));
    }

    const projects = rows.map((r) => {
      const outputs = JSON.parse(String(r.saved_outputs_json || '[]')) as Array<{ title?: string; content?: string }>;
      return {
        id: r.id,
        name: r.name,
        description: r.description,
        instructions: r.instructions,
        recentOutputs: outputs.slice(0, 3).map((o) => ({
          title: o.title,
          excerpt: String(o.content || '').slice(0, 400),
        })),
      };
    });

    return {
      result: { count: projects.length, projects },
      summary: `Loaded ${projects.length} project context(s)`,
    };
  }

  if (name === 'list_saved_research') {
    const savedOnly = Boolean(args.savedOnly);
    const rows = db
      .prepare(
        savedOnly
          ? 'SELECT id, query, summary, sources_json, created_at FROM research_runs WHERE user_id = ? AND saved_reference = 1 ORDER BY created_at DESC LIMIT 6'
          : 'SELECT id, query, summary, sources_json, created_at FROM research_runs WHERE user_id = ? ORDER BY created_at DESC LIMIT 6'
      )
      .all(userId) as Array<Record<string, unknown>>;

    return {
      result: {
        count: rows.length,
        runs: rows.map((r) => ({
          id: r.id,
          query: r.query,
          summaryExcerpt: String(r.summary || '').slice(0, 500),
          sources: JSON.parse(String(r.sources_json || '[]')),
          createdAt: r.created_at,
        })),
      },
      summary: `Retrieved ${rows.length} research entry(ies)`,
    };
  }

  return {
    result: { error: `Unknown workspace tool "${name}".` },
    summary: `Unknown tool "${name}"`,
  };
}
