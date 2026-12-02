import { handle, json, type IdCtx } from "@/lib/http";
import { analyzeRequirement } from "@/lib/services";

export const maxDuration = 120;

export const POST = handle(async (_req, { params }: IdCtx) => json(await analyzeRequirement((await params).id)));
