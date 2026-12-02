import type { AnalysisResult, ProviderStatus } from "../domain";
import type { RequirementInput } from "./prompts";

export interface AIProvider {
  readonly name: ProviderStatus["provider"];
  readonly model: string;
  /** true for the rule-based demo generator (results are NOT produced by an AI model). */
  readonly isDemo: boolean;
  /** Requirement analysis: one structured-output call. Test generation runs in the agent (lib/agent). */
  analyze(req: RequirementInput): Promise<AnalysisResult>;
}
