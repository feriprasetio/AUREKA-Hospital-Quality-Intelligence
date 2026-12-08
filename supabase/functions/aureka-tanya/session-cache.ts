import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";
import type { AttachmentSummary } from "./attachment-summary.ts";

export type NaraUsage = { promptTokens: number; completionTokens: number };

export const tokenCount = (value: unknown) =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1_000_000 ? value : 0;

export async function buildCacheKey(params: {
  moduleSlug?: string; unitScope: string; periodScope: string; fileHashes: string[]; prompt: string; context: string;
}): Promise<string> {
  const keyParts = [
    params.moduleSlug ?? null, params.unitScope.trim().toLowerCase(), params.periodScope.trim(),
    [...params.fileHashes].sort(), params.prompt.trim(), params.context,
  ];
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(keyParts)));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function lookupNaraCache(db: SupabaseClient, cacheKey: string) {
  const { data } = await db.rpc("nara_lookup_response", { p_cache_key: cacheKey }).maybeSingle();
  return data as { response_text: string; artifact_json: Record<string, unknown>; saved_tokens: number } | null;
}

export async function persistNaraTurn(db: SupabaseClient, params: {
  sessionId: string; turnId: string; moduleSlug?: string; unitScope: string; periodScope: string;
  question: string; answer: string; artifact: unknown; model: string | null; usage: NaraUsage; savedTokens: number;
  attachment: AttachmentSummary | null;
}) {
  const { error } = await db.rpc("nara_persist_turn", {
    p_session_id: params.sessionId, p_turn_id: params.turnId, p_module_slug: params.moduleSlug ?? null,
    p_unit_scope: params.unitScope, p_period_scope: params.periodScope, p_question: params.question,
    p_answer: params.answer, p_artifact: params.artifact, p_engine: params.model,
    p_prompt_tokens: params.usage.promptTokens, p_completion_tokens: params.usage.completionTokens,
    p_saved_tokens: params.savedTokens, p_attachment: params.attachment,
    p_distilled_tokens: params.attachment ? Math.ceil(JSON.stringify(params.attachment).length / 3.8) : 0,
  });
  return !error;
}
