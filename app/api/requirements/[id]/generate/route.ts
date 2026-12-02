import { handle, json, type IdCtx } from "@/lib/http";
import { generateTestCases } from "@/lib/services";

export const maxDuration = 120;

export const POST = handle(async (_req, { params }: IdCtx) => json(await generateTestCases((await params).id)));
