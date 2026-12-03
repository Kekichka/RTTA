import { RequirementInputSchema } from "@/src/domain";
import { handle, json, parseBody, type IdCtx } from "@/src/http";
import * as repo from "@/src/repo";

export const GET = handle(async (_req, { params }: IdCtx) => json(repo.listRequirements((await params).id)));

export const POST = handle(async (req, { params }: IdCtx) => {
  const { id } = await params;
  repo.requireProject(id);
  const input = await parseBody(req, RequirementInputSchema);
  return json(repo.createRequirement(id, input), 201);
});
