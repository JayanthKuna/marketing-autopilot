export type Status = "draft" | "approved" | "scheduled" | "publishing" | "published" | "failed" | "needs_review" | "missed";
export type Channel = "telegram" | "email" | "linkedin";
export type ImageMode = "none" | "generate" | "prompt_only" | "upload" | "infographic";

export interface Flag { rule: string; match: string; message: string }
export interface GuardrailReport { ok: boolean; hard: Flag[]; soft: Flag[]; judge?: { ran: boolean; pass: boolean; issues: string[]; voice_score?: number; voice_note?: string } }

export interface Attempt { id: string; attempt_no: number; started_at: string; finished_at: string | null; outcome: string; http_status: number | null; error: string | null }

export interface Post {
  id: string; topic_id: string | null; pillar: string | null; channel: Channel; status: Status;
  subject: string | null; body: string; hashtags: string[]; image_mode: ImageMode; image_prompt: string | null; image_url: string | null;
  scheduled_at: string | null; published_at: string | null; auto_approved: boolean; risk_level: "low" | "high";
  guardrail_report: GuardrailReport | null; attempts: number; error_kind: string | null; last_error: string | null;
  attempt_log?: Attempt[];
  image_note?: string;
}

export interface Topic { id: string; code: string | null; pillar: string; topic: string; times_used: number }
export interface Pillar { pillar: string; description: string; share: number; channels: Channel[] }
export interface Alert { id: string; kind: string; message: string; sent_via: string; ok: boolean; ts: string; acknowledged: boolean }
export interface StatusInfo { problems: { id: string; channel: Channel; status: Status; last_error: string | null; scheduled_at: string | null }[]; needs_review: number; alerts: Alert[] }
export interface AppSettings {
  auto_approve_telegram: boolean; auto_approve_email: boolean; missed_window_hours: number;
  telegram_max_per_week: number; email_min_days_between: number; configured: { telegram: boolean; email: boolean; linkedin: boolean; gemini: boolean; images: boolean };
}
export interface Slot { id: string; slot_date: string; channel: Channel; topic: string; pillar: string; outside_best_channel: boolean; when: string }
