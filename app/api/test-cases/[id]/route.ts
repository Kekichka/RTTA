import { TestCasePatchSchema } from "@/src/domain";
import { handle, json, parseBody, type IdCtx } from "@/src/http";
import * as repo from "@/src/repo";

export const PATCH = handle(async (req, { params }: IdCtx) => {
  const patch = await parseBody(req, TestCasePatchSchema);
  return json(repo.updateTestCase((await params).id, patch));
});

export const DELETE = handle(async (_req, { params }: IdCtx) => {
  repo.deleteTestCase((await params).id);
  return json({ ok: true });
});
