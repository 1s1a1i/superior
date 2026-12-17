"use client";

import { createContext, useCallback, useContext, useMemo } from "react";

export interface ProjectContextValue {
  projectId: string;
  projectName: string;
  isDemo: boolean;
  canManage: boolean;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);

export function ProjectProvider({ value, children }: { value: ProjectContextValue; children: React.ReactNode }) {
  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

/**
 * Project-scoped helpers for client pages.
 * `api("/brain/pages")` → `/api/projects/<projectId>/brain/pages`
 * `href("/errors")`      → `/p/<projectId>/errors`
 *
 * `api` and `href` are referentially stable for a given projectId so they are safe in
 * useCallback/useEffect dependency arrays (no fetch loops).
 */
export function useProject() {
  const ctx = useContext(ProjectContext);
  const projectId = ctx?.projectId || "proj_superior";
  const projectName = ctx?.projectName || "Superior";
  const isDemo = ctx?.isDemo ?? true;
  const canManage = ctx?.canManage ?? false;

  const api = useCallback(
    (path: string) =>
      path ? `/api/projects/${projectId}${path.startsWith("/") ? path : `/${path}`}` : `/api/projects/${projectId}`,
    [projectId]
  );

  const href = useCallback(
    (path: string) => {
      if (!path || path === "/") return `/p/${projectId}`;
      return `/p/${projectId}${path.startsWith("/") ? path : `/${path}`}`;
    },
    [projectId]
  );

  return useMemo(
    () => ({ projectId, projectName, isDemo, canManage, api, href }),
    [projectId, projectName, isDemo, canManage, api, href]
  );
}
