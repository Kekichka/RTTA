"use client";

import { Check, ChevronDown, Download, ListChecks, Pencil, Plus, RotateCcw, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { PageHeading, RequireProject } from "@/components/app-shell";
import { PriorityBadge, SourceBadge, StatusBadge, TypeBadge, VerifiedBadge } from "@/components/brand";
import { TestCaseEditor, type EditorValues } from "@/components/tests/test-case-editor";
import { Badge, Button, Card, EmptyState, ErrorNotice, Select, Spinner, cx, useConfirm, useToast } from "@/components/ui";
import { api } from "@/lib/api-client";
import {
  PRIORITIES,
  TEST_STATUSES,
  TEST_STATUS_LABELS,
  TEST_TYPES,
  TEST_TYPE_LABELS,
  type RequirementSummary,
  type TestCase,
  type TestStatus,
} from "@/lib/domain";

export default function TestSuitePage() {
  return (
    <RequireProject>{(projectId) => (
      <Suspense fallback={<Spinner />}>
        <TestSuite key={projectId} projectId={projectId} />
      </Suspense>
    )}</RequireProject>
  );
}

const FILTER_KEYS = ["requirementId", "type", "priority", "status"] as const;
type Filter = Partial<Record<(typeof FILTER_KEYS)[number], string>>;

function TestSuite({ projectId }: { projectId: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const confirm = useConfirm();

  const filter: Filter = useMemo(
    () => Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) ?? ""]).filter(([, v]) => v)),
    [params],
  );
  const filterKey = JSON.stringify(filter);
  const [requirements, setRequirements] = useState<RequirementSummary[]>([]);
  const [tests, setTests] = useState<TestCase[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // ?tc=<id> (from Traceability / Workspace links) opens and highlights one test case.
  const focusId = params.get("tc");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(focusId ? [focusId] : []));
  const [editing, setEditing] = useState<TestCase | "new" | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const [reqs, tcs] = await Promise.all([api.requirements(projectId), api.testCases(projectId, JSON.parse(filterKey))]);
      setError(null);
      setRequirements(reqs);
      setTests(tcs);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [projectId, filterKey]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the request resolves
    load();
  }, [load]);

  const setFilter = (key: keyof Filter, value: string) => {
    const sp = new URLSearchParams(params.toString());
    if (value) sp.set(key, value);
    else sp.delete(key);
    router.replace(`/tests${sp.toString() ? `?${sp}` : ""}`, { scroll: false });
  };

  const focusLoaded = !!tests?.some((t) => t.id === focusId);
  useEffect(() => {
    if (focusLoaded && focusId) document.getElementById(`tc-${focusId}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [focusLoaded, focusId]);

  const reqById = useMemo(() => new Map(requirements.map((r) => [r.id, r])), [requirements]);
  const counts = useMemo(() => {
    const c = { draft: 0, approved: 0, rejected: 0 } as Record<TestStatus, number>;
    tests?.forEach((t) => (c[t.status] += 1));
    return c;
  }, [tests]);

  const replace = (tc: TestCase) => setTests((list) => list?.map((t) => (t.id === tc.id ? tc : t)) ?? null);

  const setStatus = async (tc: TestCase, status: TestStatus) => {
    try {
      const updated = await api.updateTestCase(tc.id, { status });
      // Keep the row visible until the next reload even if it no longer matches a status filter.
      replace(updated);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const approveAllVisible = async () => {
    const drafts = tests?.filter((t) => t.status === "draft") ?? [];
    const ok = await confirm({
      title: `Approve ${drafts.length} test case(s)?`,
      message: "Only approve cases you have actually reviewed. Approved cases count towards requirement coverage.",
      confirmLabel: "Approve all",
    });
    if (!ok) return;
    for (const tc of drafts) await setStatus(tc, "approved");
    toast(`${drafts.length} test case(s) approved`, "success");
  };

  const remove = async (tc: TestCase) => {
    const ok = await confirm({ title: `Delete ${tc.code}?`, message: `“${tc.title}” will be permanently deleted.`, confirmLabel: "Delete", danger: true });
    if (!ok) return;
    try {
      await api.deleteTestCase(tc.id);
      setTests((list) => list?.filter((t) => t.id !== tc.id) ?? null);
      toast(`${tc.code} deleted`, "success");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const save = async (values: EditorValues) => {
    if (editing === "new") {
      await api.createTestCase(projectId, values);
      toast("Manual test case added", "success");
    } else if (editing) {
      replace(await api.updateTestCase(editing.id, values));
      toast(`${editing.code} saved`, "success");
    }
    setEditing(null);
    load();
  };

  const toggle = (id: string) =>
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const hasFilter = Object.keys(filter).length > 0;

  return (
    <>
      <PageHeading
        title="Test Suite"
        subtitle="Review generated test cases. Nothing counts as covered until you approve it."
        actions={
          <>
            <Button icon={<Plus className="h-4 w-4" />} disabled={requirements.length === 0} onClick={() => setEditing("new")}>Manual case</Button>
            <div className="relative">
              <Button variant="primary" icon={<Download className="h-4 w-4" />} disabled={!tests || tests.length === 0} onClick={() => setExportOpen((o) => !o)}>
                Export <ChevronDown className="h-4 w-4" />
              </Button>
              {exportOpen && (
                <div className="absolute right-0 z-30 mt-2 w-60 rounded-xl border border-white/10 bg-[#07100a] p-1.5 shadow-2xl" onMouseLeave={() => setExportOpen(false)}>
                  {(["csv", "json"] as const).map((f) => (
                    <a key={f} href={api.exportUrl(projectId, f, filter)} download onClick={() => setExportOpen(false)} className="block rounded-lg px-3 py-2 text-sm text-zinc-200 hover:bg-white/[0.06]">
                      {f.toUpperCase()} {f === "csv" ? "(Excel, TestRail import)" : "(full structured data)"}
                    </a>
                  ))}
                  <p className="px-3 pb-1.5 pt-1 text-[11px] text-zinc-500">{hasFilter ? "Exports the currently filtered cases." : "Exports all cases of the project."}</p>
                </div>
              )}
            </div>
          </>
        }
      />

      <Card className="mb-5 p-3 sm:p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]">
          <Select aria-label="Filter by requirement" value={filter.requirementId ?? ""} onChange={(e) => setFilter("requirementId", e.target.value)}>
            <option value="">All requirements</option>
            {requirements.map((r) => <option key={r.id} value={r.id}>{r.code} — {r.title}</option>)}
          </Select>
          <Select aria-label="Filter by type" value={filter.type ?? ""} onChange={(e) => setFilter("type", e.target.value)}>
            <option value="">All types</option>
            {TEST_TYPES.map((t) => <option key={t} value={t}>{TEST_TYPE_LABELS[t]}</option>)}
          </Select>
          <Select aria-label="Filter by priority" value={filter.priority ?? ""} onChange={(e) => setFilter("priority", e.target.value)}>
            <option value="">All priorities</option>
            {PRIORITIES.map((p) => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}
          </Select>
          <Select aria-label="Filter by status" value={filter.status ?? ""} onChange={(e) => setFilter("status", e.target.value)}>
            <option value="">All statuses</option>
            {TEST_STATUSES.map((s) => <option key={s} value={s}>{TEST_STATUS_LABELS[s]}</option>)}
          </Select>
          <Button variant="ghost" disabled={!hasFilter} onClick={() => router.replace("/tests", { scroll: false })}>Clear</Button>
        </div>
      </Card>

      {tests && tests.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-sm text-zinc-400">
          <div className="flex flex-wrap gap-2">
            <span>{tests.length} shown</span>
            <Badge tone="amber">{counts.draft} need review</Badge>
            <Badge tone="emerald">{counts.approved} approved</Badge>
            <Badge tone="rose">{counts.rejected} rejected</Badge>
          </div>
          {counts.draft > 0 && (
            <Button size="sm" variant="success" icon={<Check className="h-4 w-4" />} onClick={approveAllVisible}>Approve all shown drafts</Button>
          )}
        </div>
      )}

      {error && <ErrorNotice message={error} onRetry={load} />}
      {!tests && !error && <Spinner />}
      {tests?.length === 0 && (
        <Card>
          <EmptyState
            icon={<ListChecks className="h-6 w-6" />}
            title={hasFilter ? "No test cases match these filters" : "No test cases yet"}
            action={!hasFilter && <Link href="/workspace"><Button variant="primary">Go to Workspace</Button></Link>}
          >
            {hasFilter ? "Try clearing the filters." : "Generate test cases from a requirement in the Workspace, or add a manual case."}
          </EmptyState>
        </Card>
      )}

      <ul className="space-y-2.5" data-testid="test-case-list">
        {tests?.map((tc) => {
          const req = reqById.get(tc.requirementId);
          const open = expanded.has(tc.id);
          return (
            <li key={tc.id} id={`tc-${tc.id}`} data-testid="test-case" data-focused={tc.id === focusId || undefined} className="scroll-mt-24">
              <Card className={cx("overflow-hidden transition-colors", tc.status === "rejected" && "opacity-60", tc.id === focusId && "ring-2 ring-emerald-500/60")}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                  <button onClick={() => toggle(tc.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-expanded={open}>
                    <ChevronDown className={cx("h-4 w-4 shrink-0 text-zinc-500 transition-transform", open && "rotate-180")} />
                    <span className="font-mono text-xs text-emerald-400">{tc.code}</span>
                    <span className="min-w-0 truncate text-sm font-medium text-white">{tc.title}</span>
                  </button>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <TypeBadge type={tc.type} />
                    <PriorityBadge priority={tc.priority} />
                    <SourceBadge source={tc.source} model={tc.model} />
                    <VerifiedBadge verification={tc.verification} />
                    {tc.edited && <Badge title="Modified by a reviewer after generation">Edited</Badge>}
                    <StatusBadge status={tc.status} />
                  </div>
                  <div className="flex items-center gap-1">
                    {tc.status !== "approved" && (
                      <Button size="sm" variant="success" icon={<Check className="h-4 w-4" />} onClick={() => setStatus(tc, "approved")}>Approve</Button>
                    )}
                    {tc.status !== "rejected" && (
                      <Button size="sm" variant="ghost" icon={<X className="h-4 w-4" />} onClick={() => setStatus(tc, "rejected")}>Reject</Button>
                    )}
                    {tc.status !== "draft" && (
                      <Button size="sm" variant="ghost" icon={<RotateCcw className="h-4 w-4" />} onClick={() => setStatus(tc, "draft")} aria-label="Back to review" title="Back to review" />
                    )}
                    <Button size="sm" variant="ghost" icon={<Pencil className="h-4 w-4" />} onClick={() => setEditing(tc)} aria-label={`Edit ${tc.code}`} />
                    <Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={() => remove(tc)} aria-label={`Delete ${tc.code}`} />
                  </div>
                </div>
                {open && (
                  <div className="grid gap-5 border-t border-white/[0.06] bg-black/20 px-4 py-4 text-sm md:grid-cols-2 fade-in">
                    <div className="space-y-4">
                      <Detail label="Requirement">
                        {req ? <Link className="text-emerald-400 hover:underline" href={`/workspace?req=${req.id}`}>{req.code} — {req.title}</Link> : "—"}
                      </Detail>
                      {tc.description && <Detail label="Description">{tc.description}</Detail>}
                      <Detail label="Preconditions">
                        {tc.preconditions.length ? <ul className="list-disc space-y-1 pl-4">{tc.preconditions.map((p, i) => <li key={i}>{p}</li>)}</ul> : "—"}
                      </Detail>
                      {tc.testData && <Detail label="Test data"><span className="whitespace-pre-wrap font-mono text-xs">{tc.testData}</span></Detail>}
                    </div>
                    <div className="space-y-4">
                      <Detail label="Steps">
                        <ol className="list-decimal space-y-1 pl-4">{tc.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
                      </Detail>
                      <Detail label="Expected result">{tc.expectedResult}</Detail>
                      {tc.basedOnAssumption && (
                        <p className="rounded-lg border border-amber-500/20 bg-amber-500/[0.06] px-3 py-2 text-xs text-amber-200">
                          Based on an assumption that is not stated in the requirement — verify before approving.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </Card>
            </li>
          );
        })}
      </ul>

      {editing && (
        <TestCaseEditor
          open
          onClose={() => setEditing(null)}
          testCase={editing === "new" ? null : editing}
          requirements={requirements}
          defaultRequirementId={filter.requirementId}
          onSave={save}
        />
      )}
    </>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-[11px] font-medium uppercase tracking-wider text-zinc-500">{label}</p>
      <div className="leading-relaxed text-zinc-300">{children}</div>
    </div>
  );
}
