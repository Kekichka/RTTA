import { RequirementPatchSchema } from "@/src/domain";
import { handle, json, parseBody, type IdCtx } from "@/src/http";
import * as repo from "@/src/repo";

export const GET = handle(async (_req, { params }: IdCtx) => {
  const { id } = await params;
  return json({ requirement: repo.requireRequirement(id), analysis: repo.getLatestAnalysis(id), latestRun: repo.getLatestAgentRun(id) });
});

export const PATCH = handle(async (req, { params }: IdCtx) => {
  const patch = await parseBody(req, RequirementPatchSchema);
  return json(repo.updateRequirement((await params).id, patch));
});

export const DELETE = handle(async (_req, { params }: IdCtx) => {
  repo.deleteRequirement((await params).id);
  return json({ ok: true });
});
