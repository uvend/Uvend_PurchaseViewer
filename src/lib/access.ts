export const accessModules = [
  "dash",
  "tracking",
  "jobs",
  "quotes",
  "tickets",
  "comms",
  "notices",
  "departments",
  "reports",
  "logs",
  "cards",
  "people",
  "settings",
  "field",
] as const;

export type AccessModule = (typeof accessModules)[number];
export type AccessTier = "admin" | "office" | "department" | "field";

export const accessCookieName = "mra_access";
export const viewCookieName = "mra_dept_view";

export const choosableModules: AccessModule[] = ["quotes", "jobs", "notices", "comms", "tickets", "cards", "reports"];

export const moduleLabel: Record<AccessModule, string> = {
  dash: "Dash",
  tracking: "Tracking",
  jobs: "Jobs",
  quotes: "Quotes",
  tickets: "Tickets",
  comms: "Comms",
  notices: "Notices",
  departments: "Departments",
  reports: "Reports",
  logs: "Logs",
  cards: "Cards",
  people: "People",
  settings: "Settings",
  field: "Field",
};

const alwaysOn: AccessModule[] = ["settings", "field"];

export const departmentPresets: Record<string, { name: string; modules: AccessModule[] }> = {
  accounts: {
    name: "Accounts",
    modules: ["quotes", "jobs", "notices", "comms", "tickets", "cards"],
  },
  operations: {
    name: "Operations",
    modules: ["quotes", "notices", "jobs", "comms", "tickets", "reports"],
  },
  sales: {
    name: "Sales",
    modules: ["quotes", "notices", "jobs", "comms", "tickets"],
  },
};

const reservedSlugs = new Set(["admin", "officemanage", "it"]);

export type AssignmentRecord = Record<string, { name: string; modules: AccessModule[] }>;

export type AccessToken = {
  userId: string;
  tier: AccessTier;
  slug: string | null;
  departmentName: string | null;
  modules: AccessModule[];
  assignments: AssignmentRecord;
  exp: number;
};

export type EffectiveAccess = {
  tier: AccessTier;
  slug: string | null;
  view: string | null;
  modules: AccessModule[];
  departmentLabel: string;
};

export function loginKey(username: string | null | undefined) {
  const value = username?.trim().toLowerCase() ?? "";
  const at = value.lastIndexOf("@");
  if (at <= 0 || at === value.length - 1) {
    return null;
  }
  return value.slice(at + 1);
}

export function slugifyDepartment(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 32);
}

export function loginLocalPart(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[^a-z0-9._-]/g, "")
    .slice(0, 32);
}

export function isReservedSlug(slug: string) {
  return reservedSlugs.has(slug);
}

export function withAlways(modules: AccessModule[]) {
  const picked = new Set<AccessModule>(modules);
  alwaysOn.forEach((module) => picked.add(module));
  return accessModules.filter((module) => picked.has(module));
}

export function normalizeModules(values: string[] | undefined, fallback: AccessModule[]) {
  const allowed = new Set<string>(accessModules);
  const picked = (values ?? []).filter((value): value is AccessModule => allowed.has(value));
  return withAlways(picked.length > 0 ? picked : fallback);
}

export function baseAccess(username: string, role: string) {
  const key = loginKey(username);
  const officeModules = withAlways(accessModules.filter((module) => module !== "people"));

  if (key === "admin" || key === "it") {
    return { tier: "admin" as const, slug: key, departmentName: key === "it" ? "IT" : "Admin", modules: withAlways([...accessModules]) };
  }

  if (key === "officemanage") {
    return { tier: "office" as const, slug: key, departmentName: "Office", modules: officeModules };
  }

  if (key && departmentPresets[key]) {
    return {
      tier: "department" as const,
      slug: key,
      departmentName: departmentPresets[key].name,
      modules: withAlways(departmentPresets[key].modules),
    };
  }

  if (key && role !== "ADMIN") {
    return { tier: "department" as const, slug: key, departmentName: key, modules: withAlways([]) };
  }

  if (role === "ADMIN") {
    return { tier: "admin" as const, slug: key === "admin" || key === "it" ? key : null, departmentName: "Admin", modules: withAlways([...accessModules]) };
  }

  if (role === "OFFICE_USER") {
    return { tier: "office" as const, slug: null, departmentName: "Office", modules: officeModules };
  }

  return { tier: "field" as const, slug: null, departmentName: "Field", modules: withAlways([]) };
}

