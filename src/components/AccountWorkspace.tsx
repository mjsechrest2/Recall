import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ExternalLink,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  apiFetch,
  formatDateTime,
  formatShortDate,
  safeExternalUrl,
  type NotificationPrefs,
  type RecallSummary,
  type UserProfile,
} from '../lib/api.ts';
import { signInWithGooglePopup } from '../lib/firebase.ts';
import { getCategoryLabel, RECALL_CATEGORIES } from '../shared/categories.ts';
import type { AppRoute } from './Layout.tsx';

// ============================================================
// 1. AUTHENTICATION VIEW (Email/Password + Google Firebase Auth)
// ============================================================

interface AuthViewProps {
  initialMode?: 'login' | 'register';
  onAuthSuccess: () => Promise<void>;
}

export function AuthView({ initialMode = 'login', onAuthSuccess }: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [region, setRegion] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
    setError(null);
  }, [initialMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (mode === 'register') {
        await apiFetch('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim(),
            password,
            fullName: fullName.trim(),
            region: region.trim() || undefined,
          }),
        });
      } else {
        await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim(),
            password,
          }),
        });
      }
      await onAuthSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await signInWithGooglePopup();
      await onAuthSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-14">
      <div className="bg-white border border-slate-200 rounded-md p-7 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A]">
            {mode === 'login' ? 'Sign In to Recall Intelligence' : 'Create Your Safety Account'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            {mode === 'login'
              ? 'Access your monitored products, family safety groups, and recall alerts.'
              : 'Save products you own, receive automatic recall matching, and coordinate household safety.'}
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-md text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`py-2 rounded transition-colors cursor-pointer ${
              mode === 'login' ? 'bg-white text-[#0B1F3A] shadow-xs' : 'text-slate-600'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`py-2 rounded transition-colors cursor-pointer ${
              mode === 'register' ? 'bg-white text-[#0B1F3A] shadow-xs' : 'text-slate-600'
            }`}
          >
            Create Account
          </button>
        </div>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={submitting}
          className="w-full py-2.5 px-4 text-sm font-semibold text-[#0B1F3A] bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
        >
          Continue with Google
        </button>

        <div className="relative flex items-center">
          <div className="flex-1 border-t border-slate-200" />
          <span className="px-3 text-xs text-slate-400">or with email and password</span>
          <div className="flex-1 border-t border-slate-200" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <>
              <div>
                <label htmlFor="auth-fullname" className="block text-xs font-medium text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  id="auth-fullname"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="auth-region" className="block text-xs font-medium text-slate-700 mb-1">
                  State / Region (optional)
                </label>
                <input
                  id="auth-region"
                  type="text"
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  placeholder="e.g. California"
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
                />
              </div>
            </>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 mb-1">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 mb-1">
              Password {mode === 'register' ? '(min. 8 characters)' : ''}
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={mode === 'register' ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
            />
          </div>

          {error && (
            <div className="p-3 bg-[#FEF2F2] border border-red-200 rounded-md text-xs text-[#B91C1C]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 text-sm font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] disabled:opacity-50 cursor-pointer"
          >
            {submitting
              ? 'Please wait…'
              : mode === 'login'
                ? 'Sign In'
                : 'Create Account'}
          </button>
        </form>

        <p className="text-[11px] text-slate-500 leading-relaxed">
          Passwords are salted and hashed server-side using scrypt. Sessions use HttpOnly secure cookies with CSRF protection.
        </p>
      </div>
    </div>
  );
}

// ============================================================
// 2. MY PRODUCTS VIEW
// ============================================================

interface SavedProduct {
  id: number;
  productName: string;
  brand: string | null;
  manufacturer: string | null;
  modelNumber: string | null;
  upc: string | null;
  serialNumber: string | null;
  lotNumber: string | null;
  purchaseDate: string | null;
  category: string;
  monitoringEnabled: boolean;
  familyGroupId: number | null;
  sharedWithFamily: boolean;
  lastCheckedAt: string | null;
  matchStatus: 'confirmed' | 'possible' | 'none';
  matchedRecallCount: number;
}

interface FamilyGroupSummary {
  id: number;
  name: string;
  inviteCode: string;
  isOwner: boolean;
  members: Array<{
    id: number;
    userId: number | null;
    invitedEmail: string;
    memberRole: string;
    status: string;
    receiveAlerts: boolean;
    canShareProducts: boolean;
    fullName: string | null;
  }>;
  sharedProducts: Array<{
    id: number;
    productName: string;
    brand: string | null;
    modelNumber: string | null;
    category: string;
    matchStatus: string;
    matchedRecallCount: number;
    ownerName: string;
  }>;
}

interface MyProductsViewProps {
  onRefreshHeader: () => Promise<void>;
  onNavigate: (route: AppRoute, params?: { recallId?: number }) => void;
}

export function MyProductsView({ onRefreshHeader, onNavigate }: MyProductsViewProps) {
  const [products, setProducts] = useState<SavedProduct[]>([]);
  const [familyGroups, setFamilyGroups] = useState<FamilyGroupSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [productName, setProductName] = useState('');
  const [brand, setBrand] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [modelNumber, setModelNumber] = useState('');
  const [upc, setUpc] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [lotNumber, setLotNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [category, setCategory] = useState('electronics');
  const [monitoringEnabled, setMonitoringEnabled] = useState(true);
  const [sharedWithFamily, setSharedWithFamily] = useState(false);
  const [familyGroupId, setFamilyGroupId] = useState<number | ''>('');
  const [saving, setSaving] = useState(false);

  // Quick search known products from database to prefill
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupResults, setLookupResults] = useState<RecallSummary[]>([]);
  const [checkingId, setCheckingId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [prodRes, famRes] = await Promise.all([
        apiFetch<{ products: SavedProduct[] }>('/api/products'),
        apiFetch<{ groups: FamilyGroupSummary[] }>('/api/family'),
      ]);
      setProducts(prodRes.products);
      setFamilyGroups(famRes.groups);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load saved products.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const resetForm = () => {
    setEditingId(null);
    setProductName('');
    setBrand('');
    setManufacturer('');
    setModelNumber('');
    setUpc('');
    setSerialNumber('');
    setLotNumber('');
    setPurchaseDate('');
    setCategory('electronics');
    setMonitoringEnabled(true);
    setSharedWithFamily(false);
    setFamilyGroupId('');
    setShowForm(false);
  };

  const startEdit = (p: SavedProduct) => {
    setEditingId(p.id);
    setProductName(p.productName);
    setBrand(p.brand ?? '');
    setManufacturer(p.manufacturer ?? '');
    setModelNumber(p.modelNumber ?? '');
    setUpc(p.upc ?? '');
    setSerialNumber(p.serialNumber ?? '');
    setLotNumber(p.lotNumber ?? '');
    setPurchaseDate(p.purchaseDate ?? '');
    setCategory(p.category);
    setMonitoringEnabled(p.monitoringEnabled);
    setSharedWithFamily(p.sharedWithFamily);
    setFamilyGroupId(p.familyGroupId ?? '');
    setShowForm(true);
  };

  const handleKnownProductSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupQuery.trim()) return;
    try {
      const res = await apiFetch<{ items: RecallSummary[] }>(
        `/api/recalls?q=${encodeURIComponent(lookupQuery.trim())}&pageSize=5`,
      );
      setLookupResults(res.items);
    } catch {
      setLookupResults([]);
    }
  };

  const prefillFromRecall = (r: RecallSummary) => {
    const firstProd = r.products?.[0];
    setProductName(firstProd?.productName || r.title.slice(0, 90));
    setBrand(r.brand || firstProd?.brand || '');
    setManufacturer(r.manufacturer);
    setModelNumber(firstProd?.modelNumber?.split(',')[0]?.trim() || '');
    setUpc(firstProd?.upc?.split(',')[0]?.trim() || '');
    setLotNumber(firstProd?.lotNumber?.split(',')[0]?.trim() || '');
    setCategory(r.category);
    setLookupResults([]);
    setLookupQuery('');
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        productName: productName.trim(),
        brand: brand.trim() || null,
        manufacturer: manufacturer.trim() || null,
        modelNumber: modelNumber.trim() || null,
        upc: upc.trim() || null,
        serialNumber: serialNumber.trim() || null,
        lotNumber: lotNumber.trim() || null,
        purchaseDate: purchaseDate.trim() || null,
        category,
        monitoringEnabled,
        sharedWithFamily: sharedWithFamily && Boolean(familyGroupId),
        familyGroupId: sharedWithFamily && familyGroupId ? Number(familyGroupId) : null,
      };
      if (editingId) {
        await apiFetch(`/api/products/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      resetForm();
      await loadData();
      await onRefreshHeader();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleRecheck = async (id: number) => {
    setCheckingId(id);
    try {
      await apiFetch(`/api/products/${id}/check`, { method: 'POST' });
      await loadData();
      await onRefreshHeader();
    } finally {
      setCheckingId(null);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiFetch(`/api/products/${id}`, { method: 'DELETE' });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove product.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="text-3xl font-bold text-[#0B1F3A] tracking-tight">My Products</h1>
          <p className="mt-1 text-sm text-slate-600">
            Save products you own for continuous deterministic recall monitoring and optional family safety sharing.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (showForm && !editingId) {
              resetForm();
            } else {
              resetForm();
              setShowForm(true);
            }
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          {showForm ? 'Close Form' : 'Add Product'}
        </button>
      </div>

      {error && (
        <div className="p-3 bg-[#FEF2F2] border border-red-200 rounded-md text-xs text-[#B91C1C]">
          {error}
        </div>
      )}

      {showForm && (
        <section className="bg-white border border-slate-200 rounded-md p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <h2 className="text-base font-bold text-[#0B1F3A]">
              {editingId ? 'Edit Saved Product' : 'Register a Product for Monitoring'}
            </h2>
            {!editingId && (
              <form onSubmit={handleKnownProductSearch} className="flex gap-2">
                <input
                  type="text"
                  value={lookupQuery}
                  onChange={(e) => setLookupQuery(e.target.value)}
                  placeholder="Prefill from known recalls…"
                  className="h-9 px-3 text-xs border border-slate-300 rounded-md w-56"
                />
                <button
                  type="submit"
                  className="h-9 px-3 text-xs font-medium text-[#0B1F3A] border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="sr-only">Search known products</span>
                </button>
              </form>
            )}
          </div>

          {lookupResults.length > 0 && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2">
              <p className="text-xs font-semibold text-slate-600">Select a known product to prefill:</p>
              {lookupResults.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => prefillFromRecall(r)}
                  className="block w-full text-left p-2 bg-white border border-slate-200 rounded text-xs hover:border-[#0B1F3A] cursor-pointer"
                >
                  <span className="font-semibold text-[#0B1F3A]">{r.title}</span>
                  <span className="block text-slate-500 mt-0.5">
                    {r.manufacturer} · {r.sourceAgency} #{r.recallNumber}
                  </span>
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label htmlFor="mp-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Product Name *
                </label>
                <input
                  id="mp-name"
                  required
                  type="text"
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder="e.g. HALO Lipstick Power Bank"
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="mp-brand" className="block text-xs font-medium text-slate-700 mb-1">
                  Brand
                </label>
                <input
                  id="mp-brand"
                  type="text"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="mp-mfg" className="block text-xs font-medium text-slate-700 mb-1">
                  Manufacturer
                </label>
                <input
                  id="mp-mfg"
                  type="text"
                  value={manufacturer}
                  onChange={(e) => setManufacturer(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="mp-model" className="block text-xs font-medium text-slate-700 mb-1">
                  Model Number
                </label>
                <input
                  id="mp-model"
                  type="text"
                  value={modelNumber}
                  onChange={(e) => setModelNumber(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="mp-upc" className="block text-xs font-medium text-slate-700 mb-1">
                  UPC / Barcode
                </label>
                <input
                  id="mp-upc"
                  type="text"
                  value={upc}
                  onChange={(e) => setUpc(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="mp-serial" className="block text-xs font-medium text-slate-700 mb-1">
                  Serial Number
                </label>
                <input
                  id="mp-serial"
                  type="text"
                  value={serialNumber}
                  onChange={(e) => setSerialNumber(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="mp-lot" className="block text-xs font-medium text-slate-700 mb-1">
                  Lot Number
                </label>
                <input
                  id="mp-lot"
                  type="text"
                  value={lotNumber}
                  onChange={(e) => setLotNumber(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="mp-purchase" className="block text-xs font-medium text-slate-700 mb-1">
                  Purchase Date (optional)
                </label>
                <input
                  id="mp-purchase"
                  type="date"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="mp-cat" className="block text-xs font-medium text-slate-700 mb-1">
                  Category *
                </label>
                <select
                  id="mp-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md"
                >
                  {RECALL_CATEGORIES.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-2 text-sm">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={monitoringEnabled}
                  onChange={(e) => setMonitoringEnabled(e.target.checked)}
                />
                <span>Monitor automatically for new recalls</span>
              </label>

              {familyGroups.length > 0 && (
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sharedWithFamily}
                      onChange={(e) => {
                        setSharedWithFamily(e.target.checked);
                        if (e.target.checked && !familyGroupId && familyGroups[0]) {
                          setFamilyGroupId(familyGroups[0].id);
                        }
                      }}
                    />
                    <span>Share with Family Group</span>
                  </label>
                  {sharedWithFamily && (
                    <select
                      aria-label="Select family group"
                      value={familyGroupId}
                      onChange={(e) => setFamilyGroupId(Number(e.target.value))}
                      className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      {familyGroups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving & Checking Recalls…' : editingId ? 'Save Changes' : 'Save & Check Recalls'}
              </button>
              <button
                type="button"
                onClick={resetForm}
                className="px-4 py-2.5 text-sm font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Saved Products List */}
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-slate-500">Loading your saved products…</div>
        ) : products.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <h2 className="text-lg font-bold text-[#0B1F3A]">No products registered yet</h2>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Add appliances, electronics, baby items, vehicles, or medications you own. Recall Intelligence checks them automatically against official federal notices.
            </p>
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] cursor-pointer"
            >
              Register Your First Product
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200">
            {products.map((p) => (
              <li key={p.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs">
                    {p.matchStatus === 'confirmed' ? (
                      <span className="inline-flex items-center gap-1 font-bold text-[#B91C1C]">
                        <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                        Confirmed Recall Match ({p.matchedRecallCount})
                      </span>
                    ) : p.matchStatus === 'possible' ? (
                      <span className="inline-flex items-center gap-1 font-bold text-[#B45309]">
                        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                        Possible Match — Verify ({p.matchedRecallCount})
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#15803D]">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        No Match Identified
                      </span>
                    )}
                    <span className="text-slate-300">·</span>
                    <span className="text-slate-600">{getCategoryLabel(p.category)}</span>
                    <span className="text-slate-300">·</span>
                    <span className="text-slate-500">
                      {p.monitoringEnabled ? 'Monitoring Active' : 'Monitoring Paused'}
                    </span>
                    {p.sharedWithFamily && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span className="text-[#0B1F3A] font-medium">Shared with Family</span>
                      </>
                    )}
                  </div>

                  <h3 className="text-base font-bold text-[#0B1F3A]">{p.productName}</h3>

                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                    {p.brand && <span>Brand: {p.brand}</span>}
                    {p.manufacturer && <span>Manufacturer: {p.manufacturer}</span>}
                    {p.modelNumber && <span className="font-mono">Model: {p.modelNumber}</span>}
                    {p.upc && <span className="font-mono">UPC: {p.upc}</span>}
                    {p.lotNumber && <span className="font-mono">Lot: {p.lotNumber}</span>}
                    {p.serialNumber && <span className="font-mono">Serial: {p.serialNumber}</span>}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Last checked: <span className="font-mono tabular-nums">{formatDateTime(p.lastCheckedAt)}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {p.matchedRecallCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onNavigate('notifications')}
                      className="px-3 py-1.5 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] border border-red-200 rounded-md hover:bg-red-100 cursor-pointer"
                    >
                      View Alerts
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRecheck(p.id)}
                    disabled={checkingId === p.id}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#0B1F3A] border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${checkingId === p.id ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    Re-check
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(p)}
                    aria-label={`Edit ${p.productName}`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(p.id)}
                    aria-label={`Remove ${p.productName}`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#B91C1C] border border-slate-200 rounded-md hover:bg-[#FEF2F2] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// ============================================================
// 3. FAMILY SAFETY VIEW
// ============================================================

export function FamilySafetyView() {
  const [groups, setGroups] = useState<FamilyGroupSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newGroupName, setNewGroupName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [inviteEmailByGroup, setInviteEmailByGroup] = useState<Record<number, string>>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadGroups = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ groups: FamilyGroupSummary[] }>('/api/family');
      setGroups(res.groups);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load family groups.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    setError(null);
    setStatusMessage(null);
    try {
      await apiFetch('/api/family', {
        method: 'POST',
        body: JSON.stringify({ name: newGroupName.trim() }),
      });
      setNewGroupName('');
      setStatusMessage('Family group created. You can now invite members and share selected products.');
      await loadGroups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create family group.');
    }
  };

  const handleJoinGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setError(null);
    setStatusMessage(null);
    try {
      await apiFetch('/api/family/join', {
        method: 'POST',
        body: JSON.stringify({ inviteCode: joinCode.trim() }),
      });
      setJoinCode('');
      setStatusMessage('Joined family safety group.');
      await loadGroups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join family group.');
    }
  };

  const handleInvite = async (groupId: number) => {
    const email = (inviteEmailByGroup[groupId] ?? '').trim();
    if (!email) return;
    setError(null);
    try {
      await apiFetch(`/api/family/${groupId}/invite`, {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setInviteEmailByGroup((prev) => ({ ...prev, [groupId]: '' }));
      setStatusMessage(`Invitation recorded for ${email}.`);
      await loadGroups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to invite member.');
    }
  };

  const toggleMemberAlerts = async (memberId: number, nextVal: boolean) => {
    try {
      await apiFetch(`/api/family/members/${memberId}`, {
        method: 'PATCH',
        body: JSON.stringify({ receiveAlerts: nextVal }),
      });
      await loadGroups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update member permissions.');
    }
  };

  const removeMember = async (memberId: number) => {
    try {
      await apiFetch(`/api/family/members/${memberId}`, { method: 'DELETE' });
      await loadGroups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove member.');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="pb-6 border-b border-slate-200">
        <h1 className="text-3xl font-bold text-[#0B1F3A] tracking-tight">Family Safety</h1>
        <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
          Coordinate recall monitoring across household members. Private products stay private — only items explicitly shared with a group appear here.
        </p>
      </div>

      {error && (
        <div className="p-3 bg-[#FEF2F2] border border-red-200 rounded-md text-xs text-[#B91C1C]">
          {error}
        </div>
      )}
      {statusMessage && (
        <div className="p-3 bg-[#F0FDF4] border border-emerald-200 rounded-md text-xs text-[#15803D]">
          {statusMessage}
        </div>
      )}

      {/* Create or Join Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <form
          onSubmit={handleCreateGroup}
          className="bg-white border border-slate-200 rounded-md p-6 space-y-3"
        >
          <h2 className="text-base font-bold text-[#0B1F3A]">Create a Family Group</h2>
          <p className="text-xs text-slate-600">
            Start a shared monitoring group for your household, parents, or childcare providers.
          </p>
          <div className="flex gap-2">
            <label htmlFor="fam-new-name" className="sr-only">
              Family group name
            </label>
            <input
              id="fam-new-name"
              type="text"
              required
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="e.g. Rivera Household"
              className="flex-1 h-10 px-3 text-sm border border-slate-300 rounded-md"
            />
            <button
              type="submit"
              className="h-10 px-4 text-sm font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] whitespace-nowrap cursor-pointer"
            >
              Create Group
            </button>
          </div>
        </form>

        <form
          onSubmit={handleJoinGroup}
          className="bg-white border border-slate-200 rounded-md p-6 space-y-3"
        >
          <h2 className="text-base font-bold text-[#0B1F3A]">Join with an Invite Code</h2>
          <p className="text-xs text-slate-600">
            Enter a family invite code shared by another Recall Intelligence account owner.
          </p>
          <div className="flex gap-2">
            <label htmlFor="fam-join-code" className="sr-only">
              Family invite code
            </label>
            <input
              id="fam-join-code"
              type="text"
              required
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="FAM-XXXXXXXX"
              className="flex-1 h-10 px-3 text-sm font-mono border border-slate-300 rounded-md"
            />
            <button
              type="submit"
              className="h-10 px-4 text-sm font-semibold text-[#0B1F3A] bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              Join Group
            </button>
          </div>
        </form>
      </div>

      {/* Existing Family Groups */}
      {loading ? (
        <div className="p-8 bg-white border border-slate-200 rounded-md text-sm text-slate-500">
          Loading family groups…
        </div>
      ) : groups.length === 0 ? (
        <div className="p-10 bg-white border border-slate-200 rounded-md text-center space-y-2">
          <Users className="w-6 h-6 text-slate-400 mx-auto" aria-hidden="true" />
          <p className="text-base font-semibold text-[#0B1F3A]">No family groups yet</p>
          <p className="text-sm text-slate-600">
            Create a group above to invite household members and share monitored products.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g.id} className="bg-white border border-slate-200 rounded-md p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-200">
                <div>
                  <h2 className="text-xl font-bold text-[#0B1F3A]">{g.name}</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Invite Code: <span className="font-mono font-semibold text-[#0B1F3A]">{g.inviteCode}</span>
                  </p>
                </div>
                {g.isOwner && (
                  <div className="flex items-center gap-2">
                    <input
                      type="email"
                      value={inviteEmailByGroup[g.id] ?? ''}
                      onChange={(e) =>
                        setInviteEmailByGroup((prev) => ({ ...prev, [g.id]: e.target.value }))
                      }
                      placeholder="Invite member by email"
                      aria-label={`Invite email for ${g.name}`}
                      className="h-9 px-3 text-xs border border-slate-300 rounded-md w-56"
                    />
                    <button
                      type="button"
                      onClick={() => handleInvite(g.id)}
                      className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                      Invite
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Members & Notification Permissions */}
                <div>
                  <h3 className="text-sm font-bold text-[#0B1F3A] mb-3">
                    Members &amp; Alert Permissions ({g.members.length})
                  </h3>
                  <ul className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                    {g.members.map((m) => (
                      <li key={m.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <p className="font-semibold text-[#0B1F3A]">
                            {m.fullName || m.invitedEmail}
                          </p>
                          <p className="text-slate-500">
                            {m.invitedEmail} · {m.memberRole} · {m.status}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700">
                            <input
                              type="checkbox"
                              checked={m.receiveAlerts}
                              onChange={(e) => toggleMemberAlerts(m.id, e.target.checked)}
                            />
                            <span>Alerts</span>
                          </label>
                          {g.isOwner && m.memberRole !== 'owner' && (
                            <button
                              type="button"
                              onClick={() => removeMember(m.id)}
                              className="text-[#B91C1C] hover:underline cursor-pointer"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Shared Monitored Products */}
                <div>
                  <h3 className="text-sm font-bold text-[#0B1F3A] mb-3">
                    Shared Monitored Products ({g.sharedProducts.length})
                  </h3>
                  {g.sharedProducts.length === 0 ? (
                    <p className="text-xs text-slate-500 p-4 border border-dashed border-slate-200 rounded-md">
                      No products shared with this family group yet. Share any product from My Products to trigger alerts for all opted-in members.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                      {g.sharedProducts.map((p) => (
                        <li key={p.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                          <div>
                            <p className="font-semibold text-[#0B1F3A]">{p.productName}</p>
                            <p className="text-slate-500">
                              Shared by {p.ownerName}
                              {p.modelNumber ? ` · Model ${p.modelNumber}` : ''}
                            </p>
                          </div>
                          <span
                            className={`font-semibold shrink-0 ${
                              p.matchStatus === 'confirmed'
                                ? 'text-[#B91C1C]'
                                : p.matchStatus === 'possible'
                                  ? 'text-[#B45309]'
                                  : 'text-[#15803D]'
                            }`}
                          >
                            {p.matchStatus === 'confirmed'
                              ? 'Confirmed Match'
                              : p.matchStatus === 'possible'
                                ? 'Possible Match'
                                : 'No Match'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

// ============================================================
// 4. NOTIFICATION CENTER VIEW
// ============================================================

interface NotificationItem {
  id: number;
  recallId: number | null;
  type: string;
  title: string;
  productLabel: string;
  agency: string;
  noticeDate: string;
  matchExplanation: string;
  officialUrl: string;
  recommendedAction: string;
  isRead: boolean;
  createdAt: string;
}

interface DeliveryChannelInfo {
  configured: boolean;
  status: string;
  detail: string;
}

interface NotificationsViewProps {
  onRefreshHeader: () => Promise<void>;
  onNavigate: (route: AppRoute, params?: { recallId?: number }) => void;
}

export function NotificationsView({ onRefreshHeader, onNavigate }: NotificationsViewProps) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [channels, setChannels] = useState<{
    inApp: DeliveryChannelInfo;
    email: DeliveryChannelInfo;
    browserPush: DeliveryChannelInfo;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        notifications: NotificationItem[];
        deliveryChannels: {
          inApp: DeliveryChannelInfo;
          email: DeliveryChannelInfo;
          browserPush: DeliveryChannelInfo;
        };
      }>('/api/notifications');
      setItems(res.notifications);
      setChannels(res.deliveryChannels);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const markRead = async (id: number) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    await onRefreshHeader();
  };

  const markAllRead = async () => {
    await apiFetch('/api/notifications/mark-all-read', { method: 'POST' });
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await onRefreshHeader();
  };

  const filtered = filter === 'unread' ? items.filter((i) => !i.isRead) : items;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="text-3xl font-bold text-[#0B1F3A] tracking-tight">Notification Center</h1>
          <p className="mt-1 text-sm text-slate-600">
            Deduplicated recall alerts for your saved products, family safety groups, and monitored categories.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center p-1 bg-slate-100 rounded-md text-xs font-medium">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded cursor-pointer ${
                filter === 'all' ? 'bg-white text-[#0B1F3A] shadow-xs font-semibold' : 'text-slate-600'
              }`}
            >
              All ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`px-3 py-1.5 rounded cursor-pointer ${
                filter === 'unread' ? 'bg-white text-[#0B1F3A] shadow-xs font-semibold' : 'text-slate-600'
              }`}
            >
              Unread ({items.filter((i) => !i.isRead).length})
            </button>
          </div>
          {items.some((i) => !i.isRead) && (
            <button
              type="button"
              onClick={markAllRead}
              className="px-3 py-2 text-xs font-medium text-[#0B1F3A] border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Mark All Read
            </button>
          )}
        </div>
      </div>

      {/* Delivery Channels Transparency Panel */}
      {channels && (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { label: 'In-App Notifications', info: channels.inApp },
            { label: 'Email Delivery (SMTP)', info: channels.email },
            { label: 'Browser Push (VAPID)', info: channels.browserPush },
          ].map((c) => (
            <div key={c.label} className="p-4 bg-white border border-slate-200 rounded-md">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-bold text-[#0B1F3A]">{c.label}</span>
                <span
                  className={
                    c.info.configured ? 'text-[#15803D] font-semibold' : 'text-slate-500 font-medium'
                  }
                >
                  {c.info.status}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{c.info.detail}</p>
            </div>
          ))}
        </section>
      )}

      {/* Alerts List */}
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-slate-500">Loading notifications…</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Bell className="w-6 h-6 text-slate-400 mx-auto" aria-hidden="true" />
            <p className="text-base font-semibold text-[#0B1F3A]">No notifications to display</p>
            <p className="text-sm text-slate-600">
              When any monitored consumer or family product matches an official recall notice, a detailed alert appears here.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200">
            {filtered.map((n) => {
              const isConfirmed = n.type === 'confirmed_product_recall';
              const isPossible = n.type === 'possible_product_match';
              return (
                <li
                  key={n.id}
                  className={`p-5 space-y-2.5 ${n.isRead ? 'bg-white' : 'bg-[#F8FAFC]'}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-x-2 text-slate-500">
                      <span
                        className={
                          isConfirmed
                            ? 'font-bold text-[#B91C1C]'
                            : isPossible
                              ? 'font-bold text-[#B45309]'
                              : 'font-semibold text-[#0B1F3A]'
                        }
                      >
                        {isConfirmed
                          ? 'CONFIRMED PRODUCT RECALL'
                          : isPossible
                            ? 'POSSIBLE MATCH — VERIFY'
                            : n.type.replace(/_/g, ' ').toUpperCase()}
                      </span>
                      <span>·</span>
                      <span className="font-mono font-semibold text-[#0B1F3A]">{n.agency}</span>
                      <span>·</span>
                      <span className="tabular-nums">{formatShortDate(n.noticeDate)}</span>
                      <span>·</span>
                      <span>Product: {n.productLabel}</span>
                    </div>
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => markRead(n.id)}
                        className="text-xs font-semibold text-[#0B1F3A] hover:underline cursor-pointer"
                      >
                        Mark as read
                      </button>
                    )}
                  </div>

                  <h2 className="text-base font-bold text-[#0B1F3A]">{n.title}</h2>
                  <p className="text-sm text-slate-700">{n.matchExplanation}</p>
                  <p className="text-xs text-slate-700 bg-white border border-slate-200 rounded p-3">
                    <strong className="font-semibold text-[#0B1F3A]">Recommended Next Action:</strong>{' '}
                    {n.recommendedAction}
                  </p>

                  <div className="flex items-center gap-4 text-xs pt-1">
                    {n.recallId && (
                      <button
                        type="button"
                        onClick={() => onNavigate('recall-detail', { recallId: n.recallId! })}
                        className="font-semibold text-[#0B1F3A] hover:underline cursor-pointer"
                      >
                        Inspect Recall Record →
                      </button>
                    )}
                    <a
                      href={safeExternalUrl(n.officialUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-slate-600 hover:text-[#0B1F3A]"
                    >
                      Official Agency Notice
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

// ============================================================
// 5. PROFILE & NOTIFICATION PREFERENCES VIEW
// ============================================================

interface ProfileViewProps {
  user: UserProfile;
  preferences: NotificationPrefs | null;
  canClaimInitialAdmin: boolean;
  adminCodeConfigured: boolean;
  onRefreshHeader: () => Promise<void>;
  onAccountDeleted: () => Promise<void>;
}

export function ProfileView({
  user,
  preferences,
  canClaimInitialAdmin,
  adminCodeConfigured,
  onRefreshHeader,
  onAccountDeleted,
}: ProfileViewProps) {
  const [fullName, setFullName] = useState(user.fullName);
  const [region, setRegion] = useState(user.region ?? '');
  const [phone, setPhone] = useState(user.phone ?? '');
  const [watchedCategories, setWatchedCategories] = useState<string[]>(
    preferences?.watchedCategories ?? [],
  );
  const [includePossible, setIncludePossible] = useState(
    preferences?.includePossibleMatches ?? true,
  );
  const [familyAlerts, setFamilyAlerts] = useState(preferences?.familyAlertsEnabled ?? true);
  const [adminCode, setAdminCode] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: fullName.trim(),
          region: region.trim() || null,
          phone: phone.trim() || null,
        }),
      });
      await onRefreshHeader();
      setMessage('Profile details updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const savePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await apiFetch('/api/notifications/preferences', {
        method: 'PATCH',
        body: JSON.stringify({
          watchedCategories,
          includePossibleMatches: includePossible,
          familyAlertsEnabled: familyAlerts,
        }),
      });
      await onRefreshHeader();
      setMessage('Notification preferences saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save preferences.');
    } finally {
      setSaving(false);
    }
  };

  const toggleCategory = (slug: string) => {
    setWatchedCategories((prev) =>
      prev.includes(slug) ? prev.filter((c) => c !== slug) : [...prev, slug],
    );
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      await apiFetch('/api/auth/claim-admin', {
        method: 'POST',
        body: JSON.stringify({ code: adminCode.trim() }),
      });
      await onRefreshHeader();
      setMessage('Administrator role enabled on your account.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to enable administrator role.');
    }
  };

  const handleDeleteAccount = async () => {
    try {
      await apiFetch('/api/auth/account', { method: 'DELETE' });
      await onAccountDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete account.');
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="pb-6 border-b border-slate-200">
        <h1 className="text-3xl font-bold text-[#0B1F3A] tracking-tight">Account Profile &amp; Preferences</h1>
        <p className="mt-1 text-sm text-slate-600">
          {user.email} · Account Role: <span className="font-mono font-semibold text-[#0B1F3A]">{user.role}</span>
        </p>
      </div>

      {message && (
        <div className="p-3 bg-[#F0FDF4] border border-emerald-200 rounded-md text-xs text-[#15803D]">
          {message}
        </div>
      )}
      {error && (
        <div className="p-3 bg-[#FEF2F2] border border-red-200 rounded-md text-xs text-[#B91C1C]">
          {error}
        </div>
      )}

      {/* Profile Form */}
      <form onSubmit={saveProfile} className="bg-white border border-slate-200 rounded-md p-6 space-y-4">
        <h2 className="text-base font-bold text-[#0B1F3A]">Personal Details</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="prof-name" className="block text-xs font-medium text-slate-700 mb-1">
              Full Name
            </label>
            <input
              id="prof-name"
              required
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label htmlFor="prof-region" className="block text-xs font-medium text-slate-700 mb-1">
              State / Region
            </label>
            <input
              id="prof-region"
              type="text"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label htmlFor="prof-phone" className="block text-xs font-medium text-slate-700 mb-1">
              Phone (optional)
            </label>
            <input
              id="prof-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 text-sm font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] cursor-pointer"
        >
          Save Profile
        </button>
      </form>

      {/* Notification Preferences */}
      <form onSubmit={savePreferences} className="bg-white border border-slate-200 rounded-md p-6 space-y-4">
        <h2 className="text-base font-bold text-[#0B1F3A]">Safety Alert Preferences</h2>
        <div className="space-y-2.5 text-sm">
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={includePossible}
              onChange={(e) => setIncludePossible(e.target.checked)}
            />
            <span>Notify me about possible matches requiring manual identifier verification</span>
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={familyAlerts}
              onChange={(e) => setFamilyAlerts(e.target.checked)}
            />
            <span>Receive family safety alerts for shared household products</span>
          </label>
        </div>

        <div className="pt-2">
          <p className="text-xs font-semibold text-slate-700 mb-2">
            Watched Product Categories ({watchedCategories.length} selected)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {RECALL_CATEGORIES.map((c) => (
              <label
                key={c.slug}
                className="flex items-center gap-2 text-xs text-slate-700 p-2 border border-slate-200 rounded cursor-pointer hover:bg-slate-50"
              >
                <input
                  type="checkbox"
                  checked={watchedCategories.includes(c.slug)}
                  onChange={() => toggleCategory(c.slug)}
                />
                <span>{c.label}</span>
              </label>
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 text-sm font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] cursor-pointer"
        >
          Save Preferences
        </button>
      </form>

      {/* Optional Admin Bootstrap Claim (if not admin yet and eligible) */}
      {user.role !== 'admin' && (canClaimInitialAdmin || adminCodeConfigured) && (
        <form onSubmit={handleClaimAdmin} className="bg-white border border-slate-200 rounded-md p-6 space-y-3">
          <div className="flex items-center gap-2 text-[#0B1F3A]">
            <Shield className="w-4 h-4" aria-hidden="true" />
            <h2 className="text-base font-bold">Administrator Setup</h2>
          </div>
          <p className="text-xs text-slate-600">
            {adminCodeConfigured
              ? 'Enter your configured server ADMIN_SETUP_CODE to elevate this account to administrator.'
              : 'No administrator is assigned yet. You may claim initial administrator access for this workspace.'}
          </p>
          <div className="flex gap-2">
            {adminCodeConfigured && (
              <input
                type="password"
                value={adminCode}
                onChange={(e) => setAdminCode(e.target.value)}
                placeholder="ADMIN_SETUP_CODE"
                className="h-10 px-3 text-sm border border-slate-300 rounded-md w-64"
              />
            )}
            <button
              type="submit"
              className="h-10 px-4 text-xs font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] cursor-pointer"
            >
              Claim Administrator Role
            </button>
          </div>
        </form>
      )}

      {/* Account Deletion */}
      <section className="bg-white border border-red-200 rounded-md p-6 space-y-3">
        <h2 className="text-base font-bold text-[#B91C1C]">Delete Account</h2>
        <p className="text-xs text-slate-600">
          Permanently removes your account, active sessions, saved products, and notification history from PostgreSQL.
        </p>
        {!confirmDelete ? (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="px-4 py-2 text-xs font-semibold text-[#B91C1C] border border-red-300 rounded-md hover:bg-[#FEF2F2] cursor-pointer"
          >
            Delete My Account
          </button>
        ) : (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleDeleteAccount}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#B91C1C] rounded-md hover:bg-red-800 cursor-pointer"
            >
              Confirm Permanent Deletion
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
