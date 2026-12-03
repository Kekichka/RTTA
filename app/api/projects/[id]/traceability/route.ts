import { computeCoverage } from "@/src/coverage";
import { handle, json, type IdCtx } from "@/src/http";
import * as repo from "@/src/repo";

export const GET = handle(async (_req, { params }: IdCtx) => {
  const { id } = await params;
  return json(computeCoverage(repo.listRequirements(id), repo.listTestCases(id)));
});
