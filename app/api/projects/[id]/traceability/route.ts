import { computeCoverage } from "@/lib/coverage";
import { handle, json, type IdCtx } from "@/lib/http";
import * as repo from "@/lib/repo";

export const GET = handle(async (_req, { params }: IdCtx) => {
  const { id } = await params;
  return json(computeCoverage(repo.listRequirements(id), repo.listTestCases(id)));
});
