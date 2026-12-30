export type RuleCategory =
  | 'e-Way Bill'
  | 'Tax Invoice & LR'
  | 'Detention / Sec 129'
  | 'MoRTH / RTO';

export type RuleStatus = 'pending' | 'approved' | 'archived';

export type VerificationStatus = 'verified' | 'needs_verification';

export interface RuleRecord {
  id: number;
  slug: string;
  category: RuleCategory;
  title: string;
  rule_ref: string;
  effective_date: string;
  summary_plain: string;
  summary_hindi: string | null;
  old_rule_note: string | null;
  source_url: string;
  status: RuleStatus;
  verification_status?: VerificationStatus;
  last_verified_at: string;
}

export interface StateThreshold {
  state_code: string;
  state_name: string;
  intrastate_limit: string;
  notes: string | null;
  source_url: string;
  last_verified_at: string;
}

export interface FeedLogEntry {
  id: number;
  source: string;
  item_hash: string;
  title: string;
  url: string;
  detected_at: string;
  matched_keyword: string;
}

export const RULE_CATEGORIES: RuleCategory[] = [
  'e-Way Bill',
  'Tax Invoice & LR',
  'Detention / Sec 129',
  'MoRTH / RTO',
];
