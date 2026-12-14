import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  ExternalLink,
  Factory,
  FileBarChart2,
  LayoutDashboard,
  Package,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  apiFetch,
  formatShortDate,
  safeExternalUrl,
  severityTextClass,
  type RecallSummary,
  type UserProfile,
} from '../lib/api.ts';
import { getCategoryLabel, RECALL_CATEGORIES } from '../shared/categories.ts';
import type { AppRoute } from './Layout.tsx';

type BizTab = 'overview' | 'monitored' | 'inventory' | 'manufacturers' | 'reports' | 'alerts';

interface BusinessAccount {
  id: number;
  organizationName: string;
  industry: string;
  contactEmail: string;
  monitoredManufacturers: string[];
  monitoredSuppliers: string[];
  monitoredCategories: string[];
  subscriptionTier: 'starter' | 'professional' | 'enterprise';
}

interface InventorySummary {
  totalSkus: number;
  totalUnits: number;
  confirmedCount: number;
  possibleCount: number;
  affectedUnits: number;
}

interface InventoryRow {
  id: number;
  sku: string;
  productName: string;
  brand: string | null;
  manufacturer: string | null;
  supplier: string | null;
  modelNumber: string | null;
  upc: string | null;
  lotNumber: string | null;
  category: string;
  quantityOnHand: number;
  warehouseLocation: string | null;
  matchStatus: 'confirmed' | 'possible' | 'none';
  matchedRecallId: number | null;
  matchDetails: string | null;
  recallTitle: string | null;
  recallNumber: string | null;
  recallAgency: string | null;
  recallOfficialUrl: string | null;
}

interface BusinessPortalViewProps {
  user: UserProfile;
  onNavigate: (route: AppRoute, params?: { recallId?: number }) => void;
}

