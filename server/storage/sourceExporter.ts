import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';

const ROOT_FILES = [
  'package.json',
  'bun.lock',
  'tsconfig.json',
  'vite.config.ts',
  'index.html',
  'server.ts',
  'metadata.json',
  '.env.example',
  '.gitignore',
];

const SOURCE_DIRS = ['src', 'server', 'tests', '.github'];

const EXCLUDED_DIR_NAMES = new Set([
  'node_modules',
  '.git',
  '.aistudio',
  'data',
  'dist',
  'docs',
  'coverage',
]);

function isSafeSourceFileName(name: string): boolean {
  if (!name || name === '.DS_Store') return false;
  if (/^\.env(\..+)?$/i.test(name) && name !== '.env.example') return false;
  if (/\.(pem|key|p12|pfx|crt)$/i.test(name)) return false;
  return true;
}

function addDirectoryRecursive(zip: JSZip, rootDir: string, relDir: string, stats: { fileCount: number }): void {
  const fullDir = path.resolve(rootDir, relDir);
  if (!fullDir.startsWith(rootDir + path.sep) && fullDir !== rootDir) return;
  if (!fs.existsSync(fullDir)) return;

  const dirStat = fs.lstatSync(fullDir);
  if (!dirStat.isDirectory() || dirStat.isSymbolicLink()) return;

  const entries = fs.readdirSync(fullDir);
  for (const entry of entries) {
    if (EXCLUDED_DIR_NAMES.has(entry)) continue;
    const relPath = relDir ? `${relDir}/${entry}` : entry;
    const absPath = path.resolve(rootDir, relPath);
    if (!absPath.startsWith(rootDir + path.sep)) continue;

    const st = fs.lstatSync(absPath);
    if (st.isSymbolicLink()) continue;

    if (st.isDirectory()) {
      addDirectoryRecursive(zip, rootDir, relPath, stats);
    } else if (st.isFile() && isSafeSourceFileName(entry)) {
      const content = fs.readFileSync(absPath);
      zip.file(relPath, content);
      stats.fileCount += 1;
    }
  }
}

const MIGRATION_GUIDE = `# STRANGE 11 V3 — Migration & Self-Hosting Guide

Creator: Soham Lokhande (STRANGE CREATION)

## Included Files
This archive contains the complete STRANGE 11 V3 TypeScript/React + Express full-stack source code (\`src/\`, \`server/\`, \`tests/\`, \`server.ts\`, \`vite.config.ts\`, \`package.json\`, \`.env.example\`).
All private environment secrets (\`.env\`), local runtime databases (\`data/\`), and build artifacts (\`node_modules/\`, \`dist/\`, \`docs/\`) have been excluded for security.

## Quick Setup on Any New Host / Machine (Node.js 20+)
1. Extract this archive and open a terminal inside the folder.
2. Install dependencies:
   \`\`\`bash
   npm install
   \`\`\`
3. Create your environment file from \`.env.example\`:
   \`\`\`bash
   cp .env.example .env
   \`\`\`
   Add your own keys inside \`.env\`:
   - \`GEMINI_API_KEY\` (required for Gemini Chat, Voice TTS/Live & Image Studio)
   - \`OWNER_ACCESS_CODE\` (your private Owner passcode to unlock Admin & Source tools)
   - Optional: \`OPENAI_API_KEY\`, \`ANTHROPIC_API_KEY\`, \`OPENROUTER_API_KEY\`, \`LOCAL_AI_BASE_URL\`
4. Build and start the full-stack server (port 3000 by default):
   \`\`\`bash
   npm run build
   npm start
   \`\`\`
5. Run automated verification tests:
   \`\`\`bash
   STRANGE_TEST_MODE=1 npx tsx --test tests/strange11.test.ts
   \`\`\`
`;

export async function createOwnerSourceBundle(): Promise<{
  buffer: Buffer;
  fileCount: number;
  filename: string;
}> {
  const rootDir = path.resolve(process.cwd());
  const zip = new JSZip();
  const stats = { fileCount: 0 };

  for (const rootFile of ROOT_FILES) {
    if (!isSafeSourceFileName(rootFile)) continue;
    const absPath = path.resolve(rootDir, rootFile);
    if (!absPath.startsWith(rootDir + path.sep)) continue;
    if (!fs.existsSync(absPath)) continue;
    const st = fs.lstatSync(absPath);
    if (!st.isFile() || st.isSymbolicLink()) continue;
    zip.file(rootFile, fs.readFileSync(absPath));
    stats.fileCount += 1;
  }

  for (const dir of SOURCE_DIRS) {
    addDirectoryRecursive(zip, rootDir, dir, stats);
  }

  zip.file('MIGRATION_GUIDE.md', MIGRATION_GUIDE);
  stats.fileCount += 1;

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const dateTag = new Date().toISOString().slice(0, 10);
  return {
    buffer,
    fileCount: stats.fileCount,
    filename: `strange11-v3-source-${dateTag}.zip`,
  };
}
