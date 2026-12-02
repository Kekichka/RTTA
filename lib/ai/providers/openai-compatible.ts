import { AIError, mapHttpStatus } from "../errors";
import {
  ANALYSIS_JSON_SHAPE,
  ANALYSIS_SYSTEM,
  GENERATION_JSON_SHAPE,
  GENERATION_SYSTEM,
  analysisUserPrompt,
  generationUserPrompt,
} from "../prompts";
import type { AIProvider } from "../types";
import { extractJson, validateAnalysis, validateGeneration } from "../validate";

/**
 * Provider for any service exposing the OpenAI-style `POST /chat/completions` endpoint
 * (OpenAI, Google Gemini's OpenAI-compatible endpoint, Groq, OpenRouter, a local Ollama, …).
 * JSON mode is requested and the result is validated with zod, because schema enforcement
 * differs between these services.
 */
export class OpenAICompatibleProvider implements AIProvider {
  readonly name = "openai-compatible" as const;
  readonly isDemo = false;

  constructor(
    private apiKey: string,
    readonly model: string,
    private baseUrl = "https://api.openai.com/v1",
    private timeoutMs = 90_000,
    private fetchImpl: typeof fetch = fetch,
  ) {}

  private async complete(system: string, user: string): Promise<string> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.2,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      const name = (err as Error)?.name;
      if (name === "TimeoutError" || name === "AbortError") throw new AIError("timeout", String(err));
      throw new AIError("provider_error", `Network error: ${String(err)}`);
    }
    if (!res.ok) throw mapHttpStatus(res.status, (await res.text().catch(() => "")).slice(0, 500));

    let body: { choices?: { message?: { content?: string | null; refusal?: string | null }; finish_reason?: string }[] };
    try {
      body = await res.json();
    } catch {
      throw new AIError("invalid_response", "Provider returned non-JSON body");
    }
    const choice = body.choices?.[0];
    if (choice?.message?.refusal) throw new AIError("refused", choice.message.refusal);
    if (choice?.finish_reason === "length") throw new AIError("invalid_response", "Output truncated (length)");
    const content = choice?.message?.content;
    if (!content) throw new AIError("invalid_response", "Empty completion");
    return content;
  }

  async analyze(req: Parameters<AIProvider["analyze"]>[0]) {
    const text = await this.complete(`${ANALYSIS_SYSTEM}\n\n${ANALYSIS_JSON_SHAPE}`, analysisUserPrompt(req));
    return validateAnalysis(extractJson(text));
  }

  async generate(...[req, analysis]: Parameters<AIProvider["generate"]>) {
    const text = await this.complete(
      `${GENERATION_SYSTEM}\n\n${GENERATION_JSON_SHAPE}`,
      generationUserPrompt(req, analysis),
    );
    return validateGeneration(extractJson(text));
  }
}