export function BusinessPortalView({ user, onNavigate }: BusinessPortalViewProps) {
  const [tab, setTab] = useState<BizTab>('overview');
  const [account, setAccount] = useState<BusinessAccount | null>(null);
  const [summary, setSummary] = useState<InventorySummary | null>(null);
  const [inventory, setInventory] = useState<InventoryRow[]>([]);
  const [alerts, setAlerts] = useState<RecallSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Registration / settings form
  const [orgName, setOrgName] = useState('');
  const [industry, setIndustry] = useState('Retail & Consumer Goods');
  const [contactEmail, setContactEmail] = useState(user.email);
  const [mfgInput, setMfgInput] = useState('');
  const [supInput, setSupInput] = useState('');
  const [monitoredCategories, setMonitoredCategories] = useState<string[]>([]);
  const [tier, setTier] = useState<'starter' | 'professional' | 'enterprise'>('starter');

  // New inventory SKU form
  const [sku, setSku] = useState('');
  const [productName, setProductName] = useState('');
  const [brand, setBrand] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [supplier, setSupplier] = useState('');
  const [modelNumber, setModelNumber] = useState('');
  const [upc, setUpc] = useState('');
  const [lotNumber, setLotNumber] = useState('');
  const [category, setCategory] = useState('electronics');
  const [quantityOnHand, setQuantityOnHand] = useState('25');
  const [warehouseLocation, setWarehouseLocation] = useState('Main Warehouse');
  const [csvText, setCsvText] = useState('');
  const [matching, setMatching] = useState(false);
  const [inventoryFilter, setInventoryFilter] = useState<'all' | 'flagged' | 'confirmed' | 'possible' | 'none'>('all');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const accRes = await apiFetch<{
        account: BusinessAccount | null;
        inventorySummary: InventorySummary | null;
      }>('/api/business/account');

      setAccount(accRes.account);
      setSummary(accRes.inventorySummary);

      if (accRes.account) {
        setOrgName(accRes.account.organizationName);
        setIndustry(accRes.account.industry);
        setContactEmail(accRes.account.contactEmail);
        setMfgInput((accRes.account.monitoredManufacturers ?? []).join(', '));
        setSupInput((accRes.account.monitoredSuppliers ?? []).join(', '));
        setMonitoredCategories(accRes.account.monitoredCategories ?? []);
        setTier(accRes.account.subscriptionTier);

        const [invRes, alertsRes] = await Promise.all([
          apiFetch<{ items: InventoryRow[] }>('/api/business/inventory'),
          apiFetch<{ alerts: RecallSummary[] }>('/api/business/alerts'),
        ]);
        setInventory(invRes.items);
        setAlerts(alertsRes.alerts);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load business portal.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/business/account', {
        method: 'POST',
        body: JSON.stringify({
          organizationName: orgName.trim(),
          industry: industry.trim(),
          contactEmail: contactEmail.trim(),
          monitoredManufacturers: mfgInput
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          monitoredSuppliers: supInput
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          monitoredCategories,
          subscriptionTier: tier,
        }),
      });
      setNotice('Organization compliance profile saved.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save organization.');
    }
  };

  const handleAddInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ inserted: number; matchSummary: { confirmed: number; possible: number } }>(
        '/api/business/inventory',
        {
          method: 'POST',
          body: JSON.stringify({
            sku: sku.trim(),
            productName: productName.trim(),
            brand: brand.trim() || null,
            manufacturer: manufacturer.trim() || null,
            supplier: supplier.trim() || null,
            modelNumber: modelNumber.trim() || null,
            upc: upc.trim() || null,
            lotNumber: lotNumber.trim() || null,
            category,
            quantityOnHand: Number.parseInt(quantityOnHand, 10) || 0,
            warehouseLocation: warehouseLocation.trim() || null,
          }),
        },
      );
      setSku('');
      setProductName('');
      setBrand('');
      setManufacturer('');
      setSupplier('');
      setModelNumber('');
      setUpc('');
      setLotNumber('');
      setNotice(
        `SKU added and screened against official recalls (${res.matchSummary.confirmed} confirmed, ${res.matchSummary.possible} possible across inventory).`,
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add inventory item.');
    }
  };

  const handleCsvImport = async () => {
    const lines = csvText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const items = lines.map((line, idx) => {
      const cols = line.split(',').map((c) => c.trim());
      return {
        sku: cols[0] || `CSV-${idx + 1}`,
        productName: cols[1] || 'Unnamed Item',
        brand: cols[2] || null,
        manufacturer: cols[3] || null,
        modelNumber: cols[4] || null,
        upc: cols[5] || null,
        lotNumber: cols[6] || null,
        quantityOnHand: Number.parseInt(cols[7] || '0', 10) || 0,
        category: cols[8] || 'other-consumer-products',
      };
    });

    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ inserted: number }>('/api/business/inventory', {
        method: 'POST',
        body: JSON.stringify({ items }),
      });
      setCsvText('');
      setNotice(`Imported and screened ${res.inserted} inventory records.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV import failed.');
    }
  };

  const handleRunInventoryMatch = async () => {
    setMatching(true);
    setError(null);
    try {
      const res = await apiFetch<{
        matchSummary: { checked: number; confirmed: number; possible: number };
      }>('/api/business/inventory/match', { method: 'POST' });
      setNotice(
        `Screened ${res.matchSummary.checked} SKUs: ${res.matchSummary.confirmed} confirmed recall hits, ${res.matchSummary.possible} possible matches requiring QA review.`,
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Matching run failed.');
    } finally {
      setMatching(false);
    }
  };

  const handleDeleteSku = async (id: number) => {
    await apiFetch(`/api/business/inventory/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const downloadComplianceCsv = () => {
    const headers = [
      'SKU',
      'Product Name',
      'Brand',
      'Manufacturer',
      'Model Number',
      'UPC',
      'Lot Number',
      'Qty On Hand',
      'Warehouse',
      'Match Status',
      'Recall Agency',
      'Recall Number',
      'Official Source URL',
    ];
    const rows = inventory.map((i) =>
      [
        i.sku,
        i.productName,
        i.brand ?? '',
        i.manufacturer ?? '',
        i.modelNumber ?? '',
        i.upc ?? '',
        i.lotNumber ?? '',
        String(i.quantityOnHand),
        i.warehouseLocation ?? '',
        i.matchStatus,
        i.recallAgency ?? '',
        i.recallNumber ?? '',
        i.recallOfficialUrl ?? '',
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(','),
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `recall-compliance-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 text-sm text-slate-500">
        Loading Business Portal…
      </div>
    );
  }

  // Initial Organization Registration Screen (strictly isolated business tenant)
  if (!account) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
        <div className="bg-white border border-slate-200 rounded-md p-8 space-y-6">
          <div>
            <div className="flex items-center gap-2 text-[#0B1F3A] mb-2">
              <Building2 className="w-5 h-5" aria-hidden="true" />
              <span className="text-xs font-mono font-semibold text-slate-500">
                BUSINESS COMPLIANCE WORKSPACE
              </span>
            </div>
            <h1 className="text-2xl font-bold text-[#0B1F3A]">Register Your Organization</h1>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Create an isolated business workspace to upload inventory SKUs, match stock against official CPSC/FDA/NHTSA/USDA recalls, monitor manufacturers and suppliers, and generate audit-ready compliance reports. One organization’s inventory is never visible to another.
            </p>
          </div>

          {error && (
            <div className="p-3 bg-[#FEF2F2] border border-red-200 rounded-md text-xs text-[#B91C1C]">
              {error}
            </div>
          )}

          <form onSubmit={handleSaveOrg} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="biz-org-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Organization Name *
                </label>
                <input
                  id="biz-org-name"
                  required
                  type="text"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="Northstar Retail Supply LLC"
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="biz-industry" className="block text-xs font-medium text-slate-700 mb-1">
                  Industry *
                </label>
                <input
                  id="biz-industry"
                  required
                  type="text"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="biz-email" className="block text-xs font-medium text-slate-700 mb-1">
                  Compliance Contact Email *
                </label>
                <input
                  id="biz-email"
                  required
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="biz-tier" className="block text-xs font-medium text-slate-700 mb-1">
                  Workspace Plan Architecture
                </label>
                <select
                  id="biz-tier"
                  value={tier}
                  onChange={(e) => setTier(e.target.value as BusinessAccount['subscriptionTier'])}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md"
                >
                  <option value="starter">Starter — Up to 500 SKUs &amp; Manual Screening</option>
                  <option value="professional">Professional — Up to 10,000 SKUs &amp; CSV Reports</option>
                  <option value="enterprise">Enterprise — Multi-Warehouse &amp; Supplier Watchlists</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="biz-mfgs" className="block text-xs font-medium text-slate-700 mb-1">
                Monitored Manufacturers (comma-separated)
              </label>
              <input
                id="biz-mfgs"
                type="text"
                value={mfgInput}
                onChange={(e) => setMfgInput(e.target.value)}
                placeholder="e.g. Alliance Sports Group, Ford Motor Company"
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <button
              type="submit"
              className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] cursor-pointer"
            >
              Create Business Workspace
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Separate Business Sidebar Navigation */}
        <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-md p-4 space-y-4">
          <div className="pb-3 border-b border-slate-200">
            <p className="text-[11px] font-mono text-slate-500">BUSINESS PORTAL</p>
            <h1 className="text-base font-bold text-[#0B1F3A] mt-0.5 truncate">
              {account.organizationName}
            </h1>
            <p className="text-xs text-slate-500 capitalize">
              {account.industry} · {account.subscriptionTier} tier
            </p>
          </div>

          <nav aria-label="Business portal navigation" className="space-y-1">
            {[
              { id: 'overview' as const, label: 'Overview', icon: LayoutDashboard },
              { id: 'monitored' as const, label: 'Monitored Products', icon: CheckCircle2 },
              { id: 'inventory' as const, label: 'Inventory', icon: Package },
              { id: 'manufacturers' as const, label: 'Manufacturers', icon: Factory },
              { id: 'reports' as const, label: 'Reports', icon: FileBarChart2 },
              { id: 'alerts' as const, label: 'Alerts', icon: ShieldAlert },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    if (item.id === 'monitored') setInventoryFilter('flagged');
                    if (item.id === 'inventory') setInventoryFilter('all');
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-md transition-colors cursor-pointer ${
                    tab === item.id
                      ? 'bg-[#0B1F3A] text-white font-semibold'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Business Content Area */}
        <div className="lg:col-span-9 space-y-6">
          {error && (
            <div className="p-3 bg-[#FEF2F2] border border-red-200 rounded-md text-xs text-[#B91C1C]">
              {error}
            </div>
          )}
          {notice && (
            <div className="p-3 bg-[#F0FDF4] border border-emerald-200 rounded-md text-xs text-[#15803D]">
              {notice}
            </div>
          )}

          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-md p-4">
                  <p className="text-xs text-slate-500">Monitored SKUs</p>
                  <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#0B1F3A]">
                    {summary?.totalSkus ?? 0}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-md p-4">
                  <p className="text-xs text-slate-500">Confirmed Affected SKUs</p>
                  <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#B91C1C]">
                    {summary?.confirmedCount ?? 0}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-md p-4">
                  <p className="text-xs text-slate-500">Possible Matches (QA)</p>
                  <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#B45309]">
                    {summary?.possibleCount ?? 0}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-md p-4">
                  <p className="text-xs text-slate-500">Potentially Affected Units</p>
                  <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#0B1F3A]">
                    {(summary?.affectedUnits ?? 0).toLocaleString()}
                  </p>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-md p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-[#0B1F3A]">Inventory Recall Screening</h2>
                  <p className="text-xs text-slate-600 mt-1">
                    Screen all {summary?.totalSkus ?? 0} organization SKUs deterministically against newly synchronized federal recalls.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRunInventoryMatch}
                  disabled={matching}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] cursor-pointer shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${matching ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {matching ? 'Screening Inventory…' : 'Run Recall Match Now'}
                </button>
              </div>
            </div>
          )}

          {(tab === 'inventory' || tab === 'monitored') && (
            <div className="space-y-6">
              {tab === 'inventory' && (
                <>
                  <form
                    onSubmit={handleAddInventory}
                    className="bg-white border border-slate-200 rounded-md p-6 space-y-4"
                  >
                    <h2 className="text-base font-bold text-[#0B1F3A]">Add Inventory SKU</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        required
                        type="text"
                        value={sku}
                        onChange={(e) => setSku(e.target.value)}
                        placeholder="SKU * (e.g. SKU-4001)"
                        aria-label="SKU"
                        className="h-10 px-3 text-sm font-mono border border-slate-300 rounded-md"
                      />
                      <input
                        required
                        type="text"
                        value={productName}
                        onChange={(e) => setProductName(e.target.value)}
                        placeholder="Product Name *"
                        aria-label="Product Name"
                        className="h-10 px-3 text-sm border border-slate-300 rounded-md"
                      />
                      <input
                        type="text"
                        value={brand}
                        onChange={(e) => setBrand(e.target.value)}
                        placeholder="Brand"
                        aria-label="Brand"
                        className="h-10 px-3 text-sm border border-slate-300 rounded-md"
                      />
                      <input
                        type="text"
                        value={manufacturer}
                        onChange={(e) => setManufacturer(e.target.value)}
                        placeholder="Manufacturer"
                        aria-label="Manufacturer"
                        className="h-10 px-3 text-sm border border-slate-300 rounded-md"
                      />
                      <input
                        type="text"
                        value={modelNumber}
                        onChange={(e) => setModelNumber(e.target.value)}
                        placeholder="Model Number"
                        aria-label="Model Number"
                        className="h-10 px-3 text-sm font-mono border border-slate-300 rounded-md"
                      />
                      <input
                        type="text"
                        value={upc}
                        onChange={(e) => setUpc(e.target.value)}
                        placeholder="UPC / GTIN"
                        aria-label="UPC"
                        className="h-10 px-3 text-sm font-mono border border-slate-300 rounded-md"
                      />
                      <input
                        type="text"
                        value={lotNumber}
                        onChange={(e) => setLotNumber(e.target.value)}
                        placeholder="Lot Number"
                        aria-label="Lot Number"
                        className="h-10 px-3 text-sm font-mono border border-slate-300 rounded-md"
                      />
                      <input
                        type="number"
                        min={0}
                        value={quantityOnHand}
                        onChange={(e) => setQuantityOnHand(e.target.value)}
                        placeholder="Qty on Hand"
                        aria-label="Quantity on hand"
                        className="h-10 px-3 text-sm font-mono border border-slate-300 rounded-md"
                      />
                      <select
                        aria-label="Category"
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="h-10 px-3 text-sm bg-white border border-slate-300 rounded-md"
                      >
                        {RECALL_CATEGORIES.map((c) => (
                          <option key={c.slug} value={c.slug}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="submit"
                        className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] cursor-pointer"
                      >
                        Add &amp; Screen SKU
                      </button>
                      <button
                        type="button"
                        onClick={handleRunInventoryMatch}
                        className="px-4 py-2 text-xs font-medium text-[#0B1F3A] border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                      >
                        Re-screen All Inventory
                      </button>
                    </div>
                  </form>

                  {/* CSV Batch Upload */}
                  <div className="bg-white border border-slate-200 rounded-md p-6 space-y-3">
                    <div className="flex items-center gap-2 text-[#0B1F3A]">
                      <Upload className="w-4 h-4" aria-hidden="true" />
                      <h3 className="text-sm font-bold">Bulk CSV Inventory Upload</h3>
                    </div>
                    <p className="text-xs text-slate-600">
                      Paste rows formatted as: <code className="font-mono">SKU,Product Name,Brand,Manufacturer,Model,UPC,Lot,Qty,CategorySlug</code>
                    </p>
                    <textarea
                      rows={3}
                      value={csvText}
                      onChange={(e) => setCsvText(e.target.value)}
                      placeholder="SKU-101,HALO Lipstick Power Bank,HALO,Alliance Sports Group,HAL-PBK-0060,, ,40,electronics"
                      className="w-full p-3 text-xs font-mono border border-slate-300 rounded-md"
                    />
                    <button
                      type="button"
                      onClick={handleCsvImport}
                      disabled={!csvText.trim()}
                      className="px-4 py-2 text-xs font-semibold text-[#0B1F3A] bg-slate-100 border border-slate-300 rounded-md hover:bg-slate-200 disabled:opacity-50 cursor-pointer"
                    >
                      Import &amp; Match CSV Rows
                    </button>
                  </div>
                </>
              )}

              {/* Inventory Table */}
              {(() => {
                const filteredInventory = inventory.filter((row) => {
                  if (inventoryFilter === 'all') return true;
                  if (inventoryFilter === 'flagged') {
                    return row.matchStatus === 'confirmed' || row.matchStatus === 'possible';
                  }
                  return row.matchStatus === inventoryFilter;
                });

                return (
              <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
                <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h2 className="text-sm font-bold text-[#0B1F3A]">
                    {tab === 'monitored' ? 'Flagged & Monitored Stock' : 'Organization Inventory Ledger'} ({filteredInventory.length} of {inventory.length})
                  </h2>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {[
                      { id: 'all' as const, label: 'All SKUs' },
                      { id: 'flagged' as const, label: 'Flagged Only' },
                      { id: 'confirmed' as const, label: 'Confirmed' },
                      { id: 'possible' as const, label: 'Possible' },
                      { id: 'none' as const, label: 'No Match' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setInventoryFilter(f.id)}
                        className={`px-2.5 py-1 rounded border transition-colors cursor-pointer ${
                          inventoryFilter === f.id
                            ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] font-semibold'
                            : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
                {filteredInventory.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    {inventory.length === 0
                      ? 'No inventory SKUs uploaded yet.'
                      : 'No SKUs match the selected recall status filter.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold">SKU</th>
                          <th className="py-2.5 px-3 font-semibold">Product / Identifiers</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Units</th>
                          <th className="py-2.5 px-3 font-semibold">Recall Status</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {filteredInventory.map((row) => (
                          <tr key={row.id} className="hover:bg-slate-50">
                            <td className="py-3 px-3 font-mono font-semibold text-[#0B1F3A]">
                              {row.sku}
                            </td>
                            <td className="py-3 px-3">
                              <div className="font-medium text-[#0B1F3A]">{row.productName}</div>
                              <div className="text-slate-500 font-mono mt-0.5">
                                {[row.manufacturer, row.modelNumber && `Model ${row.modelNumber}`, row.upc && `UPC ${row.upc}`, row.lotNumber && `Lot ${row.lotNumber}`]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums text-right text-[#0B1F3A]">
                              {row.quantityOnHand.toLocaleString()}
                            </td>
                            <td className="py-3 px-3">
                              {row.matchStatus === 'confirmed' ? (
                                <div className="text-[#B91C1C] font-semibold">
                                  Confirmed · {row.recallAgency} #{row.recallNumber}
                                </div>
                              ) : row.matchStatus === 'possible' ? (
                                <div className="text-[#B45309] font-semibold">
                                  Possible · {row.recallAgency} #{row.recallNumber}
                                </div>
                              ) : (
                                <span className="text-[#15803D] font-medium">No Match</span>
                              )}
                              {row.matchedRecallId && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onNavigate('recall-detail', { recallId: row.matchedRecallId! })
                                  }
                                  className="text-[11px] text-[#0B1F3A] underline mt-0.5 cursor-pointer"
                                >
                                  Inspect notice
                                </button>
                              )}
                            </td>
                            <td className="py-3 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => handleDeleteSku(row.id)}
                                aria-label={`Delete SKU ${row.sku}`}
                                className="text-slate-400 hover:text-[#B91C1C] cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
                );
              })()}
            </div>
          )}

          {tab === 'manufacturers' && (
            <form
              onSubmit={handleSaveOrg}
              className="bg-white border border-slate-200 rounded-md p-6 space-y-5"
            >
              <h2 className="text-base font-bold text-[#0B1F3A]">
                Monitored Manufacturers, Suppliers &amp; Categories
              </h2>
              <div className="space-y-4">
                <div>
                  <label htmlFor="m-mfgs" className="block text-xs font-medium text-slate-700 mb-1">
                    Manufacturers Watchlist (comma-separated)
                  </label>
                  <input
                    id="m-mfgs"
                    type="text"
                    value={mfgInput}
                    onChange={(e) => setMfgInput(e.target.value)}
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="m-sups" className="block text-xs font-medium text-slate-700 mb-1">
                    Suppliers / Distributors Watchlist (comma-separated)
                  </label>
                  <input
                    id="m-sups"
                    type="text"
                    value={supInput}
                    onChange={(e) => setSupInput(e.target.value)}
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-700 mb-2">Monitored Categories</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {RECALL_CATEGORIES.map((c) => (
                      <label
                        key={c.slug}
                        className="flex items-center gap-2 text-xs text-slate-700 p-2 border border-slate-200 rounded cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={monitoredCategories.includes(c.slug)}
                          onChange={() =>
                            setMonitoredCategories((prev) =>
                              prev.includes(c.slug)
                                ? prev.filter((x) => x !== c.slug)
                                : [...prev, c.slug],
                            )
                          }
                        />
                        <span>{c.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] cursor-pointer"
              >
                Save Watchlists
              </button>
            </form>
          )}

          {tab === 'reports' && (
            <div className="bg-white border border-slate-200 rounded-md p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-[#0B1F3A]">Recall Compliance Monitoring Report</h2>
                  <p className="text-xs text-slate-600 mt-1">
                    Export an audit-ready CSV snapshot of your screened inventory, affected stock quantities, and official government notice links.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={downloadComplianceCsv}
                  disabled={inventory.length === 0}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Download Compliance CSV
                </button>
              </div>
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-200 text-xs">
                <div>
                  <dt className="text-slate-500">Organization</dt>
                  <dd className="font-semibold text-[#0B1F3A] mt-0.5">{account.organizationName}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Total Screened SKUs</dt>
                  <dd className="font-mono font-semibold text-[#0B1F3A] mt-0.5">
                    {summary?.totalSkus ?? 0}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Confirmed / Possible</dt>
                  <dd className="font-mono font-semibold text-[#B91C1C] mt-0.5">
                    {summary?.confirmedCount ?? 0} / {summary?.possibleCount ?? 0}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Affected Units</dt>
                  <dd className="font-mono font-semibold text-[#0B1F3A] mt-0.5">
                    {(summary?.affectedUnits ?? 0).toLocaleString()}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {tab === 'alerts' && (
            <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
              <div className="p-5 border-b border-slate-200">
                <h2 className="text-base font-bold text-[#0B1F3A]">
                  Monitored Manufacturer, Supplier &amp; Category Alerts ({alerts.length})
                </h2>
              </div>
              {alerts.length === 0 ? (
                <div className="p-8 text-sm text-slate-500 text-center">
                  Add manufacturers, suppliers, or categories under Manufacturers to track matching federal notices.
                </div>
              ) : (
                <ul className="divide-y divide-slate-200">
                  {alerts.map((a) => (
                    <li key={a.id} className="p-4 hover:bg-slate-50">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 mb-1">
                        <span className="font-mono font-semibold text-[#0B1F3A]">{a.sourceAgency}</span>
                        <span>·</span>
                        <span className="font-mono">#{a.recallNumber}</span>
                        <span>·</span>
                        <span className="tabular-nums">{formatShortDate(a.publishedAt)}</span>
                        <span>·</span>
                        <span>{getCategoryLabel(a.category)}</span>
                        <span>·</span>
                        <span className={severityTextClass(a.severity)}>{a.severity}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('recall-detail', { recallId: a.id })}
                        className="text-left text-sm font-semibold text-[#0B1F3A] hover:text-[#1D4ED8] cursor-pointer"
                      >
                        {a.title}
                      </button>
                      <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
                        <span>{a.manufacturer}</span>
                        <a
                          href={safeExternalUrl(a.officialUrl)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#0B1F3A] hover:underline"
                        >
                          Official notice
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
