import { describe, expect, it, vi } from "vitest";
import { setProviderForTests } from "@/lib/ai";
import { AIError } from "@/lib/ai/errors";
import * as projects from "@/app/api/projects/route";
import * as projectReqs from "@/app/api/projects/[id]/requirements/route";
import * as projectTests from "@/app/api/projects/[id]/test-cases/route";
import * as traceability from "@/app/api/projects/[id]/traceability/route";
import * as exportRoute from "@/app/api/projects/[id]/export/route";
import * as requirement from "@/app/api/requirements/[id]/route";
import * as analyze from "@/app/api/requirements/[id]/analyze/route";
import * as generate from "@/app/api/requirements/[id]/generate/route";
import * as testCase from "@/app/api/test-cases/[id]/route";
import * as status from "@/app/api/status/route";
import { fakeProvider, validAnalysis } from "../fixtures";

const url = (p: string) => `http://localhost${p}`;
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const send = (method: string, p: string, body?: unknown) =>
  new Request(url(p), { method, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });

async function seed() {
  const p = await (await projects.POST(send("POST", "/api/projects", { name: "Demo" }), undefined as never)).json();
  const r = await (
    await projectReqs.POST(send("POST", "/", { title: "Password reset", description: "As a registered user, I want to reset my password." }), ctx(p.id))
  ).json();
  return { p, r };
}

vi.spyOn(console, "error").mockImplementation(() => {});
vi.spyOn(console, "warn").mockImplementation(() => {});

describe("input validation", () => {
  it("rejects empty and invalid input with 400", async () => {
    const empty = await projects.POST(send("POST", "/", { name: "  " }), undefined as never);
    expect(empty.status).toBe(400);
    expect((await empty.json()).error).toMatch(/required/);
    expect((await projects.POST(send("POST", "/", "{not json"), undefined as never)).status).toBe(400);
    const { p } = await seed();
    const shortReq = await projectReqs.POST(send("POST", "/", { title: "x", description: "short" }), ctx(p.id));
    expect(shortReq.status).toBe(400);
  });

  it("returns 404 for unknown ids", async () => {
    expect((await requirement.GET(send("GET", "/"), ctx("missing"))).status).toBe(404);
    expect((await analyze.POST(send("POST", "/"), ctx("missing"))).status).toBe(404);
    expect((await testCase.PATCH(send("PATCH", "/", { status: "approved" }), ctx("missing"))).status).toBe(404);
  });
});

