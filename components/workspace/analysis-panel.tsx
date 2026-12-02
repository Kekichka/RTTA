"use client";

import { AlertTriangle, CheckCircle2, HelpCircle, Lightbulb, ListChecks, Quote } from "lucide-react";
import { ISSUE_CATEGORY_LABELS, type Analysis } from "@/lib/domain";
import { Badge, cx } from "../ui";

const SEVERITY_TONE = { high: "rose", medium: "amber", low: "neutral" } as const;

function Section({ icon, title, count, children }: { icon: React.ReactNode; title: string; count?: number; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
        <span className="text-emerald-400">{icon}</span>
        {title}
        {count !== undefined && <span className="text-zinc-500 font-normal">({count})</span>}
      </h3>
      {children}
    </section>
  );
}

const List = ({ items, empty }: { items: string[]; empty: string }) =>
  items.length === 0 ? (
    <p className="text-sm text-zinc-500">{empty}</p>
  ) : (
    <ul className="space-y-2">
      {items.map((x, i) => (
        <li key={i} className="flex gap-2.5 text-sm leading-relaxed text-zinc-300">
          <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-emerald-400" />
          {x}
        </li>
      ))}
    </ul>
  );

export function AnalysisPanel({ analysis, stale }: { analysis: Analysis; stale: boolean }) {
  const r = analysis.result;
  return (
    <div className="space-y-7" data-testid="analysis-panel">
      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
        {analysis.isDemo ? (
          <Badge tone="amber" title="Rule-based keyword heuristics — not produced by an AI model">Demo analysis · not AI</Badge>
        ) : (
          <Badge tone="violet">AI analysis · {analysis.model}</Badge>
        )}
        <span>{new Date(analysis.createdAt).toLocaleString()}</span>
        {stale && <Badge tone="amber">Requirement changed since this analysis — re-run it</Badge>}
      </div>

      <p className="text-sm leading-relaxed text-zinc-300">{r.summary}</p>

      <Section icon={<AlertTriangle className="h-4 w-4" />} title="Issues found" count={r.issues.length}>
        {r.issues.length === 0 ? (
          <p className="text-sm text-zinc-500">No issues were reported.</p>
        ) : (
          <ul className="space-y-2.5">
            {r.issues.map((issue, i) => (
              <li key={i} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                <div className="mb-1.5 flex flex-wrap items-center gap-2">
                  <Badge tone={SEVERITY_TONE[issue.severity]}>{issue.severity}</Badge>
                  <span className="text-xs font-medium text-zinc-400">{ISSUE_CATEGORY_LABELS[issue.category]}</span>
                </div>
                {issue.excerpt && (
                  <p className="mb-1 flex gap-1.5 text-xs italic text-zinc-500">
                    <Quote className="h-3 w-3 shrink-0 mt-0.5" />“{issue.excerpt}”
                  </p>
                )}
                <p className="text-sm leading-relaxed text-zinc-200">{issue.description}</p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <div className="grid gap-7 md:grid-cols-2">
        <Section icon={<HelpCircle className="h-4 w-4" />} title="Questions for the product owner" count={r.questions.length}>
          <List items={r.questions} empty="No open questions." />
        </Section>
        <Section icon={<Lightbulb className="h-4 w-4" />} title="Assumptions (not stated in the requirement)" count={r.assumptions.length}>
          <List items={r.assumptions} empty="No assumptions were needed." />
        </Section>
      </div>

      <Section icon={<CheckCircle2 className="h-4 w-4" />} title="Suggested improved wording">
        <p className={cx("whitespace-pre-wrap rounded-xl border border-emerald-500/15 bg-emerald-500/[0.04] p-4 text-sm leading-relaxed text-zinc-200")}>
          {r.improvedRequirement || "—"}
        </p>
        <p className="text-xs text-zinc-500">Suggestion only — the original requirement is not changed. [TBD] marks information that must be clarified.</p>
      </Section>

      <Section icon={<ListChecks className="h-4 w-4" />} title="Suggested acceptance criteria" count={r.acceptanceCriteria.length}>
        <List items={r.acceptanceCriteria} empty="No acceptance criteria suggested." />
      </Section>
    </div>
  );
}
