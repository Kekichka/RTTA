import { ProjectPatchSchema } from "@/src/domain";
import { handle, json, parseBody, type IdCtx } from "@/src/http";
import * as repo from "@/src/repo";

export const GET = handle(async (_req, { params }: IdCtx) => json(repo.requireProject((await params).id)));

export const PATCH = handle(async (req, { params }: IdCtx) => {
  const patch = await parseBody(req, ProjectPatchSchema);
  return json(repo.updateProject((await params).id, patch));
});

export const DELETE = handle(async (_req, { params }: IdCtx) => {
  repo.deleteProject((await params).id);
  return json({ ok: true });
});
