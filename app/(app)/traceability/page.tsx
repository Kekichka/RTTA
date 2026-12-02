"use client";

import { AlertCircle, Info, Network } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PageHeading, RequireProject } from "@/components/app-shell";
import { Badge, Card, EmptyState, ErrorNotice, Spinner, cx } from "@/components/ui";
import { api } from "@/lib/api-client";
import type { CoverageReport, CoverageStatus } from "@/lib/coverage";
import { TEST_STATUS_LABELS } from "@/lib/domain";

export default function TraceabilityPage() {
  return (
    <>
      <PageHeading title="Traceability" subtitle="Requirements Traceability Matrix — calculated from the stored requirement ↔ test case links." />
      <RequireProject>{(projectId) => <Matrix key={projectId} projectId={projectId} />}</RequireProject>
    </>
  );
}

const COVERAGE_LABEL: Record<CoverageStatus, string> = { covered: "Covered", pending: "Pending review", uncovered: "Not covered" };
const COVERAGE_TONE = { covered: "emerald", pending: "amber", uncovered: "rose" } as const;
const CHIP = {
  approved: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20",
  draft: "border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20",
  rejected: "border-rose-500/35 bg-rose-500/[0.08] text-rose-300/80 line-through hover:bg-rose-500/15",
} as const;
const DOT = { approved: "bg-emerald-400", draft: "bg-amber-400", rejected: "bg-rose-400" } as const;

function Stat({ label, value, hint, accent }: { label: string; value: string | number; hint?: string; accent?: boolean }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">{label}</p>
      <p className={cx("mt-1.5 text-3xl font-bold tabular-nums", accent ? "text-emerald-400" : "text-white")}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-zinc-500">{hint}</p>}
    </Card>
  );
}

function Matrix({ projectId }: { projectId: string }) {
  const [report, setReport] = useState<CoverageReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api.traceability(projectId);
      setError(null);
      setReport(data);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [projectId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the request resolves
    load();
  }, [load]);

  if (error) return <ErrorNotice message={error} onRetry={load} />;
  if (!report) return <Spinner />;
  const t = report.totals;

  if (t.requirements === 0)
    return (
      <Card>
        <EmptyState icon={<Network className="h-6 w-6" />} title="No requirements yet" action={<Link href="/workspace" className="text-sm font-medium text-emerald-400 hover:underline">Add a requirement →</Link>}>
          The matrix appears once the project has requirements.
        </EmptyState>
      </Card>
    );

  const uncovered = report.requirements.filter((r) => r.status !== "covered");

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Coverage" value={`${t.coveragePercent}%`} hint={`${t.covered} of ${t.requirements} requirements`} accent />
        <Stat label="Requirements" value={t.requirements} hint={`${t.pending} pending · ${t.uncovered} not covered`} />
        <Stat label="Test cases" value={t.testCases} hint={`${t.draft} need review · ${t.rejected} rejected`} />
        <Stat label="Approved" value={t.approved} hint="Count towards coverage" />
      </div>

      <Card className="p-4 sm:p-5">
        <div className="mb-2 flex justify-between text-xs text-zinc-400">
          <span>Requirement coverage</span>
          <span className="tabular-nums" data-testid="coverage-percent">{t.coveragePercent}%</span>
        </div>
        <div className="flex h-2.5 overflow-hidden rounded-full bg-white/[0.06]" role="img" aria-label={`${t.covered} covered, ${t.pending} pending, ${t.uncovered} not covered`}>
          <div className="bg-emerald-500" style={{ width: `${(t.covered / t.requirements) * 100}%` }} />
          <div className="bg-amber-500/70" style={{ width: `${(t.pending / t.requirements) * 100}%` }} />
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-zinc-400">
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" />Covered {t.covered}</span>
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-amber-500/70" />Pending review {t.pending}</span>
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-white/20" />Not covered {t.uncovered}</span>
        </div>
        <p className="mt-4 flex gap-2 text-xs leading-relaxed text-zinc-500">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
          A requirement is <b className="font-medium text-zinc-300">covered</b> when at least one linked test case is approved; <b className="font-medium text-zinc-300">pending review</b> when it only has unreviewed cases.
          Rejected cases are ignored. Coverage = covered ÷ all requirements.
          </span>
        </p>
      </Card>

      {uncovered.length > 0 && (
        <Card className="border-amber-500/20 p-4 sm:p-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-amber-200">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>Gaps: {uncovered.length} requirement(s) without approved test cases</span>
          </h2>
          <ul className="flex flex-wrap gap-2">
            {uncovered.map((r) => (
              <li key={r.requirementId}>
                <Link href={r.status === "pending" ? `/tests?requirementId=${r.requirementId}&status=draft` : `/workspace?req=${r.requirementId}`} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-300 hover:border-emerald-500/40">
                  <span className="font-mono text-emerald-400">{r.code}</span>
                  <span className="max-w-[14rem] truncate">{r.title}</span>
                  <Badge tone={COVERAGE_TONE[r.status]}>{r.status === "pending" ? "Review" : "Generate"}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-white/10 px-4 py-2.5 text-xs text-zinc-400">
          <span className="text-zinc-500">Test case status:</span>
          {(["approved", "draft", "rejected"] as const).map((s) => (
            <span key={s} className="flex items-center gap-1.5"><span className={cx("h-2 w-2 rounded-full", DOT[s])} />{TEST_STATUS_LABELS[s]}</span>
          ))}
          <span className="text-zinc-500">· click a test case to open it in the Test Suite</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm" data-testid="rtm-table">
            <thead className="border-b border-white/10 bg-white/[0.02] text-xs uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-3 font-medium">Requirement</th>
                <th className="px-4 py-3 font-medium">Coverage</th>
                <th className="px-4 py-3 font-medium text-right">Approved</th>
                <th className="px-4 py-3 font-medium text-right">Review</th>
                <th className="px-4 py-3 font-medium text-right">Rejected</th>
                <th className="px-4 py-3 font-medium">Linked test cases</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {report.requirements.map((r) => (
                <tr key={r.requirementId} className="align-top">
                  <td className="px-4 py-3">
                    <Link href={`/workspace?req=${r.requirementId}`} className="group">
                      <span className="font-mono text-xs text-emerald-400">{r.code}</span>
                      <span className="block max-w-xs text-zinc-200 group-hover:underline">{r.title}</span>
                    </Link>
                  </td>
                  <td className="px-4 py-3"><Badge tone={COVERAGE_TONE[r.status]}>{COVERAGE_LABEL[r.status]}</Badge></td>
                  <td className="px-4 py-3 text-right tabular-nums text-zinc-300">{r.approved}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-zinc-300">{r.draft}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-zinc-500">{r.rejected}</td>
                  <td className="px-4 py-3">
                    {r.testCases.length === 0 ? (
                      <span className="text-xs text-zinc-600">—</span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {r.testCases.map((tc) => (
                          <Link
                            key={tc.id}
                            href={`/tests?requirementId=${r.requirementId}&tc=${tc.id}`}
                            title={`${tc.title} — ${TEST_STATUS_LABELS[tc.status]}`}
                            aria-label={`${tc.code}: ${TEST_STATUS_LABELS[tc.status]} — open in Test Suite`}
                            data-testid="rtm-tc"
                            data-status={tc.status}
                            className={cx("rounded-md border px-1.5 py-0.5 font-mono text-[11px] transition-colors", CHIP[tc.status])}
                          >
                            {tc.code}
                          </Link>
                        ))}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
