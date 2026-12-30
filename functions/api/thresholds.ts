import type { Env } from '../types';
import { jsonResponse } from '../lib/fts';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const state = url.searchParams.get('state')?.trim();

  if (state) {
    const likePattern = `%${state}%`;
    const { results } = await env.DB.prepare(
      `SELECT state_code, state_name, intrastate_limit, notes, source_url, last_verified_at
       FROM state_thresholds
       WHERE UPPER(state_code) = UPPER(?) OR state_name LIKE ?
       ORDER BY state_name ASC`
    )
      .bind(state, likePattern)
      .all();

    return jsonResponse({ thresholds: results ?? [] }, 200);
  }

  const { results } = await env.DB.prepare(
    `SELECT state_code, state_name, intrastate_limit, notes, source_url, last_verified_at
     FROM state_thresholds
     ORDER BY state_name ASC`
  ).all();

  return jsonResponse({ thresholds: results ?? [] }, 200);
};
