"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "@/src/api-client";
import type { Project, ProviderStatus } from "@/src/domain";

const STORAGE_KEY = "rtta.activeProjectId";

interface ProjectContextValue {
  projects: Project[];
  activeProject: Project | null;
  loading: boolean;
  error: string | null;
  providerStatus: ProviderStatus | null;
  setActiveProjectId: (id: string) => void;
  createProject: (name: string, description?: string) => Promise<Project>;
  renameProject: (id: string, name: string) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  reload: () => Promise<void>;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);

function readStoredId() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}
function storeId(id: string | null) {
  try {
    if (id) localStorage.setItem(STORAGE_KEY, id);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage unavailable — selection just won't persist */
  }
}

export function ProjectProvider({ children }: { children: ReactNode }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [providerStatus, setProviderStatus] = useState<ProviderStatus | null>(null);

  const reload = useCallback(async () => {
    try {
      const list = await api.projects();
      setError(null);
      setProjects(list);
      setActiveId((current) => {
        const wanted = current ?? readStoredId();
        const next = list.find((p) => p.id === wanted)?.id ?? list[0]?.id ?? null;
        storeId(next);
        return next;
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the request resolves
    reload();
    api.status().then(setProviderStatus).catch(() => setProviderStatus(null));
  }, [reload]);

  const setActiveProjectId = useCallback((id: string) => {
    setActiveId(id);
    storeId(id);
  }, []);

  const createProject = useCallback(async (name: string, description = "") => {
    const p = await api.createProject({ name, description });
    setProjects((list) => [...list, p]);
    setActiveProjectId(p.id);
    return p;
  }, [setActiveProjectId]);

  const renameProject = useCallback(async (id: string, name: string) => {
    const p = await api.updateProject(id, { name });
    setProjects((list) => list.map((x) => (x.id === id ? p : x)));
  }, []);

  const deleteProject = useCallback(async (id: string) => {
    await api.deleteProject(id);
    setActiveId(null);
    storeId(null);
    await reload();
  }, [reload]);

  const value = useMemo<ProjectContextValue>(
    () => ({
      projects,
      activeProject: projects.find((p) => p.id === activeId) ?? null,
      loading,
      error,
      providerStatus,
      setActiveProjectId,
      createProject,
      renameProject,
      deleteProject,
      reload,
    }),
    [projects, activeId, loading, error, providerStatus, setActiveProjectId, createProject, renameProject, deleteProject, reload],
  );

  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

export function useProjects() {
  const ctx = useContext(ProjectContext);
  if (!ctx) throw new Error("useProjects must be used inside ProjectProvider");
  return ctx;
}
