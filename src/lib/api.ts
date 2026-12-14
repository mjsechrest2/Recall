import { auth } from './firebase.ts';

export async function apiFetch<T = unknown>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'RecallIntelligence');

  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  // Attach Firebase ID token if signed in via Firebase Auth
  if (auth.currentUser) {
    try {
      const token = await auth.currentUser.getIdToken();
      headers.set('Authorization', `Bearer ${token}`);
    } catch {
      // Fall back to HttpOnly session cookie if present
    }
  }

  const response = await fetch(url, {
    ...init,
    headers,
    credentials: 'include',
  });

  const contentType = response.headers.get('content-type') ?? '';
  const data = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const message =
      (data && typeof data.error === 'string' && data.error) ||
      `Request failed (${response.status})`;
    throw new Error(message);
  }

  return data as T;
}

export function safeExternalUrl(url: string | null | undefined): string {
  if (!url) return '#';
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // ignore malformed URL
  }
  return '#';
}

export function formatShortDate(input: string | Date | null | undefined): string {
  if (!input) return '—';
  const dt = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(input: string | Date | null | undefined): string {
  if (!input) return 'Never';
  const dt = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function severityTextClass(severity: string): string {
  const s = (severity || '').toLowerCase();
  if (s.includes('class i') && !s.includes('class ii') && !s.includes('class iii')) {
    return 'text-[#B91C1C] font-semibold';
  }
  if (s.includes('high')) {
    return 'text-[#B91C1C] font-semibold';
  }
  if (s.includes('class ii') || s.includes('safety')) {
    return 'text-[#B45309] font-semibold';
  }
  return 'text-[#334155] font-medium';
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: 'consumer' | 'business' | 'admin';
  region: string | null;
  phone: string | null;
}

export interface NotificationPrefs {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  pushEnabled: boolean;
  watchedCategories: string[];
  includePossibleMatches: boolean;
  familyAlertsEnabled: boolean;
}

export interface RecallSummary {
  id: number;
  recallNumber: string;
  sourceAgency: string;
  title: string;
  description?: string;
  manufacturer: string;
  brand?: string | null;
  category: string;
  productType?: string | null;
  severity: string;
  hazardDescription?: string;
  remedy?: string | null;
  geographicScope?: string | null;
  publishedAt: string;
  sourceUpdatedAt?: string | null;
  updatedAt?: string;
  officialUrl: string;
  verificationStatus?: string;
  products?: Array<{
    id: number;
    productName: string;
    brand: string | null;
    manufacturer: string | null;
    affectedModels: string | null;
    modelNumber: string | null;
    upc: string | null;
    gtin: string | null;
    serialNumberRange: string | null;
    lotNumber: string | null;
    unitsAffected: string | null;
  }>;
}

export interface RecallSourceStatus {
  id: number;
  code: string;
  name: string;
  baseUrl: string;
  apiEndpoint: string;
  description: string;
  healthStatus: string;
  lastSyncAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  totalRecords: number;
  enabled: boolean;
}
