import { NextResponse } from "next/server";
import { z } from "zod";
import { AIError } from "./ai/errors";
import { ConflictError, NotFoundError, type TestCaseFilter } from "./repo";

export class BadRequestError extends Error {}

export function json<T>(data: T, init?: number | ResponseInit) {
  return NextResponse.json(data, typeof init === "number" ? { status: init } : init);
}

export async function parseBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new BadRequestError("Request body must be valid JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new BadRequestError(parsed.error.issues.map((i) => i.message).join("; "));
  return parsed.data;
}

/** Wraps a route handler and converts known errors into JSON responses `{ error, code }`. */
export function handle<Ctx>(fn: (req: Request, ctx: Ctx) => Promise<Response>) {
  return async (req: Request, ctx: Ctx): Promise<Response> => {
    try {
      return await fn(req, ctx);
    } catch (err) {
      if (err instanceof BadRequestError) return json({ error: err.message, code: "bad_request" }, 400);
      if (err instanceof NotFoundError) return json({ error: err.message, code: "not_found" }, 404);
      if (err instanceof ConflictError) return json({ error: err.message, code: "conflict" }, 409);
      if (err instanceof AIError) return json({ error: err.message, code: err.code }, err.status);
      console.error("[rtta] unexpected error:", err);
      return json({ error: "Unexpected server error", code: "internal" }, 500);
    }
  };
}

export type IdCtx = { params: Promise<{ id: string }> };

export function filterFromUrl(url: string): TestCaseFilter {
  const sp = new URL(url).searchParams;
  return {
    requirementId: sp.get("requirementId") || undefined,
    status: sp.get("status") || undefined,
    type: sp.get("type") || undefined,
    priority: sp.get("priority") || undefined,
  };
}
