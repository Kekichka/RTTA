/**
 * Model registry: which model serves which role, per deployment profile.
 *
 * Roles
 *   analyst   — requirement analysis (one structured-output call)
 *   generator — the test-generation agent loop (tool calling)
 *   verifier  — context-isolated gate that checks generated cases; MUST be a different model than the generator
 *
 * Profiles (AI_PROFILE)
 *   groq      — cloud, OpenAI-compatible endpoint (free tier used for the coursework runs)
 *   ollama    — local, $0, OpenAI-compatible endpoint of a local Ollama server
 *   anthropic — Claude API
 *   openai    — any other OpenAI-compatible endpoint (models must be given via env)
 *   demo      — rule-based, no model at all (labelled "Demo · not AI")
 *
 * Per-role overrides: AI_MODEL (analyst + generator), AI_MODEL_ANALYST, AI_MODEL_GENERATOR, AI_MODEL_VERIFIER.
 */
export type Role = "analyst" | "generator" | "verifier";
export type ProfileId = "groq" | "ollama" | "anthropic" | "openai" | "demo";
export type ProviderKind = "anthropic" | "openai-compatible" | "demo";

export interface Pricing {
  /** USD per 1M tokens; only filled from a cited source, otherwise cost is reported as "не повідомлено". */
  inputPerMTok: number;
  outputPerMTok: number;
  cachedInputPerMTok?: number;
  source: string;
}

export interface Profile {
  id: ProfileId;
  label: string;
  provider: ProviderKind;
  baseUrl?: string;
  /** Default models per role (may be overridden by env). */
  roles: Partial<Record<Role, string>>;
  /** True when the profile runs on the user's machine and costs $0. */
  local?: boolean;
}

export const PROFILES: Record<ProfileId, Profile> = {
  groq: {
    id: "groq",
    label: "Groq (cloud, OpenAI-compatible)",
    provider: "openai-compatible",
    baseUrl: "https://api.groq.com/openai/v1",
    // Model IDs checked against GET /openai/v1/models for the project key on 2026-12-02.
    roles: { analyst: "openai/gpt-oss-120b", generator: "openai/gpt-oss-120b", verifier: "qwen/qwen3.8-27b" },
  },
  ollama: {
    id: "ollama",
    label: "Ollama (local, $0)",
    provider: "openai-compatible",
    baseUrl: "http://localhost:11434/v1",
    // Must be pulled locally first (`ollama pull <model>`); both support tool calling in Ollama.
    roles: { analyst: "qwen2.5:7b-instruct", generator: "qwen2.5:7b-instruct", verifier: "llama3.1:8b" },
    local: true,
  },
  anthropic: {
    id: "anthropic",
    label: "Anthropic Claude API",
    provider: "anthropic",
    roles: { analyst: "claude-opus-5-5", generator: "claude-opus-5-5", verifier: "claude-sonnet-5-5" },
  },
  openai: { id: "openai", label: "OpenAI-compatible endpoint", provider: "openai-compatible", baseUrl: "https://api.openai.com/v1", roles: {} },
  demo: { id: "demo", label: "Demo (rule-based, not AI)", provider: "demo", roles: { analyst: "rule-based-demo", generator: "rule-based-demo", verifier: "rule-based-demo-verifier" }, local: true },
};

/**
 * Prices by model id. Intentionally empty: no price could be verified from a primary source when this was
 * written (the Groq pricing page did not list per-model prices on 2026-12-02), and the coursework runs used
 * Groq's free tier. Add an entry with its source to enable USD cost per call; otherwise cost = "не повідомлено".
 */
export const PRICING: Record<string, Pricing> = {};

export interface RoleModel {
  role: Role;
  profile: ProfileId;
  provider: ProviderKind;
  model: string;
  baseUrl?: string;
}

type Env = Record<string, string | undefined>;

/** Infers the profile when AI_PROFILE is not set (keeps the older AI_PROVIDER / OPENAI_BASE_URL configuration working). */
export function inferProfile(env: Env): ProfileId {
  const explicit = env.AI_PROFILE?.trim().toLowerCase();
  if (explicit && explicit in PROFILES) return explicit as ProfileId;
  const provider = env.AI_PROVIDER?.trim().toLowerCase();
  if (provider === "demo") return "demo";
  if (provider === "anthropic" || (!provider && env.ANTHROPIC_API_KEY)) return "anthropic";
  const base = env.OPENAI_BASE_URL ?? "";
  if (/api\.groq\.com/.test(base)) return "groq";
  if (/:11434\b/.test(base)) return "ollama";
  if (provider === "openai-compatible" || provider === "openai" || env.OPENAI_API_KEY || base) return "openai";
  return "demo";
}

export function modelForRole(role: Role, env: Env = process.env): RoleModel {
  const profileId = inferProfile(env);
  const profile = PROFILES[profileId];
  const override =
    (role === "analyst" && env.AI_MODEL_ANALYST) ||
    (role === "generator" && env.AI_MODEL_GENERATOR) ||
    (role === "verifier" && env.AI_MODEL_VERIFIER) ||
    (role !== "verifier" && env.AI_MODEL) ||
    undefined;
  const model = (override || profile.roles[role] || "").trim();
  return { role, profile: profileId, provider: profile.provider, model, baseUrl: env.OPENAI_BASE_URL || profile.baseUrl };
}

export function pricingFor(model: string): Pricing | undefined {
  return PRICING[model];
}
