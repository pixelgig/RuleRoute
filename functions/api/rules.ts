import type { Env } from '../types';
import { buildFtsQuery, jsonResponse } from '../lib/fts';

const ALLOWED_CATEGORIES = new Set([
  'e-Way Bill',
  'Tax Invoice & LR',
  'Detention / Sec 129',
  'MoRTH / RTO',
]);

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const slug = url.searchParams.get('slug')?.trim();
  const category = url.searchParams.get('category')?.trim();
  const q = url.searchParams.get('q')?.trim();

  // Single approved rule lookup by slug
  if (slug) {
    const rule = await env.DB.prepare(
      `SELECT id, slug, category, title, rule_ref, effective_date,
              summary_plain, summary_hindi, old_rule_note, source_url,
              status, verification_status, last_verified_at
       FROM rules
       WHERE slug = ? AND status = 'approved'
       LIMIT 1`
    )
      .bind(slug)
      .first();

    if (!rule) {
      return jsonResponse({ error: 'Verified rule not found.' }, 404);
    }
    return jsonResponse({ rule }, 200);
  }

  // Keyword search via FTS5 (strictly approved rules)
  if (q) {
    const ftsQuery = buildFtsQuery(q);
    if (!ftsQuery) {
      return jsonResponse({ rules: [], query: q }, 200);
    }

    const params: string[] = [ftsQuery];
    let categoryFilter = '';
    if (category && ALLOWED_CATEGORIES.has(category)) {
      categoryFilter = 'AND r.category = ?';
      params.push(category);
    }

    const { results } = await env.DB.prepare(
      `SELECT r.id, r.slug, r.category, r.title, r.rule_ref, r.effective_date,
              r.summary_plain, r.summary_hindi, r.old_rule_note, r.source_url,
              r.status, r.verification_status, r.last_verified_at
       FROM rules_fts
       JOIN rules r ON r.id = rules_fts.rowid
       WHERE rules_fts MATCH ?
         AND r.status = 'approved'
         ${categoryFilter}
       ORDER BY bm25(rules_fts)
       LIMIT 50`
    )
      .bind(...params)
      .all();

    return jsonResponse({ rules: results ?? [], query: q }, 200);
  }

  // Browse approved rules (optionally filtered by category)
  if (category && ALLOWED_CATEGORIES.has(category)) {
    const { results } = await env.DB.prepare(
      `SELECT id, slug, category, title, rule_ref, effective_date,
              summary_plain, summary_hindi, old_rule_note, source_url,
              status, verification_status, last_verified_at
       FROM rules
       WHERE status = 'approved' AND category = ?
       ORDER BY effective_date DESC, id DESC`
    )
      .bind(category)
      .all();

    return jsonResponse({ rules: results ?? [] }, 200);
  }

  const { results } = await env.DB.prepare(
    `SELECT id, slug, category, title, rule_ref, effective_date,
            summary_plain, summary_hindi, old_rule_note, source_url,
            status, verification_status, last_verified_at
     FROM rules
     WHERE status = 'approved'
     ORDER BY category ASC, effective_date DESC`
  ).all();

  return jsonResponse({ rules: results ?? [] }, 200);
};
