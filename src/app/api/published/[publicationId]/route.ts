import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';

type SourceFile = { path: string; content: string; is_entry?: boolean };
function renderSnapshot(files: SourceFile[], assetUrls: Record<string, string>) {
  const entry = files.find((file) => file.path === 'index.html' || file.is_entry) || files.find((file) => file.path.endsWith('.html'));
  if (!entry) return '<!doctype html><html><body>Published resource is unavailable.</body></html>';
  const rewrite = (source: string) => Object.entries(assetUrls).reduce((value, [path, url]) => value.split(path).join(url), source);
  let html = rewrite(entry.content);
  const css = files.filter((file) => file.path.endsWith('.css')).map((file) => rewrite(file.content)).join('\n');
  const scripts = files.filter((file) => /\.(js|mjs)$/.test(file.path));
  const modules = scripts.filter((file) => /(^|\n)\s*(import|export)\s/m.test(file.content));
  const classic = scripts.filter((file) => !modules.includes(file));
  html = html.replace(/<link\b[^>]*href=["'](?!https?:|\/\/|data:)[^"']+\.css(?:\?[^"']*)?["'][^>]*>/gi, '').replace(/<script\b[^>]*src=["'](?!https?:|\/\/|data:)[^"']+\.(?:js|mjs)(?:\?[^"']*)?["'][^>]*>\s*<\/script>/gi, '');
  const importMap = modules.length ? '<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.183.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.183.0/examples/jsm/"}}</script>' : '';
  const head = `${css ? `<style>${css.replace(/<\/style/gi, '<\\/style')}</style>` : ''}${importMap}`;
  if (/<\/head>/i.test(html)) html = html.replace(/<\/head>/i, `${head}</head>`);
  else html = `${head}${html}`;
  const classicScripts = classic.map((file) => `<script>${rewrite(file.content).replace(/<\/script/gi, '<\\/script')}</script>`).join('\n');
  const moduleScripts = modules.map((file) => `<script type="module">${rewrite(file.content).replace(/<\/script/gi, '<\\/script')}</script>`).join('\n');
  const bodyScripts = `${classicScripts}\n${moduleScripts}`;
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${bodyScripts}</body>`) : `${html}${bodyScripts}`;
}

export async function GET(_request: NextRequest, context: { params: Promise<{ publicationId: string }> }) {
  try {
    const { publicationId } = await context.params;
    const session = await createSupabaseServerClient();
    const { data: { user }, error } = await session.auth.getUser();
    if (error || !user) return new NextResponse('Authentication required.', { status: 401 });
    const admin = createSupabaseAdminClient();
    const { data, error: lookupError } = await admin.from('resource_studio_publications')
      .select('files_snapshot,assets_snapshot,project_id,is_current')
      .eq('id', publicationId).eq('is_current', true).maybeSingle();
    if (lookupError || !data) return new NextResponse('Published resource not found.', { status: 404 });
    const { data: project } = await admin.from('resource_studio_projects').select('status').eq('id', data.project_id).maybeSingle();
    if (project?.status !== 'published') return new NextResponse('Published resource not found.', { status: 404 });
    const assetUrls: Record<string, string> = {};
    for (const asset of (data.assets_snapshot || []) as { asset_path: string; storage_path: string }[]) { const { data: signed } = await admin.storage.from('resource-studio-assets').createSignedUrl(asset.storage_path, 3600); if (signed?.signedUrl) assetUrls[asset.asset_path] = signed.signedUrl; }
    const html = renderSnapshot((data.files_snapshot || []) as SourceFile[], assetUrls);
    return new NextResponse(html, { headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline' https:; style-src 'unsafe-inline' https:; img-src data: blob: https:; font-src data: https:; connect-src https:; media-src data: blob: https:;",
    } });
  } catch (error) {
    return new NextResponse(error instanceof Error ? error.message : 'Published resource service unavailable.', { status: 503 });
  }
}
