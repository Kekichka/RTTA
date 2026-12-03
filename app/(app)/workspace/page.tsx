"use client";

import { AlertTriangle, ArrowRight, Check, FileText, Pencil, Plus, Sparkles, Trash2, Wand2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { PageHeading, RequireProject } from "@/components/app-shell";
import { SourceBadge, StatusBadge, TypeBadge, VerifiedBadge } from "@/components/brand";
import { useProjects } from "@/components/project-context";
import { Badge, Button, Card, EmptyState, ErrorNotice, Spinner, cx, useConfirm, useToast } from "@/components/ui";
import { AnalysisPanel, ImprovedSpecPanel } from "@/components/workspace/analysis-panel";
import { TbdText } from "@/components/workspace/tbd-text";
import { RequirementForm } from "@/components/workspace/requirement-form";
import { api } from "@/src/api-client";
import { FLAG_KIND_LABELS, type AgentRun, type Analysis, type Requirement, type RequirementSummary, type TestCase } from "@/src/domain";
import { isAnalysisStale, outdatedGeneratedCases } from "@/src/staleness";

export default function WorkspacePage() {
  return (
    <>
      <PageHeading title="Workspace" subtitle="Add requirements, analyse them with AI and generate test cases." />
      <RequireProject>{(projectId) => (
        <Suspense fallback={<Spinner />}>
          <Workspace key={projectId} projectId={projectId} />
        </Suspense>
      )}</RequireProject>
    </>
  );
}

type Mode = "view" | "new" | "edit";

function Workspace({ projectId }: { projectId: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const selectedId = params.get("req");
  const toast = useToast();

  const [requirements, setRequirements] = useState<RequirementSummary[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [modeState, setMode] = useState<Mode>("view");

  const loadList = useCallback(async () => {
    try {
      const list = await api.requirements(projectId);
      setListError(null);
      setRequirements(list);
    } catch (e) {
      setListError((e as Error).message);
    }
  }, [projectId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the request resolves
    loadList();
  }, [loadList]);

  // With no requirements the form for a new one is shown directly.
  const mode: Mode = requirements?.length === 0 ? "new" : modeState;

  const navigate = useCallback(
    (id: string | null) => router.replace(id ? `/workspace?req=${id}` : "/workspace", { scroll: false }),
    [router],
  );
  const select = (id: string | null) => {
    setMode("view");
    navigate(id);
  };

  // Keep the selection valid for the current project.
  useEffect(() => {
    if (!requirements || requirements.length === 0) return;
    if (!selectedId || !requirements.some((r) => r.id === selectedId)) navigate(requirements[0].id);
  }, [requirements, selectedId, navigate]);

  const create = async (data: { title: string; description: string }) => {
    const r = await api.createRequirement(projectId, data);
    toast(`${r.code} created`, "success");
    await loadList();
    select(r.id);
  };

  const current = requirements?.find((r) => r.id === selectedId) ?? null;

  return (
    <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
      <Card className="h-fit lg:sticky lg:top-24">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <h2 className="text-sm font-semibold text-white">
            Requirements {requirements && <span className="text-zinc-500 font-normal">({requirements.length})</span>}
          </h2>
          <Button size="sm" variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setMode("new")}>New</Button>
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-2">
          {listError && <ErrorNotice message={listError} onRetry={loadList} />}
          {!requirements && !listError && <div className="p-3"><Spinner /></div>}
          {requirements?.length === 0 && <p className="px-3 py-6 text-center text-sm text-zinc-500">No requirements yet.</p>}
          <ul className="space-y-1">
            {requirements?.map((r) => (
              <li key={r.id}>
                <button
                  onClick={() => select(r.id)}
                  className={cx(
                    "w-full rounded-xl px-3 py-2.5 text-left transition-colors",
                    r.id === selectedId && mode !== "new" ? "bg-emerald-500/10 ring-1 ring-emerald-500/30" : "hover:bg-white/[0.04]",
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-emerald-400">{r.code}</span>
                    <span className="truncate text-sm font-medium text-white">{r.title}</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] text-zinc-500">
                    {r.analysisStale ? (
                      <span className="text-amber-300/90" title="The requirement changed after the last analysis">Analysis outdated</span>
                    ) : (
                      <span className={r.hasAnalysis ? "text-emerald-400/80" : ""}>{r.hasAnalysis ? "Analysed" : "Not analysed"}</span>
                    )}
                    <span>·</span>
                    <span>{r.testCaseCount} test{r.testCaseCount === 1 ? "" : "s"}</span>
                    <span>·</span>
                    <span className={r.approvedCount > 0 ? "text-emerald-400/80" : ""}>{r.approvedCount} approved</span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </Card>

      <div className="min-w-0 space-y-6">
        {mode === "new" ? (
          <Card className="p-5 sm:p-6 fade-in">
            <h2 className="mb-1 text-lg font-semibold text-white">New requirement</h2>
            <p className="mb-5 text-sm text-zinc-400">It will get an ID such as REQ-001 and can be analysed right after saving.</p>
            <RequirementForm
              submitLabel="Save requirement"
              showExample
              onSubmit={create}
              onCancel={requirements && requirements.length > 0 ? () => setMode("view") : undefined}
            />
          </Card>
        ) : current ? (
          <RequirementDetail
            key={current.id}
            requirementId={current.id}
            editing={mode === "edit"}
            setEditing={(v) => setMode(v ? "edit" : "view")}
            onChanged={loadList}
            onDeleted={async () => { await loadList(); select(null); }}
          />
        ) : (
          requirements && requirements.length > 0 && <Spinner />
        )}
      </div>
    </div>
  );
}

type Tab = "analysis" | "spec" | "tests";
const TABS: Tab[] = ["analysis", "spec", "tests"];

function Step({
  n,
  label,
  done,
  active,
  href,
  onClick,
}: {
  n: number;
  label: string;
  done: boolean;
  active?: boolean;
  href?: string;
  onClick?: () => void;
}) {
  const inner = (
    <>
      <span
        className={cx(
          "flex h-6 w-6 items-center justify-center rounded-lg text-xs font-bold",
          done ? "bg-emerald-500 text-black" : active ? "border border-emerald-500/60 text-emerald-300" : "border border-white/15 text-zinc-500",
        )}
      >
        {done ? <Check className="h-3.5 w-3.5" /> : n}
      </span>
      <span className={cx("text-xs font-medium", done || active ? "text-zinc-200" : "text-zinc-500")}>{label}</span>
    </>
  );
  const cls = "flex items-center gap-2 rounded-lg px-1.5 py-1 -mx-1.5 transition-colors hover:bg-white/[0.05] focus-visible:outline focus-visible:outline-emerald-500/60";
  if (href) return <Link href={href} className={cls} title={`Open ${label}`}>{inner}{<ArrowRight className="h-3 w-3 text-zinc-500" />}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cls} title={`Show ${label}`}>{inner}</button>;
  return <div className="flex items-center gap-2">{inner}</div>;
}

function TabButton({ tab, current, label, count, warn, onSelect }: { tab: Tab; current: Tab; label: string; count?: number; warn?: boolean; onSelect: (t: Tab) => void }) {
  const selected = tab === current;
  return (
    <button
      type="button"
      role="tab"
      id={`tab-${tab}`}
      aria-selected={selected}
      aria-controls={`panel-${tab}`}
      onClick={() => onSelect(tab)}
      className={cx(
        "relative flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors",
        selected ? "border-emerald-400 text-white" : "border-transparent text-zinc-400 hover:text-zinc-200",
      )}
    >
      {label}
      {count !== undefined && (
        <span className={cx("rounded-md px-1.5 py-px text-[11px] tabular-nums", selected ? "bg-emerald-500/15 text-emerald-300" : "bg-white/[0.06] text-zinc-400")}>{count}</span>
      )}
      {warn && <span className="h-1.5 w-1.5 rounded-full bg-amber-400" aria-label="out of date" />}
    </button>
  );
}

function RequirementDetail({
  requirementId,
  editing,
  setEditing,
  onChanged,
  onDeleted,
}: {
  requirementId: string;
  editing: boolean;
  setEditing: (v: boolean) => void;
  onChanged: () => Promise<void>;
  onDeleted: () => Promise<void>;
}) {
  const { activeProject, providerStatus } = useProjects();
  const toast = useToast();
  const confirm = useConfirm();
  const router = useRouter();
  const params = useSearchParams();
  const tabParam = params.get("tab") as Tab | null;
  const tab: Tab = tabParam && TABS.includes(tabParam) ? tabParam : "analysis";
  const setTab = useCallback(
    (t: Tab) => router.replace(`/workspace?req=${requirementId}&tab=${t}`, { scroll: false }),
    [router, requirementId],
  );

  const [requirement, setRequirement] = useState<Requirement | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [latestRun, setLatestRun] = useState<AgentRun | null>(null);
  const [tests, setTests] = useState<TestCase[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"analyze" | "generate" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  /** Text pre-filled into the editor by "Apply to requirement". */
  const [draftDescription, setDraftDescription] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [detail, tcs] = await Promise.all([
        api.requirement(requirementId),
        api.testCases(activeProject!.id, { requirementId }),
      ]);
      setLoadError(null);
      setRequirement(detail.requirement);
      setAnalysis(detail.analysis);
      setLatestRun(detail.latestRun);
      setTests(tcs);
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, [requirementId, activeProject]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the request resolves
    load();
  }, [load]);

  if (loadError) return <ErrorNotice message={loadError} onRetry={load} />;
  if (!requirement) return <Spinner />;

  const stale = !!analysis && isAnalysisStale(analysis, requirement);
  const outdated = new Set(outdatedGeneratedCases(tests, requirement).map((t) => t.id));
  const approved = tests.filter((t) => t.status === "approved").length;
  const modelLabel = providerStatus?.isDemo ? "the demo rule engine" : providerStatus?.model ?? "AI";
  const specCount = analysis ? analysis.result.questions.length + analysis.result.assumptions.length + analysis.result.acceptanceCriteria.length : undefined;

  const runAnalysis = async () => {
    setBusy("analyze");
    setActionError(null);
    setTab("analysis");
    try {
      setAnalysis(await api.analyze(requirement.id));
      toast("Analysis complete", "success");
      onChanged();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const runGeneration = async () => {
    const drafts = tests.filter((t) => t.status === "draft" && t.source !== "manual").length;
    if (drafts > 0) {
      const ok = await confirm({
        title: "Regenerate test cases?",
        message: `${drafts} unreviewed generated test case(s) of ${requirement.code} will be replaced. Approved, rejected and manual cases are kept.`,
        confirmLabel: "Regenerate",
      });
      if (!ok) return;
    }
    setBusy("generate");
    setActionError(null);
    setTab("tests");
    try {
      const res = await api.generate(requirement.id);
      if (res.flag) toast(`${requirement.code} was flagged: ${FLAG_KIND_LABELS[res.flag.kind]}`, "error");
      else if (res.run.stopReason === "finished")
        toast(`${res.created.length} test case(s) generated and verified — review them before use`, "success");
      else toast(`Generation stopped early (${STOP_LABELS[res.run.stopReason]}) — ${res.created.length} case(s) saved`, "error");
      await load();
      onChanged();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    const ok = await confirm({
      title: `Delete ${requirement.code}?`,
      message: `The requirement, its analysis and ${tests.length} linked test case(s) will be permanently deleted.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteRequirement(requirement.id);
      toast(`${requirement.code} deleted`, "success");
      await onDeleted();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const applySuggestion = (text: string) => {
    setDraftDescription(text);
    setEditing(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const closeEditor = () => {
    setDraftDescription(null);
    setEditing(false);
  };

  return (
    <>
      <Card className="p-5 sm:p-6 fade-in">
        {editing ? (
          <>
            <h2 className="mb-1 text-lg font-semibold text-white">Edit {requirement.code}</h2>
            {draftDescription !== null && (
              <p className="mb-4 text-sm text-amber-200/90">
                Pre-filled with the suggested wording. Replace the <span className="font-mono">[TBD: …]</span> markers with confirmed information before saving.
              </p>
            )}
            <div className={draftDescription === null ? "mt-4" : ""}>
              <RequirementForm
                key={draftDescription ?? "edit"}
                initial={{ title: requirement.title, description: draftDescription ?? requirement.description }}
                submitLabel="Save changes"
                onCancel={closeEditor}
                onSubmit={async (data) => {
                  setRequirement(await api.updateRequirement(requirement.id, data));
                  closeEditor();
                  toast("Requirement updated", "success");
                  onChanged();
                }}
              />
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <Badge tone="emerald" className="font-mono">{requirement.code}</Badge>
                <h2 className="mt-2 text-xl font-semibold text-white" data-testid="requirement-title">{requirement.title}</h2>
              </div>
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" icon={<Pencil className="h-4 w-4" />} onClick={() => setEditing(true)}>Edit</Button>
                <Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={remove} aria-label="Delete requirement" />
              </div>
            </div>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-zinc-300"><TbdText text={requirement.description} /></p>

            {(stale || outdated.size > 0) && (
              <div className="mt-5 flex flex-wrap items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.07] p-3.5" role="status" data-testid="stale-banner">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <div className="min-w-0 flex-1 space-y-1 text-sm">
                  {stale && <p className="font-medium text-amber-100">Requirement modified since last analysis — Re-analyse recommended</p>}
                  {outdated.size > 0 && (
                    <p className={stale ? "text-amber-200/80" : "font-medium text-amber-100"}>
                      {outdated.size} generated test case(s) were created before the last change — review or regenerate them.
                    </p>
                  )}
                  <p className="text-xs text-amber-200/60">Last edited {new Date(requirement.updatedAt).toLocaleString()}</p>
                </div>
                {stale && (
                  <Button size="sm" variant="secondary" icon={<Sparkles className="h-4 w-4" />} disabled={busy !== null} onClick={runAnalysis}>Re-analyse</Button>
                )}
              </div>
            )}

            <nav aria-label="Workflow" className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-white/10 pt-5">
              <Step n={1} label="Requirement" done />
              <Step n={2} label="Analysis" done={!!analysis && !stale} active={!analysis || stale} onClick={() => setTab("analysis")} />
              <Step n={3} label="Test cases" done={tests.length > 0} active={!!analysis && tests.length === 0} onClick={() => setTab("tests")} />
              <Step n={4} label="Review" done={approved > 0} active={tests.length > 0 && approved === 0} href={`/tests?requirementId=${requirement.id}`} />
            </nav>

            <div className="mt-5 flex flex-wrap gap-2">
              <Button variant={analysis && !stale ? "secondary" : "primary"} icon={<Sparkles className="h-4 w-4" />} loading={busy === "analyze"} disabled={busy !== null} onClick={runAnalysis}>
                {analysis ? "Re-analyse" : "Analyse requirement"}
              </Button>
              <Button variant={analysis && !stale && tests.length === 0 ? "primary" : "secondary"} icon={<Wand2 className="h-4 w-4" />} loading={busy === "generate"} disabled={busy !== null} onClick={runGeneration}>
                {tests.length > 0 ? "Regenerate test cases" : "Generate test cases"}
              </Button>
            </div>
            {busy && (
              <p className="mt-3 text-xs text-zinc-500" role="status">
                {busy === "analyze" ? "Analysing" : "Generating test cases"} with {modelLabel}… this can take up to a minute.
              </p>
            )}
            {!analysis && !busy && (
              <p className="mt-3 text-xs text-zinc-500">Tip: analysing first lets generation target the gaps it finds. Generation also works without it.</p>
            )}
            {stale && !busy && tests.length > 0 && (
              <p className="mt-3 text-xs text-zinc-500">The outdated analysis is not used for generation until you re-analyse.</p>
            )}
            {requirement.flag && !busy && (
              <div className="mt-4 flex items-start gap-3 rounded-xl border border-rose-500/30 bg-rose-500/[0.07] p-3.5 text-sm" role="status" data-testid="flag-banner">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
                <div className="min-w-0">
                  <p className="font-medium text-rose-100">Flagged by the generator: {FLAG_KIND_LABELS[requirement.flag.kind]}</p>
                  <p className="mt-0.5 text-rose-200/80">{requirement.flag.reason}</p>
                  <p className="mt-1 text-xs text-rose-200/60">
                    {requirement.flag.isDemo ? "Rule-based demo heuristic, not AI" : requirement.flag.model} · No test cases were generated. Edit the requirement or regenerate to override.
                  </p>
                </div>
              </div>
            )}
            {latestRun && !busy && <RunSummary run={latestRun} />}
            {actionError && <div className="mt-4"><ErrorNotice message={actionError} /></div>}
          </>
        )}
      </Card>

      <Card>
        <div role="tablist" aria-label="Requirement details" className="flex overflow-x-auto border-b border-white/10 px-2 sm:px-4">
          <TabButton tab="analysis" current={tab} label="Analysis" count={analysis?.result.issues.length} warn={stale} onSelect={setTab} />
          <TabButton tab="spec" current={tab} label="Improved spec" count={specCount} warn={stale} onSelect={setTab} />
          <TabButton tab="tests" current={tab} label="Test cases" count={tests.length} warn={outdated.size > 0} onSelect={setTab} />
        </div>

        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="p-5 sm:p-6">
          {tab === "analysis" &&
            (busy === "analyze" ? (
              <Skeleton rows={3} />
            ) : analysis ? (
              <AnalysisPanel analysis={analysis} />
            ) : (
              <EmptyState icon={<FileText className="h-6 w-6" />} title="Not analysed yet">
                The analysis highlights ambiguity, missing information, contradictions, edge cases and questions for the product owner.
              </EmptyState>
            ))}

          {tab === "spec" &&
            (busy === "analyze" ? (
              <Skeleton rows={3} />
            ) : analysis ? (
              <ImprovedSpecPanel analysis={analysis} onApply={applySuggestion} />
            ) : (
              <EmptyState icon={<FileText className="h-6 w-6" />} title="No suggestions yet">
                Run the analysis to get improved wording, questions, assumptions and acceptance criteria.
              </EmptyState>
            ))}

          {tab === "tests" && (
            <>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-zinc-400">
                  {tests.length} test case(s) linked to {requirement.code} · {approved} approved
                </p>
                {tests.length > 0 && (
                  <Link href={`/tests?requirementId=${requirement.id}`} className="flex items-center gap-1 text-sm font-medium text-emerald-400 hover:text-emerald-300">
                    Review in Test Suite <ArrowRight className="h-4 w-4" />
                  </Link>
                )}
              </div>
              {busy === "generate" ? (
                <Skeleton rows={4} />
              ) : tests.length === 0 ? (
                <p className="text-sm text-zinc-500">No test cases yet. Generated cases start as “Needs review” and must be approved by you.</p>
              ) : (
                <ul className="divide-y divide-white/[0.06]" data-testid="requirement-tests">
                  {tests.map((t) => (
                    <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5">
                      <Link href={`/tests?requirementId=${requirement.id}&tc=${t.id}`} className="font-mono text-xs text-zinc-500 hover:text-emerald-400">{t.code}</Link>
                      <span className="min-w-0 flex-1 truncate text-sm text-zinc-200">{t.title}</span>
                      {outdated.has(t.id) && <Badge tone="amber" title="Created before the requirement was last changed">Outdated</Badge>}
                      <TypeBadge type={t.type} />
                      <SourceBadge source={t.source} model={t.model} />
                      <VerifiedBadge verification={t.verification} />
                      <StatusBadge status={t.status} />
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </Card>
    </>
  );
}

const STOP_LABELS: Record<AgentRun["stopReason"], string> = {
  finished: "finished",
  flagged: "requirement flagged",
  max_steps: "step limit reached",
  token_budget: "token budget reached",
  time_budget: "time budget reached",
  no_tool_call: "model stopped using tools",
  error: "provider error",
};

/** Last agent run: stop reason, steps, tokens and verifier gate outcome. */
function RunSummary({ run }: { run: AgentRun }) {
  const ok = run.stopReason === "finished" || run.stopReason === "flagged";
  const tokens = run.budgetTokensEstimated ? `~${run.budgetTokens.toLocaleString()} tokens (estimated)` : `${run.budgetTokens.toLocaleString()} tokens`;
  return (
    <p className={cx("mt-3 text-xs", ok ? "text-zinc-500" : "text-amber-300")} data-testid="run-summary">
      Last generation run: {STOP_LABELS[run.stopReason]} · {run.steps} step(s) · {tokens} · {run.savedCount} saved,{" "}
      {run.rejectedCount} rejected by the verifier ({run.isDemo ? "rule-based demo, not AI" : run.verifierModel}) · {Math.round(run.durationMs / 1000)} s
    </p>
  );
}

const Skeleton = ({ rows }: { rows: number }) => (
  <div className="space-y-3" aria-hidden>
    {Array.from({ length: rows }, (_, i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-white/[0.04]" />)}
  </div>
);
