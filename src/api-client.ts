"use client";

import type {
  AgentRun,
  Analysis,
  Project,
  ProviderStatus,
  Requirement,
  RequirementFlag,
  RequirementSummary,
  TestCase,
  TestCaseCreate,
  TestCasePatch,
} from "./domain";
import type { CoverageReport } from "./coverage";
import type { TestCaseFilter } from "./repo";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: init?.body ? { "Content-Type": "application/json" } : undefined,
      cache: "no-store",
    });
  } catch {
    throw new ApiError("Cannot reach the RTTA server. Is it running?", 0, "network");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error ?? `Request failed (${res.status})`, res.status, data?.code);
  return data as T;
}

const body = (data: unknown) => JSON.stringify(data);

export function filterQuery(filter: TestCaseFilter) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(filter)) if (v) sp.set(k, v);
  return sp.toString();
}

export const api = {
  status: () => request<ProviderStatus>("/api/status"),

  projects: () => request<Project[]>("/api/projects"),
  createProject: (data: { name: string; description?: string }) =>
    request<Project>("/api/projects", { method: "POST", body: body(data) }),
  updateProject: (id: string, data: { name?: string; description?: string }) =>
    request<Project>(`/api/projects/${id}`, { method: "PATCH", body: body(data) }),
  deleteProject: (id: string) => request<{ ok: true }>(`/api/projects/${id}`, { method: "DELETE" }),

  requirements: (projectId: string) => request<RequirementSummary[]>(`/api/projects/${projectId}/requirements`),
  requirement: (id: string) =>
    request<{ requirement: Requirement; analysis: Analysis | null; latestRun: AgentRun | null }>(`/api/requirements/${id}`),
  createRequirement: (projectId: string, data: { title: string; description: string }) =>
    request<Requirement>(`/api/projects/${projectId}/requirements`, { method: "POST", body: body(data) }),
  updateRequirement: (id: string, data: { title?: string; description?: string }) =>
    request<Requirement>(`/api/requirements/${id}`, { method: "PATCH", body: body(data) }),
  deleteRequirement: (id: string) => request<{ ok: true }>(`/api/requirements/${id}`, { method: "DELETE" }),
  analyze: (id: string) => request<Analysis>(`/api/requirements/${id}/analyze`, { method: "POST" }),
  generate: (id: string) =>
    request<{ created: TestCase[]; replaced: number; usedAnalysis: boolean; run: AgentRun; flag: RequirementFlag | null }>(`/api/requirements/${id}/generate`, {
      method: "POST",
    }),

  testCases: (projectId: string, filter: TestCaseFilter = {}) =>
    request<TestCase[]>(`/api/projects/${projectId}/test-cases?${filterQuery(filter)}`),
  createTestCase: (projectId: string, data: TestCaseCreate) =>
    request<TestCase>(`/api/projects/${projectId}/test-cases`, { method: "POST", body: body(data) }),
  updateTestCase: (id: string, data: TestCasePatch) =>
    request<TestCase>(`/api/test-cases/${id}`, { method: "PATCH", body: body(data) }),
  deleteTestCase: (id: string) => request<{ ok: true }>(`/api/test-cases/${id}`, { method: "DELETE" }),

  traceability: (projectId: string) => request<CoverageReport>(`/api/projects/${projectId}/traceability`),
  exportUrl: (projectId: string, format: "csv" | "json", filter: TestCaseFilter = {}) => {
    const q = filterQuery(filter);
    return `/api/projects/${projectId}/export?format=${format}${q ? `&${q}` : ""}`;
  },
};
