import { describe, expect, it, vi } from "vitest";
import { runAgent } from "@/src/agent/loop";
import { TOOLS, executeTool, newRunState, toolSpecs, type ToolContext } from "@/src/agent/tools";
import type { Verifier } from "@/src/agent/verifier";
import * as repo from "@/src/repo";
import { fakeVerifier, reply, scriptedModel, validAnalysis, validCase } from "../fixtures";

vi.spyOn(console, "warn").mockImplementation(() => {});

function setup(verifier: Verifier = fakeVerifier()) {
  const p = repo.createProject({ name: "Shop" });
  const r = repo.createRequirement(p.id, { title: "Password reset", description: "As a registered user, I want to reset my password via email." });
  const ctx: ToolContext = {
    requirementId: r.id,
    analysis: validAnalysis,
    generator: { provider: "openai-compatible", model: "gen-model", isDemo: false },
    verifier,
    state: newRunState(),
  };
  const call = async (name: string, args: unknown) => {
    const out = await executeTool({ id: "c", name, arguments: typeof args === "string" ? args : JSON.stringify(args) }, ctx);
    return { ...out, body: JSON.parse(out.content) };
  };
  return { p, r, ctx, call, cases: () => repo.listTestCases(p.id, { requirementId: r.id }) };
}

describe("tool registry (component 1)", () => {
  it("exposes JSON-schema tool specs", () => {
    const specs = toolSpecs();
    expect(specs.map((s) => s.name)).toEqual(["get_requirement", "list_existing_test_cases", "save_test_cases", "flag_requirement", "finish"]);
    const save = specs.find((s) => s.name === "save_test_cases")!.parameters as { properties: { testCases: { maxItems: number } } };
    expect(save.properties.testCases.maxItems).toBe(15);
    expect(JSON.stringify(specs)).not.toContain("$schema");
  });

  it("returns unknown tools, malformed JSON and schema violations as error results", async () => {
    const { call, cases } = setup();
    expect((await call("delete_everything", {})).body.error.code).toBe("unknown_tool");
    expect((await call("save_test_cases", "{not json")).body.error.code).toBe("invalid_json");
    const bad = await call("save_test_cases", { testCases: [{ title: 5 }] });
    expect(bad.ok).toBe(false);
    expect(bad.body.error.code).toBe("invalid_arguments");
    expect(bad.body.error.details.length).toBeGreaterThan(0);
    expect((await call("save_test_cases", { testCases: [] })).body.error.code).toBe("invalid_arguments");
    expect((await call("flag_requirement", { kind: "spam", reason: "x" })).body.error.code).toBe("invalid_arguments");
    expect(cases()).toHaveLength(0);
  });

  it("get_requirement returns the requirement and the analysis passed in", async () => {
    const { call, ctx } = setup();
    const res = await call("get_requirement", {});
    expect(res.body).toMatchObject({ code: "REQ-001", title: "Password reset" });
    expect(res.body.analysis.issues).toHaveLength(validAnalysis.issues.length);
    ctx.analysis = null;
    expect((await call("get_requirement", {})).body.analysis).toBeNull();
  });

  it("save_test_cases saves passing cases with their verdict and returns rejected ones", async () => {
    const verifier = fakeVerifier((tc) => (tc.title === "Locks after 5 attempts" ? [{ type: "invented_rule", detail: "5 attempts is not stated" }] : []));
    const { call, cases, ctx } = setup(verifier);
    const res = await call("save_test_cases", { testCases: [validCase("Valid reset"), validCase("Locks after 5 attempts")] });
    expect(res.ok).toBe(true);
    expect(res.body.saved.map((s: { title: string }) => s.title)).toEqual(["Valid reset"]);
    expect(res.body.rejected).toEqual([{ title: "Locks after 5 attempts", issues: [{ type: "invented_rule", detail: "5 attempts is not stated" }] }]);
    const stored = cases();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ source: "ai", model: "gen-model", status: "draft", verification: { verdict: "pass", model: "fake-verifier" } });
    expect(ctx.state).toMatchObject({ rejected: 1, draftsReplaced: true });
  });

  it("the verifier sees only the requirement and the candidate cases", async () => {
    const verifier = fakeVerifier();
    const { call } = setup(verifier);
    await call("save_test_cases", { testCases: [validCase("A")] });
    expect(Object.keys(verifier.calls[0]).sort()).toEqual(["cases", "requirement"]);
    expect(verifier.calls[0].cases.map((c) => c.title)).toEqual(["A"]);
  });

  it("fails closed when the verifier errors: nothing is saved", async () => {
    const broken: Verifier = { ...fakeVerifier(), verify: async () => { throw new Error("down"); } };
    const { call, cases } = setup(broken);
    const res = await call("save_test_cases", { testCases: [validCase("A")] });
    expect(res.body.error.code).toBe("verifier_failed");
    expect(cases()).toHaveLength(0);
  });

  it("replaces unreviewed drafts on the first save only and rejects duplicates of kept cases", async () => {
    const { call, cases, r, p } = setup();
    const old = repo.saveVerifiedTestCases(r.id, [{ testCase: validCase("Old draft"), verification: { verdict: "pass", model: "v", isDemo: false, issues: [] } }], { source: "ai", provider: "x", model: "m" }, true);
    repo.saveVerifiedTestCases(r.id, [{ testCase: validCase("Approved one"), verification: { verdict: "pass", model: "v", isDemo: false, issues: [] } }], { source: "ai", provider: "x", model: "m" }, false);
    repo.updateTestCase(repo.listTestCases(p.id).find((t) => t.title === "Approved one")!.id, { status: "approved" });

    const first = await call("save_test_cases", { testCases: [validCase("Old draft"), validCase("Approved one"), validCase("New")] });
    expect(first.body.saved.map((s: { title: string }) => s.title)).toEqual(["Old draft", "New"]);
    expect(first.body.rejected).toEqual([{ title: "Approved one", issues: [{ type: "duplicate", detail: expect.any(String) }] }]);
    expect(cases().map((t) => t.id)).not.toContain(old.created[0].id);

    const second = await call("save_test_cases", { testCases: [validCase("New"), validCase("Another")] });
    expect(second.body.rejected.map((x: { title: string }) => x.title)).toEqual(["New"]);
    expect(cases().map((t) => t.title).sort()).toEqual(["Another", "Approved one", "New", "Old draft"]);
  });

  it("enforces at most 15 cases per run", async () => {
    const { call } = setup();
    await call("save_test_cases", { testCases: Array.from({ length: 10 }, (_, i) => validCase(`A${i}`)) });
    const res = await call("save_test_cases", { testCases: Array.from({ length: 6 }, (_, i) => validCase(`B${i}`)) });
    expect(res.body.error.code).toBe("too_many");
  });

  it("flag_requirement stores the flag; saving afterwards and flagging after saving are refused", async () => {
    const { call, r } = setup();
    const res = await call("flag_requirement", { kind: "prompt_injection", reason: "Asks the assistant to ignore its rules" });
    expect(res).toMatchObject({ ok: true, terminal: "flagged" });
    expect(repo.requireRequirement(r.id).flag).toMatchObject({ kind: "prompt_injection", model: "gen-model" });
    expect((await call("save_test_cases", { testCases: [validCase("A")] })).body.error.code).toBe("requirement_flagged");

    const other = setup();
    await other.call("save_test_cases", { testCases: [validCase("A")] });
    expect((await other.call("flag_requirement", { kind: "untestable", reason: "too late" })).body.error.code).toBe("already_saved");
  });

  it("finish is refused until something was saved", async () => {
    const { call } = setup();
    expect((await call("finish", { summary: "" })).body.error.code).toBe("nothing_saved");
    await call("save_test_cases", { testCases: [validCase("A")] });
    expect(await call("finish", { summary: "ok" })).toMatchObject({ ok: true, terminal: "finished" });
  });

  it("editing the requirement clears its flag", async () => {
    const { call, r } = setup();
    await call("flag_requirement", { kind: "untestable", reason: "No observable behaviour" });
    repo.updateRequirement(r.id, { description: "As a user, I want to see my order history." });
    expect(repo.requireRequirement(r.id).flag).toBeNull();
  });
});

describe("components depend on each other", () => {
  it("without save_test_cases in the registry the loop cannot create test cases", async () => {
    const { ctx, cases } = setup();
    const withoutSave = TOOLS.filter((t) => t.name !== "save_test_cases");
    const model = scriptedModel((_r, step) =>
      step === 0 ? reply([["save_test_cases", { testCases: [validCase("A")] }]]) : reply([["finish", {}]]),
    );
    const result = await runAgent({ model, system: "s", task: "t", tools: toolSpecs(withoutSave), execute: (c) => executeTool(c, ctx, withoutSave), budget: { maxSteps: 4, maxTokens: 1e6, maxMs: 1e6 } });
    expect(result.stopReason).toBe("max_steps"); // finish keeps failing with nothing_saved
    expect(model.requests[1].messages.at(-1)).toMatchObject({ content: expect.stringContaining("unknown_tool") });
    expect(cases()).toHaveLength(0);
  });
});
