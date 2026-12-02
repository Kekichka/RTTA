"use client";

import { ArrowRight, Check, FileText, Pencil, Plus, Sparkles, Trash2, Wand2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { PageHeading, RequireProject } from "@/components/app-shell";
import { SourceBadge, StatusBadge, TypeBadge } from "@/components/brand";
import { useProjects } from "@/components/project-context";
import { Badge, Button, Card, EmptyState, ErrorNotice, Spinner, cx, useConfirm, useToast } from "@/components/ui";
import { AnalysisPanel } from "@/components/workspace/analysis-panel";
import { RequirementForm } from "@/components/workspace/requirement-form";
import { api } from "@/lib/api-client";
import type { Analysis, Requirement, RequirementSummary, TestCase } from "@/lib/domain";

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
                    <span className={r.hasAnalysis ? "text-emerald-400/80" : ""}>{r.hasAnalysis ? "Analysed" : "Not analysed"}</span>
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

function Step({ n, label, done, active }: { n: number; label: string; done: boolean; active?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span
        className={cx(
          "flex h-6 w-6 items-center justify-center rounded-lg text-xs font-bold",
          done ? "bg-emerald-500 text-black" : active ? "border border-emerald-500/60 text-emerald-300" : "border border-white/15 text-zinc-500",
        )}
      >
        {done ? <Check className="h-3.5 w-3.5" /> : n}
      </span>
      <span className={cx("text-xs font-medium", done || active ? "text-zinc-200" : "text-zinc-500")}>{label}</span>
    </div>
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
  const [requirement, setRequirement] = useState<Requirement | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [tests, setTests] = useState<TestCase[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"analyze" | "generate" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [detail, tcs] = await Promise.all([
        api.requirement(requirementId),
        api.testCases(activeProject!.id, { requirementId }),
      ]);
      setLoadError(null);
      setRequirement(detail.requirement);
      setAnalysis(detail.analysis);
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

  const stale = !!analysis && analysis.requirementSnapshot !== requirement.description;
  const approved = tests.filter((t) => t.status === "approved").length;
  const modelLabel = providerStatus?.isDemo ? "the demo rule engine" : providerStatus?.model ?? "AI";

  const runAnalysis = async () => {
    setBusy("analyze");
    setActionError(null);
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
    try {
      const res = await api.generate(requirement.id);
      toast(`${res.created.length} test case(s) generated — review them before use`, "success");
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

  return (
    <>
      <Card className="p-5 sm:p-6 fade-in">
        {editing ? (
          <>
            <h2 className="mb-5 text-lg font-semibold text-white">Edit {requirement.code}</h2>
            <RequirementForm
              initial={requirement}
              submitLabel="Save changes"
              onCancel={() => setEditing(false)}
              onSubmit={async (data) => {
                setRequirement(await api.updateRequirement(requirement.id, data));
                setEditing(false);
                toast("Requirement updated", "success");
                onChanged();
              }}
            />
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
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-zinc-300">{requirement.description}</p>

            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-white/10 pt-5">
              <Step n={1} label="Requirement" done />
              <Step n={2} label="Analysis" done={!!analysis && !stale} active={!analysis || stale} />
              <Step n={3} label="Test cases" done={tests.length > 0} active={!!analysis && tests.length === 0} />
              <Step n={4} label="Review" done={approved > 0} active={tests.length > 0 && approved === 0} />
            </div>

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
            {actionError && <div className="mt-4"><ErrorNotice message={actionError} /></div>}
          </>
        )}
      </Card>

      <Card className="p-5 sm:p-6">
        <h2 className="mb-5 flex items-center gap-2 text-base font-semibold text-white">
          <Sparkles className="h-4 w-4 text-emerald-400" /> Analysis
        </h2>
        {busy === "analyze" ? (
          <div className="space-y-3">{[1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-white/[0.04]" />)}</div>
        ) : analysis ? (
          <AnalysisPanel analysis={analysis} stale={stale} />
        ) : (
          <EmptyState icon={<FileText className="h-6 w-6" />} title="Not analysed yet">
            The analysis highlights ambiguity, missing information, contradictions, edge cases and questions for the product owner.
          </EmptyState>
        )}
      </Card>

      <Card className="p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Wand2 className="h-4 w-4 text-emerald-400" /> Test cases for {requirement.code}
            <span className="font-normal text-zinc-500">({tests.length})</span>
          </h2>
          {tests.length > 0 && (
            <Link href={`/tests?requirementId=${requirement.id}`} className="flex items-center gap-1 text-sm font-medium text-emerald-400 hover:text-emerald-300">
              Review in Test Suite <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
        {busy === "generate" ? (
          <div className="space-y-2">{[1, 2, 3, 4].map((i) => <div key={i} className="h-11 animate-pulse rounded-xl bg-white/[0.04]" />)}</div>
        ) : tests.length === 0 ? (
          <p className="text-sm text-zinc-500">No test cases yet. Generated cases start as “Needs review” and must be approved by you.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06]" data-testid="requirement-tests">
            {tests.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5">
                <span className="font-mono text-xs text-zinc-500">{t.code}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-zinc-200">{t.title}</span>
                <TypeBadge type={t.type} />
                <SourceBadge source={t.source} model={t.model} />
                <StatusBadge status={t.status} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
