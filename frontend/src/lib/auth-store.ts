import { create } from "zustand";

export interface User {
  id: string;
  email: string;
  full_name: string;
  locale: string;
  is_platform_admin?: boolean;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  role: string;
  is_demo: boolean;
  default_locale: string;
  timezone: string;
}

const RESTRICTED_OPERATOR_ROLES = new Set([
  "warehouse_operator",
  "operator",
  "picker",
  "packer",
  "viewer",
]);

/** Returns false for warehouse floor operators so financial stock values stay hidden. */
export function canViewFinancials(role?: string | null): boolean {
  if (!role) return true;
  return !RESTRICTED_OPERATOR_ROLES.has(role.toLowerCase());
}

interface AuthState {
  user: User | null;
  organizations: Organization[];
  activeOrgId: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;

  setAuth: (data: {
    access_token: string;
    refresh_token: string;
    user: User;
    organizations: Organization[];
    active_organization_id: string | null;
  }) => void;
  setActiveOrg: (orgId: string) => void;
  logout: () => void;
  hydrate: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  organizations: [],
  activeOrgId: null,
  isAuthenticated: false,
  isLoading: true,

  setAuth: (data) => {
    localStorage.setItem("wt_access_token", data.access_token);
    localStorage.setItem("wt_refresh_token", data.refresh_token);
    localStorage.setItem("wt_org_id", data.active_organization_id || "");
    localStorage.setItem("wt_user", JSON.stringify(data.user));
    localStorage.setItem("wt_orgs", JSON.stringify(data.organizations));
    set({
      user: data.user,
      organizations: data.organizations,
      activeOrgId: data.active_organization_id,
      isAuthenticated: true,
      isLoading: false,
    });
  },

  setActiveOrg: (orgId) => {
    localStorage.setItem("wt_org_id", orgId);
    set({ activeOrgId: orgId });
  },

  logout: () => {
    localStorage.removeItem("wt_access_token");
    localStorage.removeItem("wt_refresh_token");
    localStorage.removeItem("wt_org_id");
    localStorage.removeItem("wt_user");
    localStorage.removeItem("wt_orgs");
    set({
      user: null,
      organizations: [],
      activeOrgId: null,
      isAuthenticated: false,
      isLoading: false,
    });
  },

  hydrate: () => {
    try {
      const token = localStorage.getItem("wt_access_token");
      const user = localStorage.getItem("wt_user");
      const orgs = localStorage.getItem("wt_orgs");
      const orgId = localStorage.getItem("wt_org_id");
      if (token && user) {
        set({
          user: JSON.parse(user),
          organizations: orgs ? JSON.parse(orgs) : [],
          activeOrgId: orgId || null,
          isAuthenticated: true,
          isLoading: false,
        });
      } else {
        set({ isLoading: false });
      }
    } catch {
      set({ isLoading: false });
    }
  },
}));
