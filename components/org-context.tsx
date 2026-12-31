'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, type AccountContext, type AccountOrganizationMembership } from '@/lib/api/client';

export const ACTIVE_ORG_STORAGE_KEY = 'stack-atlas-active-org';
export const ACTIVE_ORG_CHANGE_EVENT = 'stack-atlas:org-change';

function readStoredOrgId(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(ACTIVE_ORG_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function persistActiveOrgId(orgId: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (orgId) {
      window.localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, orgId);
    } else {
      window.localStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
    }
    window.dispatchEvent(new CustomEvent(ACTIVE_ORG_CHANGE_EVENT, { detail: { orgId } }));
  } catch {
    // Ignore storage failures in restricted browsing contexts.
  }
}

type OrgContextValue = {
  accountContext: AccountContext | null;
  organizations: readonly AccountOrganizationMembership[];
  activeOrgId: string;
  setActiveOrgId: (orgId: string) => void;
  loading: boolean;
};

const OrgContext = createContext<OrgContextValue>({
  accountContext: null,
  organizations: [],
  activeOrgId: '',
  setActiveOrgId: () => {},
  loading: false,
});

export function OrgContextProvider({ children }: { children: ReactNode }) {
  const [accountContext, setAccountContext] = useState<AccountContext | null>(null);
  const [activeOrgId, setActiveOrgIdState] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    api
      .getAccountContext({ signal: controller.signal })
      .then((loaded) => {
        if (controller.signal.aborted || !loaded?.account?.email) return;
        setAccountContext(loaded);
        const orgs = loaded.organizations ?? [];
        const stored = readStoredOrgId();
        const validStored = orgs.find((o) => o.organizationId === stored)?.organizationId;
        const resolved = validStored ?? orgs[0]?.organizationId ?? '';
        setActiveOrgIdState(resolved);
        if (resolved && resolved !== stored) {
          persistActiveOrgId(resolved);
        }
      })
      .catch(() => {
        // Unauthenticated or guest visitor — no error banner.
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncFromStorage = () => {
      const next = readStoredOrgId();
      if (next) setActiveOrgIdState(next);
    };
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === ACTIVE_ORG_STORAGE_KEY) syncFromStorage();
    };
    window.addEventListener(ACTIVE_ORG_CHANGE_EVENT, syncFromStorage);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(ACTIVE_ORG_CHANGE_EVENT, syncFromStorage);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setActiveOrgId = useCallback((orgId: string) => {
    setActiveOrgIdState(orgId);
    persistActiveOrgId(orgId);
  }, []);

  const value = useMemo<OrgContextValue>(
    () => ({
      accountContext,
      organizations: accountContext?.organizations ?? [],
      activeOrgId,
      setActiveOrgId,
      loading,
    }),
    [accountContext, activeOrgId, loading, setActiveOrgId],
  );

  return <OrgContext.Provider value={value}>{children}</OrgContext.Provider>;
}

export function useOrgContext(): OrgContextValue {
  return useContext(OrgContext);
}
