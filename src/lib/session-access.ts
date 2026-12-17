import { cookies } from "next/headers";
import {
  accessCookieName,
  accessModules,
  applyView,
  baseAccess,
  departmentPresets,
  fallbackAccess,
  homeFor,
  isReservedSlug,
  normalizeModules,
  type AccessModule,
  type AccessToken,
  type AssignmentRecord,
  viewCookieName,
  withAlways,
} from "@/lib/access";
import { getCurrentUser } from "@/lib/auth";
import { authCookieOptions, createSignedPayload, readSignedPayload, type JwtPayload } from "@/lib/jwt";
import { prisma } from "@/lib/prisma";

type SessionRecord = {
  name: string | null;
  email: string | null;
};

export async function ensureBuiltinDepartments() {
  const seeded = [
    ...Object.entries(departmentPresets).map(([slug, preset]) => ({
      slug,
      name: preset.name,
      modules: preset.modules,
    })),
    { slug: "admin", name: "Admin", modules: [...accessModules] },
    {
      slug: "officemanage",
      name: "Office",
      modules: accessModules.filter((module) => module !== "people"),
    },
  ];

  for (const preset of seeded) {
    const existing = await prisma.department.findFirst({
      where: {
        OR: [{ slug: preset.slug }, { name: { equals: preset.name, mode: "insensitive" } }],
      },
    });

    if (!existing) {
      await prisma.department.create({
        data: { name: preset.name, slug: preset.slug, modules: preset.modules },
      });
      continue;
    }

    if (existing.slug === "it") {
      continue;
    }

    await prisma.department.update({
      where: { id: existing.id },
      data: { slug: preset.slug, modules: preset.modules },
    });
  }
}

export async function buildAccess(user: { userId: string; username: string; role: string }) {
  try {
    await ensureBuiltinDepartments();
  } catch (error) {
    console.error(error);
  }

  const base = baseAccess(user.username, user.role);
  let modules = base.modules;
  let departmentName = base.departmentName;

  if (base.tier === "department" && base.slug && !departmentPresets[base.slug]) {
    const department = await prisma.department.findUnique({ where: { slug: base.slug } });
    modules = normalizeModules(department?.modules, departmentPresets.sales.modules);
    departmentName = department?.name ?? base.departmentName;
  }

  const assignments: AssignmentRecord = {};

  if (base.tier === "admin" || base.tier === "office") {
    const memberships = await prisma.departmentMembership.findMany({
      where: { userId: user.userId },
      include: { department: true },
    });

    for (const membership of memberships) {
      const slug = membership.department.slug?.toLowerCase() || "";
      if (!slug || isReservedSlug(slug)) {
        continue;
      }
      const preset = departmentPresets[slug];
      assignments[slug] = {
        name: preset?.name || membership.department.name,
        modules: withAlways(preset ? preset.modules : normalizeModules(membership.department.modules, departmentPresets.sales.modules)),
      };
    }
  }

  const token: Omit<AccessToken, "exp"> = {
    userId: user.userId,
    tier: base.tier,
    slug: base.slug,
    departmentName,
    modules,
    assignments,
  };

  return token;
}

export async function writeAccessCookie(response: { cookies: { set: (name: string, value: string, options: typeof authCookieOptions) => void } }, token: Omit<AccessToken, "exp">) {
  const signed = await createSignedPayload(token);
  response.cookies.set(accessCookieName, signed, authCookieOptions);
}

export function clearViewCookie(response: { cookies: { set: (name: string, value: string, options: typeof authCookieOptions) => void } }) {
  response.cookies.set(viewCookieName, "", { ...authCookieOptions, maxAge: 0 });
}

export async function readAccessToken(userId: string) {
  const cookieStore = await cookies();
  const token = await readSignedPayload<AccessToken>(cookieStore.get(accessCookieName)?.value);
  if (!token || token.userId !== userId || !token.tier || !Array.isArray(token.modules)) {
    return null;
  }
  return token;
}

export async function getAccess() {
  const user = await getCurrentUser();

  if (!user) {
    return { user: null as JwtPayload | null, ...fallbackAccess(null), assignments: {} as AssignmentRecord };
  }

  const cookieStore = await cookies();
  const view = cookieStore.get(viewCookieName)?.value ?? "";
  const stored = await readAccessToken(user.userId);
  const token = stored ?? (await buildAccess(user));
  const effective = applyView(token, view);

  return { user, ...effective, assignments: token.assignments };
}

export async function presentUser(user: JwtPayload, record: SessionRecord | null, token: Omit<AccessToken, "exp">, view: string) {
  const effective = applyView(token, view);

  return {
    userId: user.userId,
    username: user.username,
    role: user.role,
    name: record?.name ?? null,
    email: record?.email ?? null,
    tier: effective.tier,
    slug: effective.slug,
    view: effective.view,
    modules: effective.modules,
    home: homeFor(effective.modules),
    departmentLabel: effective.departmentLabel,
    assignments: Object.entries(token.assignments).map(([slug, assignment]) => ({
      slug,
      name: assignment.name,
    })),
  };
}

export async function requireModule(module: AccessModule) {
  const access = await getAccess();

  if (!access.user || !access.modules.includes(module)) {
    return null;
  }

  return access.user;
}
