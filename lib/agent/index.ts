import { AnthropicChatModel, OpenAIChatModel, type ChatModel } from "../ai/chat";
import { AIError } from "../ai/errors";
import { resolveProvider } from "../ai";
import { modelForRole } from "../ai/models";
import { DemoChatModel } from "./demo-model";
import { DemoVerifier, LLMVerifier, type Verifier } from "./verifier";

export interface AgentModels {
  generator: ChatModel;
  verifier: Verifier;
}

type Env = Record<string, string | undefined>;

/**
 * Builds the generator and verifier from the model registry. The provider (and demo fallback) follows the
 * analysis provider selection; the verifier must be a different model than the generator.
 */
export function resolveAgentModels(env: Env = process.env): AgentModels {
  const { provider } = resolveProvider(env);
  if (provider.isDemo) return { generator: new DemoChatModel(), verifier: new DemoVerifier() };

  const timeout = Number(env.AI_TIMEOUT_MS) > 0 ? Number(env.AI_TIMEOUT_MS) : 90_000;
  const gen = modelForRole("generator", env);
  const ver = modelForRole("verifier", env);
  const generatorModel = env.AI_MODEL_GENERATOR || provider.model;
  if (!ver.model)
    throw new AIError("not_configured", "No verifier model: set AI_MODEL_VERIFIER", "The verifier model is not configured (AI_MODEL_VERIFIER).");
  if (ver.model === generatorModel)
    throw new AIError("not_configured", `Verifier model equals generator model (${generatorModel})`, "The verifier must use a different model than the generator (AI_MODEL_VERIFIER).");

  const make = (model: string): ChatModel =>
    provider.name === "anthropic"
      ? new AnthropicChatModel(env.ANTHROPIC_API_KEY ?? "", model, timeout)
      : new OpenAIChatModel({
          apiKey: env.OPENAI_API_KEY || "not-needed",
          model,
          baseUrl: gen.baseUrl,
          timeoutMs: timeout,
          maxOutputTokens: Number(env.AI_MAX_TOKENS) > 0 ? Number(env.AI_MAX_TOKENS) : 8192,
        });
  return { generator: make(generatorModel), verifier: new LLMVerifier(make(ver.model)) };
}

let override: AgentModels | null = null;
/** Tests inject scripted models here. */
export function setAgentModelsForTests(m: AgentModels | null) {
  override = m;
}

export function getAgentModels(): AgentModels {
  return override ?? resolveAgentModels();
}
