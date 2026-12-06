export interface CustomerRow {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  locale: string;
  marketingConsent: boolean;
  emailVerified: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  ordersCount: number;
  spentCents: number;
  lastOrderAt: string | null;
}
