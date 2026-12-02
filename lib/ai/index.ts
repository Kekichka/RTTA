import type { ProviderStatus } from "../domain";
import { AnthropicProvider, DEFAULT_ANTHROPIC_MODEL } from "./providers/anthropic";
import { DemoProvider } from "./providers/demo";
import { OpenAICompatibleProvider } from "./providers/openai-compatible";
import type { AIProvider } from "./types";

type Env = Record<string, string | undefined>;

/**
 * Selects the provider from environment variables (server-side only).
 *   AI_PROVIDER = anthropic | openai-compatible | demo   (optional — auto-detected from available keys)
 *   ANTHROPIC_API_KEY, OPENAI_API_KEY, OPENAI_BASE_URL, AI_MODEL, AI_TIMEOUT_MS
 */
export function resolveProvider(env: Env = process.env): { provider: AIProvider; note?: string } {
  const requested = (env.AI_PROVIDER || "").trim().toLowerCase();
  const timeout = Number(env.AI_TIMEOUT_MS) > 0 ? Number(env.AI_TIMEOUT_MS) : 90_000;
  const model = env.AI_MODEL?.trim();

  const anthropic = () =>
    env.ANTHROPIC_API_KEY ? new AnthropicProvider(env.ANTHROPIC_API_KEY, model || DEFAULT_ANTHROPIC_MODEL, timeout) : null;
  const openai = () =>
    (env.OPENAI_API_KEY || env.OPENAI_BASE_URL) && model
      ? new OpenAICompatibleProvider(
          env.OPENAI_API_KEY || "not-needed",
          model,
          env.OPENAI_BASE_URL || "https://api.openai.com/v1",
          timeout,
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
  const { provider, note } = resolveProvider();
  return { provider: provider.name, model: provider.model, isDemo: provider.isDemo, note };
}
