export interface Env {
  DB: D1Database;
  LLM_BASE_URL: string;
  LLM_API_KEY: string;
  LLM_MODEL: string;
}

export type ChatMode = 'dispatcher' | 'driver';

export interface ChatRequest {
  query: string;
  mode?: ChatMode;
  language?: 'en' | 'hi';
}

export interface ChatCitation {
  slug: string;
  title: string;
  rule_ref: string;
  category: string;
  effective_date: string;
  source_url: string;
}

export interface ChatResponse {
  answer: string;
  mode: ChatMode;
  citations: ChatCitation[];
  grounded: boolean;
}
