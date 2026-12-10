import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Universal Resource Studio migration creates isolated chapter-owned project entities', async () => {
  const sql = await read('../supabase/migrations/0020_universal_resource_studio.sql');
  for (const table of ['resource_studio_projects', 'resource_studio_files', 'resource_studio_versions', 'resource_studio_assets', 'resource_studio_publications']) {
    assert.match(sql, new RegExp(`create table if not exists public\\.${table}`, 'i'));
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`, 'i'));
  }
  assert.match(sql, /references public\.chapters\(id\) on delete cascade/i);
  assert.match(sql, /source_draft_id uuid references public\.chapter_resource_drafts/i);
  assert.match(sql, /owner_id = \(select auth\.uid\(\)\)/i);
  assert.match(sql, /resource-studio-assets/);
  assert.match(sql, /assets_snapshot jsonb not null default '\[\]'::jsonb/i);
  assert.match(sql, /publish_resource_studio_version[\s\S]*for update[\s\S]*return v_publication_id/i);
  assert.match(sql, /role in \('admin','content_manager'\)/i);
  assert.match(sql, /role in \('teacher','content_manager','admin','student'\)/i);
  assert.doesNotMatch(sql, /grant .* to anon/i);
});

test('Studio persists source files, autosaves, snapshots versions and uses isolated preview', async () => {
  const component = await read('../src/components/studio/ResourceStudio.tsx');
  assert.match(component, /setTimeout\(\(\) => \{ void persistFiles\(files, false\); \}, 900\)/);
  assert.match(component, /upsert\(rows, \{ onConflict: 'project_id,path' \}\)/);
  assert.match(component, /resource_studio_versions/);
  assert.match(component, /publish_resource_studio_version/);
  assert.match(component, /sandbox="allow-scripts allow-forms allow-modals allow-pointer-lock"/);
  assert.match(component, /createSignedUrl/);
  assert.match(component, /JSZip\.loadAsync/);
  assert.match(component, /generateAsync\(\{ type: 'blob' \}\)/);
  assert.match(component, /MonacoCodeEditor/);
  assert.match(component, /openTabs/);
  assert.match(component, /initialResourceId/);
});

test('Studio AI endpoint authenticates and bounds code requests before calling configured AI providers', async () => {
  const route = await read('../src/app/api/studio/ai/route.ts');
  assert.match(route, /auth\.getUser\(\)/);
  assert.match(route, /code: z\.string\(\)\.max\(120_000\)/);
  assert.match(route, /requestChatCompletion/);
  assert.match(route, /Return ONLY the complete replacement source code/);
});

test('published delivery uses a server-side service client and does not grant students direct snapshot reads', async () => {
  const migration = await read('../supabase/migrations/0020_universal_resource_studio.sql');
  const route = await read('../src/app/api/published/[publicationId]/route.ts');
  const page = await read('../src/app/published/[publicationId]/page.tsx');
  assert.match(migration, /resource_studio_publications_owner_read[\s\S]*using \(owner_id = \(select auth\.uid\(\)\)\)/i);
  assert.match(route, /createSupabaseAdminClient/);
  assert.match(route, /project\?\.status !== 'published'/);
  assert.match(page, /sandbox="allow-scripts allow-forms allow-modals allow-pointer-lock"/);
});

test('fast PDF text extraction uses bounded parallel page workers and a renewable worker lease', async () => {
  const engine = await read('../src/lib/pdf/engine.ts');
  const worker = await read('../scripts/pdf-analysis-worker.ts');
  const migration = await read('../supabase/migrations/0020_universal_resource_studio.sql');
  assert.match(engine, /const concurrency = Math\.min\(4/);
  assert.match(engine, /Promise\.all\(Array\.from\(\{ length: concurrency \}/);
  assert.match(worker, /setInterval\(\(\) =>/);
  assert.match(worker, /600_000/);
  assert.match(migration, /interval '10 minutes'/);
});
