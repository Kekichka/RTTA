import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { AnalysisResultSchema, GenerationResultSchema } from "../../domain";
import { AIError } from "../errors";
import { ANALYSIS_SYSTEM, GENERATION_SYSTEM, analysisUserPrompt, generationUserPrompt } from "../prompts";
import type { AIProvider } from "../types";
import { validateAnalysis, validateGeneration } from "../validate";

export const DEFAULT_ANTHROPIC_MODEL = "claude-opus-5-5";

// Models that accept the server-side refusal fallback (`fallbacks: "default"`).
const FALLBACK_MODELS = new Set(["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"]);

export function mapAnthropicError(err: unknown): AIError {
  if (err instanceof AIError) return err;
  if (err instanceof Anthropic.APIConnectionTimeoutError) return new AIError("timeout", err.message);
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError)
    return new AIError("auth", err.message);
  if (err instanceof Anthropic.RateLimitError) return new AIError("rate_limited", err.message);
  if (err instanceof Anthropic.APIConnectionError) return new AIError("provider_error", `Connection: ${err.message}`);
  if (err instanceof Anthropic.APIError) return new AIError("provider_error", `HTTP ${err.status}: ${err.message}`);
  return new AIError("provider_error", err instanceof Error ? err.message : String(err));
}

export class AnthropicProvider implements AIProvider {
  readonly name = "anthropic" as const;
  readonly isDemo = false;
  private client: Anthropic;

  constructor(
    apiKey: string,
    readonly model: string = DEFAULT_ANTHROPIC_MODEL,
    timeoutMs = 90_000,
    client?: Anthropic,
  ) {
    this.client = client ?? new Anthropic({ apiKey, timeout: timeoutMs, maxRetries: 1 });
  }

  private async call<S extends z.ZodType>(system: string, user: string, schema: S): Promise<unknown> {
    try {
      const response = await this.client.beta.messages.parse({
        model: this.model,
        max_tokens: 16000,
        system,
        messages: [{ role: "user", content: user }],
        output_config: { format: betaZodOutputFormat(schema), effort: "medium" },
        ...(FALLBACK_MODELS.has(this.model)
          ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
          : {}),
      });
      if (response.stop_reason === "refusal") throw new AIError("refused", JSON.stringify(response.stop_details));
      if (response.stop_reason === "max_tokens") throw new AIError("invalid_response", "Output truncated (max_tokens)");
      if (response.parsed_output == null) throw new AIError("invalid_response", "Structured output missing");
      return response.parsed_output;
    } catch (err) {
      throw mapAnthropicError(err);
    }
  }

  async analyze(req: Parameters<AIProvider["analyze"]>[0]) {
    return validateAnalysis(await this.call(ANALYSIS_SYSTEM, analysisUserPrompt(req), AnalysisResultSchema), req.title);
  }

  async generate(...[req, analysis]: Parameters<AIProvider["generate"]>) {
    return validateGeneration(
      await this.call(GENERATION_SYSTEM, generationUserPrompt(req, analysis), GenerationResultSchema),
    );
  }
}
