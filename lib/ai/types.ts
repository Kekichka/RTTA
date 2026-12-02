import type { AnalysisResult, GeneratedTestCase, ProviderStatus } from "../domain";
import type { RequirementInput } from "./prompts";

export interface AIProvider {
  readonly name: ProviderStatus["provider"];
  readonly model: string;
  /** true for the rule-based demo generator (results are NOT produced by an AI model). */
  readonly isDemo: boolean;
  analyze(req: RequirementInput): Promise<AnalysisResult>;
  generate(req: RequirementInput, analysis: AnalysisResult | null): Promise<GeneratedTestCase[]>;
}
