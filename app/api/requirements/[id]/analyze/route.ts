import { handle, json, type IdCtx } from "@/src/http";
import { analyzeRequirement } from "@/src/services";

export const maxDuration = 120;

export const POST = handle(async (_req, { params }: IdCtx) => json(await analyzeRequirement((await params).id)));
