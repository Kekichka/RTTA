import type { ProviderStatus } from "../domain";
import { PROFILES, inferProfile, modelForRole } from "./models";
import { AnthropicProvider, DEFAULT_ANTHROPIC_MODEL } from "./providers/anthropic";
import { DemoProvider } from "./providers/demo";
import { OpenAICompatibleProvider } from "./providers/openai-compatible";
import type { AIProvider } from "./types";

type Env = Record<string, string | undefined>;

/**
 * Selects the provider from environment variables (server-side only).
 *   AI_PROFILE  = groq | ollama | anthropic | openai | demo (optional — see lib/ai/models.ts; supplies base URL and
 *                 default models per role)
 *   AI_PROVIDER = anthropic | openai-compatible | demo   (optional — auto-detected from available keys)
 *   ANTHROPIC_API_KEY, OPENAI_API_KEY, OPENAI_BASE_URL, AI_MODEL, AI_TIMEOUT_MS, AI_MAX_TOKENS (OpenAI-compatible only)
 */
export function resolveProvider(env: Env = process.env): { provider: AIProvider; note?: string } {
  const profile = PROFILES[inferProfile(env)];
  const explicitProfile = env.AI_PROFILE?.trim().toLowerCase() === profile.id;
  const requested = (env.AI_PROVIDER || (explicitProfile ? profile.provider : "")).trim().toLowerCase();
  const timeout = Number(env.AI_TIMEOUT_MS) > 0 ? Number(env.AI_TIMEOUT_MS) : 90_000;
  const model = (env.AI_MODEL || env.AI_MODEL_ANALYST || (profile.provider === "openai-compatible" ? profile.roles.analyst : ""))?.trim();
  const baseUrl = env.OPENAI_BASE_URL || (profile.provider === "openai-compatible" ? profile.baseUrl : undefined);

  const anthropic = () =>
    env.ANTHROPIC_API_KEY ? new AnthropicProvider(env.ANTHROPIC_API_KEY, model || DEFAULT_ANTHROPIC_MODEL, timeout) : null;
  const openai = () =>
    (env.OPENAI_API_KEY || env.OPENAI_BASE_URL || profile.local) && model
      ? new OpenAICompatibleProvider(
          env.OPENAI_API_KEY || "not-needed",
          model,
          baseUrl || "https://api.openai.com/v1",
          timeout,
          undefined,
          undefined,
          Number(env.AI_MAX_TOKENS) > 0 ? Number(env.AI_MAX_TOKENS) : undefined,
        )
      : null;

  if (requested === "demo") return { provider: new DemoProvider(), note: "Demo mode selected via AI_PROVIDER=demo." };
  if (requested === "anthropic") {
    return anthropic()
      ? { provider: anthropic()! }
      : { provider: new DemoProvider(), note: "AI_PROVIDER=anthropic but ANTHROPIC_API_KEY is not set." };
  }
  if (requested === "openai-compatible" || requested === "openai") {
    return openai()
      ? { provider: openai()! }
      : {
          provider: new DemoProvider(),
          note: "AI_PROVIDER=openai-compatible needs OPENAI_API_KEY (or OPENAI_BASE_URL for a local server) and AI_MODEL.",
        };
  }
  if (requested) return { provider: new DemoProvider(), note: `Unknown AI_PROVIDER "${requested}".` };

  const auto = anthropic() ?? openai();
  if (auto) return { provider: auto };
  const note =
    env.OPENAI_API_KEY || env.OPENAI_BASE_URL
      ? "OPENAI_API_KEY / OPENAI_BASE_URL is set but AI_MODEL is missing."
      : "No AI provider API key is configured.";
  return { provider: new DemoProvider(), note };
}

// Allows tests to inject a fake provider.
let override: AIProvider | null = null;
export function setProviderForTests(p: AIProvider | null) {
  override = p;
}

export function getProvider(): AIProvider {
  return override ?? resolveProvider().provider;
}

export function getProviderStatus(): ProviderStatus {
  if (override) return { provider: override.name, model: override.model, isDemo: override.isDemo };
  const env = process.env;
  const { provider, note } = resolveProvider(env);
  const status: ProviderStatus = { provider: provider.name, model: provider.model, isDemo: provider.isDemo, note };
  if (provider.name === "anthropic") {
    status.endpoint = hostOf(env.ANTHROPIC_BASE_URL || "https://api.anthropic.com");
    status.keyConfigured = !!env.ANTHROPIC_API_KEY;
  } else if (provider.name === "openai-compatible") {
    status.endpoint = hostOf(env.OPENAI_BASE_URL || PROFILES[inferProfile(env)].baseUrl || "https://api.openai.com/v1");
    status.keyConfigured = !!env.OPENAI_API_KEY;
  }
  const verifier = provider.isDemo ? "rule-based-demo-verifier" : modelForRole("verifier", env).model;
  if (verifier) status.verifierModel = verifier;
  if (!provider.isDemo) status.timeoutMs = Number(env.AI_TIMEOUT_MS) > 0 ? Number(env.AI_TIMEOUT_MS) : 90_000;
  return status;
}

/** Host only — never the path, query or embedded credentials of a configured URL. */
function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "invalid URL";
  }
}