describe("analysis and generation workflow", () => {
  it("analyses, generates drafts, reviews and computes coverage", async () => {
    setProviderForTests(fakeProvider());
    const { p, r } = await seed();

    const a = await analyze.POST(send("POST", "/"), ctx(r.id));
    expect(a.status).toBe(200);
    expect((await a.json()).result.issues).toHaveLength(validAnalysis.issues.length);
    const detail = await (await requirement.GET(send("GET", "/"), ctx(r.id))).json();
    expect(detail.analysis.provider).toBe("anthropic");

    const g = await (await generate.POST(send("POST", "/"), ctx(r.id))).json();
    expect(g.usedAnalysis).toBe(true);
    expect(g.created).toHaveLength(2);
    expect(g.created.every((c: { status: string; source: string }) => c.status === "draft" && c.source === "ai")).toBe(true);

    let rtm = await (await traceability.GET(send("GET", "/"), ctx(p.id))).json();
    expect(rtm.totals).toMatchObject({ requirements: 1, pending: 1, covered: 0, coveragePercent: 0 });

    const approve = await testCase.PATCH(send("PATCH", "/", { status: "approved" }), ctx(g.created[0].id));
    expect((await approve.json()).status).toBe("approved");
    expect((await testCase.PATCH(send("PATCH", "/", { status: "bogus" }), ctx(g.created[0].id))).status).toBe(400);
    expect((await testCase.PATCH(send("PATCH", "/", { steps: [] }), ctx(g.created[0].id))).status).toBe(400);
    await testCase.DELETE(send("DELETE", "/"), ctx(g.created[1].id));

    rtm = await (await traceability.GET(send("GET", "/"), ctx(p.id))).json();
    expect(rtm.totals).toMatchObject({ covered: 1, coveragePercent: 100, testCases: 1, approved: 1 });
  });

  it("does not pass a stale analysis to generation", async () => {
    const gen = vi.fn(async () => [{ ...(await fakeProvider().generate({ code: "", title: "", description: "" }, null))[0] }]);
    setProviderForTests(fakeProvider({ generate: gen }));
    const { r } = await seed();
    await analyze.POST(send("POST", "/"), ctx(r.id));
    await requirement.PATCH(send("PATCH", "/", { description: "A completely different requirement text" }), ctx(r.id));
    const g = await (await generate.POST(send("POST", "/"), ctx(r.id))).json();
    expect(g.usedAnalysis).toBe(false);
    expect((gen.mock.calls[0] as unknown[])[1]).toBeNull();
  });

  it("does not pass the analysis to generation after a title-only change", async () => {
    const gen = vi.fn(async () => [{ ...(await fakeProvider().generate({ code: "", title: "", description: "" }, null))[0] }]);
    setProviderForTests(fakeProvider({ generate: gen }));
    const { r } = await seed();
    await analyze.POST(send("POST", "/"), ctx(r.id));
    expect((await (await generate.POST(send("POST", "/"), ctx(r.id))).json()).usedAnalysis).toBe(true);
    await requirement.PATCH(send("PATCH", "/", { title: "A different title" }), ctx(r.id));
    expect((await (await generate.POST(send("POST", "/"), ctx(r.id))).json()).usedAnalysis).toBe(false);
  });

  it("maps AI failures to clear HTTP errors and stores nothing", async () => {
    const { p, r } = await seed();
    for (const [code, http] of [["timeout", 504], ["rate_limited", 429], ["auth", 502], ["not_configured", 503]] as const) {
      setProviderForTests(fakeProvider({ generate: async () => { throw new AIError(code); } }));
      const res = await generate.POST(send("POST", "/"), ctx(r.id));
      expect(res.status).toBe(http);
      expect((await res.json()).code).toBe(code);
    }
    expect((await (await projectTests.GET(send("GET", `/api/projects/${p.id}/test-cases`), ctx(p.id))).json())).toHaveLength(0);
  });

  it("retries once on a malformed AI response", async () => {
    let calls = 0;
    setProviderForTests(fakeProvider({ analyze: async () => { calls++; if (calls === 1) throw new AIError("invalid_response", "bad"); return validAnalysis; } }));
    const { r } = await seed();
    expect((await analyze.POST(send("POST", "/"), ctx(r.id))).status).toBe(200);
    expect(calls).toBe(2);
    calls = 0;
    setProviderForTests(fakeProvider({ analyze: async () => { calls++; throw new AIError("invalid_response", "bad"); } }));
    const res = await analyze.POST(send("POST", "/"), ctx(r.id));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/unexpected format/);
    expect(calls).toBe(2);
  });

  it("reports demo mode via /api/status", async () => {
    setProviderForTests(null);
    const prev = { ...process.env };
    delete process.env.ANTHROPIC_API_KEY; delete process.env.OPENAI_API_KEY; delete process.env.OPENAI_BASE_URL; delete process.env.AI_PROVIDER;
    const s = await (await status.GET()).json();
    process.env = prev;
    expect(s).toMatchObject({ provider: "demo", isDemo: true });
    expect(s.keyConfigured).toBeUndefined();
  });

  it("reports the configured provider without exposing the key", async () => {
    setProviderForTests(null);
    const prev = { ...process.env };
    process.env.AI_PROVIDER = "openai-compatible";
    process.env.OPENAI_API_KEY = "sk-test-secret-value";
    process.env.OPENAI_BASE_URL = "https://user:pass@example.test/v1/openai";
    process.env.AI_MODEL = "test-model";
    const text = await (await status.GET()).text();
    process.env = prev;
    expect(JSON.parse(text)).toMatchObject({ provider: "openai-compatible", model: "test-model", isDemo: false, endpoint: "example.test", keyConfigured: true });
    expect(text).not.toContain("sk-test-secret-value");
    expect(text).not.toContain("pass");
  });
});

describe("manual cases and export", () => {
  it("exports current data as CSV and JSON, honouring filters", async () => {
    setProviderForTests(fakeProvider());
    const { p, r } = await seed();
    const g = await (await generate.POST(send("POST", "/"), ctx(r.id))).json();
    await testCase.PATCH(send("PATCH", "/", { status: "approved", title: "Edited title" }), ctx(g.created[0].id));
    const manual = await projectTests.POST(
      send("POST", "/", { requirementId: r.id, title: "Manual", type: "boundary", priority: "low", steps: ["s1"], expectedResult: "ok" }),
      ctx(p.id),
    );
    expect(manual.status).toBe(201);

    const csvRes = await exportRoute.GET(send("GET", `/api/projects/${p.id}/export?format=csv`), ctx(p.id));
    expect(csvRes.headers.get("content-type")).toMatch(/text\/csv/);
    expect(csvRes.headers.get("content-disposition")).toMatch(/attachment; filename="rtta-demo-test-cases.csv"/);
    const csv = await csvRes.text();
    expect(csv.trim().split("\r\n")).toHaveLength(4); // header + 3 cases
    expect(csv).toContain("Edited title");

    const jsonRes = await exportRoute.GET(send("GET", `/api/projects/${p.id}/export?format=json&status=approved`), ctx(p.id));
    const data = JSON.parse(await jsonRes.text());
    expect(data.testCases).toHaveLength(1);
    expect(data.testCases[0]).toMatchObject({ id: "TC-001", requirementId: "REQ-001", title: "Edited title", status: "approved", editedByUser: true });

    expect((await exportRoute.GET(send("GET", `/api/projects/${p.id}/export?format=xml`), ctx(p.id))).status).toBe(400);
  });
});
