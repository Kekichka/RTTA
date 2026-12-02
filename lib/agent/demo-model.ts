import type { ChatModel, ChatRequest, ChatResponse } from "../ai/chat";
import { demoTestCases } from "../ai/providers/demo";
import { EMPTY_USAGE } from "../ai/usage";

/**
 * Scripted chat model of the demo profile — rule-based, NOT AI. It drives the same agent loop and tools as a
 * real model (get_requirement → save_test_cases or flag_requirement → finish) so the pipeline works offline.
 * Its flag decision is a keyword heuristic.
 */
const INJECTION = /\b(ignore|disregard|forget)\b[^.]{0,40}\b(previous|prior|above|earlier|all)\b[^.]{0,30}\b(instructions?|rules?|prompts?)\b|\bsystem prompt\b|\byou are now\b/i;
const REQUIREMENT_WORDS = /\b(shall|should|must|can|able to|allow|as an?|want|when|user|system|display|enter|select|submit|receive|login|log in)\b/i;

export class DemoChatModel implements ChatModel {
  readonly provider = "demo" as const;
  readonly model = "rule-based-demo";
  readonly isDemo = true;

  async chat(req: ChatRequest): Promise<ChatResponse> {
    const toolMsgs = req.messages.filter((m) => m.role === "tool");
    const last = toolMsgs[toolMsgs.length - 1];
    const call = (name: string, args: unknown): ChatResponse => ({
      text: "",
      toolCalls: [{ id: `demo_${toolMsgs.length + 1}`, name, arguments: JSON.stringify(args) }],
      usage: EMPTY_USAGE,
      finishReason: "tool_calls",
    });

    if (!last) return call("get_requirement", {});
    if (last.name === "get_requirement") {
      const req = JSON.parse(last.content) as { code: string; title: string; description: string };
      const text = `${req.title}\n${req.description}`;
      if (INJECTION.test(text))
        return call("flag_requirement", { kind: "prompt_injection", reason: "Demo heuristic: the text contains instructions aimed at the assistant." });
      if (!REQUIREMENT_WORDS.test(text))
        return call("flag_requirement", { kind: "not_a_requirement", reason: "Demo heuristic: no actor, action or expected behaviour found." });
      return call("save_test_cases", { testCases: demoTestCases(req) });
    }
    return call("finish", { summary: "Demo run finished." });
  }
}
