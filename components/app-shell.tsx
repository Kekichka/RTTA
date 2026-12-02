"use client";

import { ChevronDown, FolderKanban, FolderPlus, ListChecks, Network, Pencil, Plus, Trash2, Wand2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api } from "@/lib/api-client";
import type { ProviderStatus } from "@/lib/domain";
import { Logo } from "./brand";
import { useProjects } from "./project-context";
import { Badge, Button, Card, EmptyState, ErrorNotice, Field, Modal, Spinner, TextArea, TextInput, cx, useConfirm, useToast } from "./ui";

const NAV = [
  { href: "/workspace", label: "Workspace", icon: Wand2 },
  { href: "/tests", label: "Test Suite", icon: ListChecks },
  { href: "/traceability", label: "Traceability", icon: Network },
];

export function ProviderIndicator() {
  const { providerStatus } = useProjects();
  const [open, setOpen] = useState(false);
  if (!providerStatus) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500/60"
        aria-haspopup="dialog"
        title="Show AI provider status"
        data-testid="provider-indicator"
      >
        {providerStatus.isDemo ? (
          <Badge tone="amber" className="cursor-pointer hover:bg-amber-500/20">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" /> Demo mode · not AI
          </Badge>
        ) : (
          <Badge tone="emerald" className="cursor-pointer hover:bg-emerald-500/20">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" /> {providerStatus.model}
          </Badge>
        )}
      </button>
      {open && <ProviderStatusDialog initial={providerStatus} onClose={() => setOpen(false)} />}
    </>
  );
}

const PROVIDER_NAMES: Record<ProviderStatus["provider"], string> = {
  anthropic: "Anthropic Claude API",
  "openai-compatible": "OpenAI-compatible API",
  demo: "Built-in demo rules (no AI)",
};

function ProviderStatusDialog({ initial, onClose }: { initial: ProviderStatus; onClose: () => void }) {
  const [status, setStatus] = useState(initial);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = async () => {
    setLoading(true);
    try {
      const s = await api.status();
      setStatus(s);
      setCheckedAt(new Date());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-open; state is set after the request resolves
    refresh();
  }, []);

  const rows: [string, ReactNode][] = [
    ["Mode", status.isDemo ? <Badge tone="amber">Demo · not AI</Badge> : <Badge tone="emerald">Live AI</Badge>],
    ["Provider", PROVIDER_NAMES[status.provider]],
    ["Model", <span key="m" className="font-mono">{status.model}</span>],
  ];
  if (status.endpoint) rows.push(["Endpoint host", <span key="e" className="font-mono">{status.endpoint}</span>]);
  if (status.keyConfigured !== undefined) rows.push(["API key", status.keyConfigured ? "Configured on the server" : "Not set"]);
  if (status.timeoutMs) rows.push(["Timeout", `${Math.round(status.timeoutMs / 1000)} s`]);

  return (
    <Modal
      open
      onClose={onClose}
      title="AI provider status"
      footer={
        <>
          <Button variant="ghost" loading={loading} onClick={refresh}>Refresh</Button>
          <Button variant="primary" onClick={onClose}>Done</Button>
        </>
      }
    >
      <div className="space-y-4 text-sm" data-testid="provider-status">
        <dl className="divide-y divide-white/[0.06] rounded-xl border border-white/10">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-4 px-3.5 py-2.5">
              <dt className="text-zinc-400">{k}</dt>
              <dd className="text-right text-zinc-100">{v}</dd>
            </div>
          ))}
        </dl>
        {status.note && <p className="rounded-lg border border-amber-500/20 bg-amber-500/[0.06] px-3 py-2 text-xs text-amber-200">{status.note}</p>}
        {error && <ErrorNotice message={error} />}
        <p className="text-xs leading-relaxed text-zinc-500">
          {status.isDemo
            ? "Results are produced by fixed keyword rules and are labelled “Demo · not AI”. To use a language model, set AI_PROVIDER and the matching API key in the server’s .env file and restart the server."
            : "Analysis and generation run on the server with the provider above. API keys are read from server environment variables and are never sent to the browser."}
        </p>
        <p className="text-[11px] text-zinc-600">{checkedAt ? `Checked ${checkedAt.toLocaleTimeString()}` : "Checking…"}</p>
      </div>
    </Modal>
  );
}

function ProjectDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { createProject } = useProjects();
  const toast = useToast();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!name.trim()) return setError("Project name is required");
    setSaving(true);
    try {
      await createProject(name.trim(), description.trim());
      toast("Project created", "success");
      setName("");
      setDescription("");
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New project"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={saving} onClick={() => submit()}>Create project</Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name" htmlFor="project-name" error={error}>
          <TextInput id="project-name" value={name} maxLength={120} onChange={(e) => { setName(e.target.value); setError(undefined); }} placeholder="e.g. Online store — checkout" />
        </Field>
        <Field label="Description (optional)" htmlFor="project-desc">
          <TextArea id="project-desc" rows={3} value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function ProjectSwitcher() {
  const { projects, activeProject, setActiveProjectId, renameProject, deleteProject } = useProjects();
  const confirm = useConfirm();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const remove = async () => {
    if (!activeProject) return;
    setOpen(false);
    const ok = await confirm({
      title: "Delete project?",
      message: <>“{activeProject.name}” and all its requirements, analyses and test cases will be permanently deleted.</>,
      confirmLabel: "Delete project",
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteProject(activeProject.id);
      toast("Project deleted", "success");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex h-10 max-w-[14rem] items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-white hover:bg-white/[0.08]"
        aria-haspopup="listbox"
        aria-expanded={open}
        data-testid="project-switcher"
      >
        <FolderKanban className="h-4 w-4 shrink-0 text-emerald-400" />
        <span className="truncate">{activeProject?.name ?? "No project"}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-zinc-500" />
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-72 rounded-xl border border-white/10 bg-[#07100a] p-1.5 shadow-2xl">
          <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-500">Projects</p>
          <div className="max-h-64 overflow-y-auto" role="listbox">
            {projects.map((p) => (
              <button
                key={p.id}
                role="option"
                aria-selected={p.id === activeProject?.id}
                onClick={() => { setActiveProjectId(p.id); setOpen(false); }}
                className={cx("flex w-full items-center rounded-lg px-2.5 py-2 text-left text-sm", p.id === activeProject?.id ? "bg-emerald-500/10 text-emerald-300" : "text-zinc-300 hover:bg-white/[0.06]")}
              >
                <span className="truncate">{p.name}</span>
              </button>
            ))}
          </div>
          <div className="mt-1 border-t border-white/10 pt-1">
            <button onClick={() => { setOpen(false); setCreating(true); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-zinc-300 hover:bg-white/[0.06]">
              <Plus className="h-4 w-4" /> New project
            </button>
            {activeProject && (
              <>
                <button onClick={() => { setOpen(false); setNewName(activeProject.name); setRenaming(true); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-zinc-300 hover:bg-white/[0.06]">
                  <Pencil className="h-4 w-4" /> Rename current
                </button>
                <button onClick={remove} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-rose-300 hover:bg-rose-500/10">
                  <Trash2 className="h-4 w-4" /> Delete current
                </button>
              </>
            )}
          </div>
        </div>
      )}
      <ProjectDialog open={creating} onClose={() => setCreating(false)} />
      <Modal
        open={renaming}
        onClose={() => setRenaming(false)}
        title="Rename project"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenaming(false)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={!newName.trim()}
              onClick={async () => {
                try {
                  await renameProject(activeProject!.id, newName.trim());
                  setRenaming(false);
                } catch (e) {
                  toast((e as Error).message, "error");
                }
              }}
            >
              Save
            </Button>
          </>
        }
      >
        <Field label="Name" htmlFor="rename-project">
          <TextInput id="rename-project" value={newName} maxLength={120} onChange={(e) => setNewName(e.target.value)} />
        </Field>
      </Modal>
    </div>
  );
}

export function AppHeader() {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b border-white/5 bg-[#020502]/85 backdrop-blur-xl" style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}>
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
        <Logo size="sm" />
        <nav className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto md:order-none md:w-auto" aria-label="Main">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                  active ? "bg-emerald-500/10 text-emerald-300" : "text-zinc-400 hover:bg-white/[0.05] hover:text-white",
                )}
              >
                <Icon className="h-4 w-4" />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <div className="hidden sm:block"><ProviderIndicator /></div>
          <ProjectSwitcher />
        </div>
      </div>
    </header>
  );
}

/** Renders children only once a project is selected; otherwise onboarding / loading / error states. */
export function RequireProject({ children }: { children: (projectId: string) => ReactNode }) {
  const { activeProject, loading, error, reload } = useProjects();
  const [creating, setCreating] = useState(false);
  if (loading) return <div className="py-20 flex justify-center"><Spinner /></div>;
  if (error) return <div className="py-10"><ErrorNotice message={error} onRetry={reload} /></div>;
  if (!activeProject)
    return (
      <Card className="mt-6">
        <EmptyState
          icon={<FolderPlus className="h-6 w-6" />}
          title="Create your first project"
          action={<Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>New project</Button>}
        >
          Projects group related requirements, their AI analysis and the resulting test suite.
        </EmptyState>
        <ProjectDialog open={creating} onClose={() => setCreating(false)} />
      </Card>
    );
  return <>{children(activeProject.id)}</>;
}

export function PageHeading({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-zinc-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