export function fallbackAccess(role: string | null | undefined): EffectiveAccess {
  if (role === "ADMIN") {
    return { tier: "admin", slug: null, view: null, modules: withAlways([...accessModules]), departmentLabel: "Admin" };
  }
  if (role === "OFFICE_USER") {
    return {
      tier: "office",
      slug: null,
      view: null,
      modules: withAlways(accessModules.filter((module) => module !== "people")),
      departmentLabel: "Office",
    };
  }
  return { tier: "field", slug: null, view: null, modules: withAlways([]), departmentLabel: "Field" };
}

export function applyView(token: Omit<AccessToken, "exp">, view: string | null | undefined): EffectiveAccess {
  const slug = view?.trim().toLowerCase() ?? "";
  const assigned = slug ? token.assignments[slug] : undefined;

  if ((token.tier === "admin" || token.tier === "office") && assigned) {
    return {
      tier: token.tier,
      slug: token.slug,
      view: slug,
      modules: withAlways(assigned.modules),
      departmentLabel: assigned.name,
    };
  }

  return {
    tier: token.tier,
    slug: token.slug,
    view: null,
    modules: withAlways(token.modules),
    departmentLabel: token.departmentName || (token.tier === "admin" ? "Admin" : token.tier === "office" ? "Office" : "Field"),
  };
}

export function moduleForPath(pathname: string): AccessModule | null {
  if (pathname === "/quotes" || pathname.startsWith("/quotes/")) {
    return "quotes";
  }
  if (pathname === "/settings" || pathname.startsWith("/settings/") || pathname === "/admin/settings" || pathname.startsWith("/admin/settings/")) {
    return "settings";
  }
  if (
    pathname === "/" ||
    pathname === "/purchase" ||
    pathname.startsWith("/purchase/") ||
    pathname === "/installations" ||
    pathname.startsWith("/installations/") ||
    pathname === "/invoices" ||
    pathname.startsWith("/invoices/") ||
    pathname === "/tickets" ||
    pathname.startsWith("/tickets/")
  ) {
    return "field";
  }
  if (pathname === "/admin") {
    return "dash";
  }
  if (pathname.startsWith("/admin/tracking")) {
    return "tracking";
  }
  if (pathname.startsWith("/admin/jobs")) {
    return "jobs";
  }
  if (pathname.startsWith("/admin/tickets")) {
    return "tickets";
  }
  if (pathname.startsWith("/admin/communications/notices")) {
    return "notices";
  }
  if (pathname.startsWith("/admin/communications/departments")) {
    return "departments";
  }
  if (pathname.startsWith("/admin/communications")) {
    return "comms";
  }
  if (pathname.startsWith("/admin/reports")) {
    return "reports";
  }
  if (pathname.startsWith("/admin/logs")) {
    return "logs";
  }
  if (pathname.startsWith("/admin/cards")) {
    return "cards";
  }
  if (pathname.startsWith("/admin/users") || pathname.startsWith("/admin/configure")) {
    return "people";
  }
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return "dash";
  }
  return null;
}

export function pathAllowed(pathname: string, modules: AccessModule[]) {
  const module = moduleForPath(pathname);
  return !module || modules.includes(module);
}

export function homeFor(modules: AccessModule[]) {
  const order: [AccessModule, string][] = [
    ["dash", "/admin"],
    ["quotes", "/quotes"],
    ["jobs", "/admin/jobs"],
    ["notices", "/admin/communications/notices"],
    ["comms", "/admin/communications"],
    ["tickets", "/admin/tickets"],
    ["cards", "/admin/cards"],
    ["reports", "/admin/reports"],
    ["tracking", "/admin/tracking"],
    ["logs", "/admin/logs"],
    ["departments", "/admin/communications/departments"],
    ["people", "/admin/users"],
    ["settings", "/settings"],
    ["field", "/"],
  ];

  for (const [module, href] of order) {
    if (modules.includes(module)) {
      return href;
    }
  }

  return "/";
}

export function seesCompanyPurchases(tier: AccessTier, modules: AccessModule[]) {
  return tier === "admin" || tier === "office" || modules.includes("tracking") || modules.includes("reports");
}

export function departmentTone(label: string) {
  const key = label.trim().toLowerCase();
  if (key === "accounts") {
    return "bg-emerald-400";
  }
  if (key === "operations") {
    return "bg-sky-400";
  }
  if (key === "sales") {
    return "bg-amber-400";
  }
  if (key === "office") {
    return "bg-primary";
  }
  return "bg-white";
}
