import { TestCaseCreateSchema } from "@/lib/domain";
import { filterFromUrl, handle, json, parseBody, type IdCtx } from "@/lib/http";
import * as repo from "@/lib/repo";

export const GET = handle(async (req, { params }: IdCtx) =>
  json(repo.listTestCases((await params).id, filterFromUrl(req.url))),
);

export const POST = handle(async (req, { params }: IdCtx) => {
  const { id } = await params;
  const input = await parseBody(req, TestCaseCreateSchema);
  return json(repo.createManualTestCase(id, input), 201);
});
