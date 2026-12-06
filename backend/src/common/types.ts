import type { Request } from 'express';
import type { Role, Tenant } from '@prisma/client';

export interface AuthUser {
  id: string;
  tenantId: string | null;
  role: Role;
  permissions: string[];
  email: string;
}

export interface AppRequest extends Request {
  tenant?: Tenant;
  user?: AuthUser;
  cookies: Record<string, string>;
}

/** Champ localisé : { fr: "...", en: "..." } */
export type Localized = Record<string, string>;

/** Permissions disponibles pour une collaboratrice */
export const STAFF_PERMISSIONS = [
  'catalog',
  'orders',
  'shipping',
  'agenda',
  'customers',
  'content',
  'marketing',
  'settings',
  'reports',
] as const;
export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];
