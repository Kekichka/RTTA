export type AIErrorCode =
  | "not_configured"
  | "auth"
  | "rate_limited"
  | "timeout"
  | "provider_error"
  | "invalid_response"
  | "refused";

const HTTP_STATUS: Record<AIErrorCode, number> = {
  not_configured: 503,
  auth: 502,
  rate_limited: 429,
  timeout: 504,
  provider_error: 502,
  invalid_response: 502,
  refused: 422,
};

const USER_MESSAGES: Record<AIErrorCode, string> = {
  not_configured: "The AI provider is not configured. Check the server environment variables.",
  auth: "The AI provider rejected the API key. Check the key in the server configuration.",
  rate_limited: "The AI provider rate limit was reached. Please wait a moment and try again.",
  timeout: "The AI provider did not respond in time. Please try again.",
  provider_error: "The AI provider returned an error. Please try again later.",
  invalid_response: "The AI returned a response in an unexpected format. Please try again.",
  refused: "The AI model declined to process this requirement.",
};

/** Error raised by the AI layer; `message` is safe to show to end users. */
export class AIError extends Error {
  readonly code: AIErrorCode;
  readonly status: number;
  /** Technical detail for server logs only. */
  readonly detail?: string;

  constructor(code: AIErrorCode, detail?: string, message?: string) {
    super(message ?? USER_MESSAGES[code]);
    this.name = "AIError";
    this.code = code;
    this.status = HTTP_STATUS[code];
    this.detail = detail;
  }
}

export function mapHttpStatus(status: number, detail: string): AIError {
  if (status === 401 || status === 403) return new AIError("auth", detail);
  if (status === 429) return new AIError("rate_limited", detail);
  if (status === 408 || status === 504) return new AIError("timeout", detail);
  if (status === 503 || status === 529)
    return new AIError(
      "provider_error",
      `HTTP ${status}: ${detail}`,
      "The AI provider is temporarily overloaded or unavailable. Please try again in a few minutes.",
    );
  return new AIError("provider_error", `HTTP ${status}: ${detail}`);
}
