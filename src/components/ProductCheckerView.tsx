import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Car,
  CheckCircle2,
  ExternalLink,
  PackageSearch,
  ScanBarcode,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  apiFetch,
  formatShortDate,
  safeExternalUrl,
  severityTextClass,
  type UserProfile,
} from '../lib/api.ts';
import { getCategoryLabel, RECALL_CATEGORIES } from '../shared/categories.ts';
import type { ProductCheckResult } from '../shared/matching.ts';
import type { AppRoute } from './Layout.tsx';

interface ProductCheckerViewProps {
  user: UserProfile | null;
  onNavigate: (
    route: AppRoute,
    params?: { recallId?: number; authMode?: 'login' | 'register' },
  ) => void;
}

export function ProductCheckerView({ user, onNavigate }: ProductCheckerViewProps) {
  const [freeText, setFreeText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [parseNote, setParseNote] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  const [productName, setProductName] = useState('');
  const [brand, setBrand] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [modelNumber, setModelNumber] = useState('');
  const [barcode, setBarcode] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [lotNumber, setLotNumber] = useState('');
  const [category, setCategory] = useState('other-consumer-products');

  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [result, setResult] = useState<ProductCheckResult | null>(null);

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [barcodeSupportMsg, setBarcodeSupportMsg] = useState<string | null>(null);
  const resultsRef = useRef<HTMLElement | null>(null);

  // Mode switcher: Consumer Products vs. Live NHTSA Vehicle / VIN Lookup
  const [mode, setMode] = useState<'product' | 'vehicle'>('product');
  const [vin, setVin] = useState('');
  const [vehYear, setVehYear] = useState('');
  const [vehMake, setVehMake] = useState('');
  const [vehModel, setVehModel] = useState('');
  const [vehChecking, setVehChecking] = useState(false);
  const [vehError, setVehError] = useState<string | null>(null);
  const [vehResult, setVehResult] = useState<{
    vehicle: {
      vin: string | null;
      make: string;
      model: string;
      modelYear: number;
      manufacturer: string | null;
      vehicleType: string | null;
    };
    campaigns: Array<{
      recallId: number;
      campaignNumber: string;
      title: string;
      component: string;
      severity: string;
      summary: string;
      consequence: string;
      remedy: string | null;
      publishedAt: string;
      parkIt: boolean;
      parkOutside: boolean;
      officialUrl: string;
    }>;
    safetyDisclaimer: string;
  } | null>(null);
  const vehResultsRef = useRef<HTMLElement | null>(null);

  const handleGeminiParse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!freeText.trim()) return;
    setParsing(true);
    setParseError(null);
    setParseNote(null);

    try {
      const res = await apiFetch<{
        extracted: {
          productName: string;
          brand: string;
          manufacturer: string;
          modelNumber: string;
          barcode: string;
          serialNumber: string;
          lotNumber: string;
          suggestedCategory: string;
          extractionNotes: string;
        };
      }>('/api/checker/parse', {
        method: 'POST',
        body: JSON.stringify({ description: freeText.trim() }),
      });

      const ex = res.extracted;
      if (ex.productName) setProductName(ex.productName);
      if (ex.brand) setBrand(ex.brand);
      if (ex.manufacturer) setManufacturer(ex.manufacturer);
      if (ex.modelNumber) setModelNumber(ex.modelNumber);
      if (ex.barcode) setBarcode(ex.barcode);
      if (ex.serialNumber) setSerialNumber(ex.serialNumber);
      if (ex.lotNumber) setLotNumber(ex.lotNumber);
      if (ex.suggestedCategory) setCategory(ex.suggestedCategory);
      setParseNote(ex.extractionNotes);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Unable to parse product description.');
    } finally {
      setParsing(false);
    }
  };

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setChecking(true);
    setCheckError(null);
    setSavedNotice(null);

    try {
      const res = await apiFetch<ProductCheckResult>('/api/checker/check', {
        method: 'POST',
        body: JSON.stringify({
          productName: productName.trim() || undefined,
          brand: brand.trim() || undefined,
          manufacturer: manufacturer.trim() || undefined,
          modelNumber: modelNumber.trim() || undefined,
          barcode: barcode.trim() || undefined,
          serialNumber: serialNumber.trim() || undefined,
          lotNumber: lotNumber.trim() || undefined,
        }),
      });
      setResult(res);
      requestAnimationFrame(() => {
        resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } catch (err) {
      setCheckError(err instanceof Error ? err.message : 'Product check failed.');
    } finally {
      setChecking(false);
    }
  };

  const handleBarcodeImageScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBarcodeSupportMsg(null);
    const Detector = (window as unknown as { BarcodeDetector?: new (opts?: { formats: string[] }) => { detect: (img: ImageBitmap) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector;
    if (!Detector) {
      setBarcodeSupportMsg(
        'In-browser BarcodeDetector API is not supported in this browser. Please enter the 12–13 digit UPC/GTIN digits manually.',
      );
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const detector = new Detector({ formats: ['upc_a', 'upc_e', 'ean_13', 'ean_8', 'code_128'] });
      const codes = await detector.detect(bitmap);
      if (codes.length > 0 && codes[0].rawValue) {
        setBarcode(codes[0].rawValue);
        setBarcodeSupportMsg(`Barcode detected: ${codes[0].rawValue}`);
      } else {
        setBarcodeSupportMsg('No readable barcode found in image. Enter the UPC/GTIN digits manually.');
      }
    } catch {
      setBarcodeSupportMsg('Could not decode barcode image. Enter the UPC/GTIN digits manually.');
    }
  };

  const handleSaveToMyProducts = async () => {
    if (!user) {
      onNavigate('auth', { authMode: 'login' });
      return;
    }
    if (!productName.trim()) {
      setCheckError('Enter a product name before saving to My Products.');
      return;
    }
    setSaving(true);
    setSavedNotice(null);
    try {
      await apiFetch('/api/products', {
        method: 'POST',
        body: JSON.stringify({
          productName: productName.trim(),
          brand: brand.trim() || null,
          manufacturer: manufacturer.trim() || null,
          modelNumber: modelNumber.trim() || null,
          upc: barcode.trim() || null,
          serialNumber: serialNumber.trim() || null,
          lotNumber: lotNumber.trim() || null,
          category,
          monitoringEnabled: true,
        }),
      });
      setSavedNotice('Product saved to My Products with continuous recall monitoring enabled.');
    } catch (err) {
      setCheckError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleVehicleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setVehChecking(true);
    setVehError(null);
    setSavedNotice(null);
    try {
      const res = await apiFetch<NonNullable<typeof vehResult>>('/api/checker/vehicle', {
        method: 'POST',
        body: JSON.stringify({
          vin: vin.trim() || undefined,
          make: vehMake.trim() || undefined,
          model: vehModel.trim() || undefined,
          modelYear: vehYear.trim() ? Number.parseInt(vehYear.trim(), 10) : undefined,
        }),
      });
      setVehResult(res);
      requestAnimationFrame(() => {
        vehResultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } catch (err) {
      setVehError(err instanceof Error ? err.message : 'Unable to query official NHTSA vehicle recalls.');
    } finally {
      setVehChecking(false);
    }
  };

  const handleSaveVehicleToMyProducts = async () => {
    if (!user) {
      onNavigate('auth', { authMode: 'login' });
      return;
    }
    if (!vehResult) return;
    setSaving(true);
    setVehError(null);
    setSavedNotice(null);
    try {
      const v = vehResult.vehicle;
      await apiFetch('/api/products', {
        method: 'POST',
        body: JSON.stringify({
          productName: `${v.modelYear} ${v.make} ${v.model}`,
          brand: v.make,
          manufacturer: v.manufacturer || v.make,
          modelNumber: `${v.make}-${v.model}-${v.modelYear}`.toUpperCase().replace(/\s+/g, '-'),
          serialNumber: v.vin,
          category: 'vehicles-and-automotive',
          monitoringEnabled: true,
        }),
      });
      setSavedNotice('Vehicle saved to My Products with continuous recall monitoring enabled.');
    } catch (err) {
      setVehError(err instanceof Error ? err.message : 'Unable to save vehicle.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="pb-6 border-b border-slate-200 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-[#0B1F3A] tracking-tight">Product Intelligence Checker</h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-3xl leading-relaxed">
            Check consumer goods deterministically against imported federal recall records, or look up any vehicle live via the official NHTSA VIN &amp; Recalls API.
          </p>
        </div>

        {/* Mode Switcher */}
        <div
          role="tablist"
          aria-label="Checker mode"
          className="inline-flex p-1 bg-slate-100 border border-slate-200 rounded-md shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'product'}
            onClick={() => setMode('product')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'product'
                ? 'bg-white text-[#0B1F3A] shadow-xs'
                : 'text-slate-600 hover:text-[#0B1F3A]'
            }`}
          >
            <PackageSearch className="w-3.5 h-3.5" aria-hidden="true" />
            Consumer Products
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'vehicle'}
            onClick={() => setMode('vehicle')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'vehicle'
                ? 'bg-white text-[#0B1F3A] shadow-xs'
                : 'text-slate-600 hover:text-[#0B1F3A]'
            }`}
          >
            <Car className="w-3.5 h-3.5" aria-hidden="true" />
            Vehicles &amp; VIN (Live NHTSA)
          </button>
        </div>
      </div>

      {mode === 'vehicle' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-md p-6 space-y-5">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A]">
                Live Official NHTSA Vehicle &amp; VIN Recall Lookup
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Enter a 17-character Vehicle Identification Number (VIN) to decode automatically via the official NHTSA vPIC API, or enter Year, Make, and Model directly.
              </p>
            </div>

            <form onSubmit={handleVehicleLookup} className="space-y-4">
              <div>
                <label htmlFor="veh-vin" className="block text-xs font-medium text-slate-700 mb-1">
                  17-Character VIN (recommended)
                </label>
                <input
                  id="veh-vin"
                  type="text"
                  maxLength={17}
                  value={vin}
                  onChange={(e) => setVin(e.target.value.toUpperCase())}
                  placeholder="e.g. 1FTFW1E84MFA00001"
                  className="w-full sm:w-96 h-10 px-3 text-sm font-mono uppercase border border-slate-300 rounded-md"
                />
              </div>

              <div className="flex items-center gap-3 text-xs text-slate-400">
                <div className="h-px flex-1 bg-slate-200" />
                <span>or search by Year, Make &amp; Model</span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="veh-year" className="block text-xs font-medium text-slate-700 mb-1">
                    Model Year
                  </label>
                  <input
                    id="veh-year"
                    type="number"
                    min={1966}
                    max={2027}
                    value={vehYear}
                    onChange={(e) => setVehYear(e.target.value)}
                    placeholder="e.g. 2023"
                    className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="veh-make" className="block text-xs font-medium text-slate-700 mb-1">
                    Make
                  </label>
                  <input
                    id="veh-make"
                    type="text"
                    value={vehMake}
                    onChange={(e) => setVehMake(e.target.value)}
                    placeholder="e.g. Ford, Toyota, Honda"
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="veh-model" className="block text-xs font-medium text-slate-700 mb-1">
                    Model
                  </label>
                  <input
                    id="veh-model"
                    type="text"
                    value={vehModel}
                    onChange={(e) => setVehModel(e.target.value)}
                    placeholder="e.g. F-150, RAV4, Accord"
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              {vehError && (
                <div className="p-3 bg-[#FEF2F2] border border-red-200 rounded-md text-xs text-[#B91C1C]">
                  {vehError}
                </div>
              )}

              {savedNotice && (
                <div className="p-3 bg-[#F0FDF4] border border-emerald-200 rounded-md text-xs text-[#15803D]">
                  {savedNotice}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={vehChecking}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] disabled:opacity-50 cursor-pointer"
                >
                  <Search className="w-4 h-4" aria-hidden="true" />
                  {vehChecking ? 'Querying Official NHTSA API…' : 'Check Official NHTSA Recalls'}
                </button>
                {vehResult && (
                  <button
                    type="button"
                    onClick={handleSaveVehicleToMyProducts}
                    disabled={saving}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#0B1F3A] bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    <BookmarkPlus className="w-4 h-4" aria-hidden="true" />
                    {user ? (saving ? 'Saving…' : 'Save Vehicle to My Products') : 'Sign In to Monitor Vehicle'}
                  </button>
                )}
              </div>
            </form>
          </section>

          {vehResult && (
            <section ref={vehResultsRef} className="space-y-5 scroll-mt-20" aria-live="polite">
              {/* Decoded Vehicle Summary */}
              <div className="bg-white border border-slate-200 rounded-md p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-[11px] font-mono text-slate-500">DECODED VEHICLE PROFILE</p>
                  <h3 className="text-lg font-bold text-[#0B1F3A] mt-0.5">
                    {vehResult.vehicle.modelYear} {vehResult.vehicle.make} {vehResult.vehicle.model}
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {[
                      vehResult.vehicle.vin && `VIN ${vehResult.vehicle.vin}`,
                      vehResult.vehicle.manufacturer,
                      vehResult.vehicle.vehicleType,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">NHTSA Campaigns Found</p>
                  <p
                    className={`text-2xl font-bold font-mono tabular-nums ${
                      vehResult.campaigns.length > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                    }`}
                  >
                    {vehResult.campaigns.length}
                  </p>
                </div>
              </div>

              <div className="p-4 bg-white border border-slate-200 rounded-md text-xs text-slate-700">
                <strong className="font-semibold text-[#0B1F3A]">Official NHTSA Verification Notice:</strong>{' '}
                {vehResult.safetyDisclaimer}
              </div>

              {vehResult.campaigns.length === 0 ? (
                <div className="p-6 bg-[#F0FDF4] border border-emerald-200 rounded-md">
                  <div className="flex items-center gap-2 text-[#15803D] font-bold text-base">
                    <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                    <span>No NHTSA Recall Campaigns Returned for This Model Year</span>
                  </div>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-md divide-y divide-slate-200">
                  {vehResult.campaigns.map((c) => (
                    <div key={c.campaignNumber} className="p-5 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-[#0B1F3A]">NHTSA</span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">#{c.campaignNumber}</span>
                        <span>·</span>
                        <span className="tabular-nums">{formatShortDate(c.publishedAt)}</span>
                        <span>·</span>
                        <span className={severityTextClass(c.severity)}>{c.severity}</span>
                        {c.parkIt && (
                          <>
                            <span>·</span>
                            <span className="font-bold text-[#B91C1C]">DO NOT DRIVE ADVISORY</span>
                          </>
                        )}
                        {c.parkOutside && (
                          <>
                            <span>·</span>
                            <span className="font-bold text-[#B45309]">PARK OUTSIDE ADVISORY</span>
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => onNavigate('recall-detail', { recallId: c.recallId })}
                        className="text-left text-base font-semibold text-[#0B1F3A] hover:text-[#1D4ED8] cursor-pointer"
                      >
                        {c.title}
                      </button>

                      <p className="text-sm text-slate-700">{c.consequence}</p>
                      {c.remedy && (
                        <p className="text-xs text-slate-600 bg-[#F8FAFC] p-3 rounded border border-slate-200">
                          <strong className="font-semibold text-[#0B1F3A]">Remedy:</strong> {c.remedy}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                        <span className="text-slate-500">Component: {c.component}</span>
                        <div className="flex items-center gap-4">
                          <button
                            type="button"
                            onClick={() => onNavigate('recall-detail', { recallId: c.recallId })}
                            className="font-semibold text-[#0B1F3A] hover:underline cursor-pointer"
                          >
                            Inspect Full Recall →
                          </button>
                          <a
                            href={safeExternalUrl(c.officialUrl)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#0B1F3A] hover:underline"
                          >
                            Official NHTSA Notice
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {mode === 'product' && (
        <div className="space-y-8">
          {/* Optional Gemini Free-Text Description Extractor */}
      <section className="bg-white border border-slate-200 rounded-md p-6">
        <div className="flex items-center gap-2 text-[#0B1F3A] mb-2">
          <Sparkles className="w-4 h-4" aria-hidden="true" />
          <h2 className="text-base font-bold">Optional: Extract Identifiers from a Product Description (Gemini AI)</h2>
        </div>
        <p className="text-xs text-slate-600 mb-3">
          Paste text from an order confirmation, packaging label, or product description to prefill the structured fields below for your review.
        </p>
        <form onSubmit={handleGeminiParse} className="flex flex-col sm:flex-row gap-2.5">
          <label htmlFor="ai-product-desc" className="sr-only">
            Product description for AI field extraction
          </label>
          <input
            id="ai-product-desc"
            type="text"
            value={freeText}
            onChange={(e) => setFreeText(e.target.value)}
            placeholder='e.g. "HALO Lipstick Power Bank model HAL-PBK-0060 by Alliance Sports Group"'
            className="flex-1 h-10 px-3 text-sm border border-slate-300 rounded-md"
          />
          <button
            type="submit"
            disabled={parsing || !freeText.trim()}
            className="h-10 px-4 text-xs font-semibold text-[#0B1F3A] bg-slate-100 border border-slate-300 rounded-md hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {parsing ? 'Extracting…' : 'Extract Fields'}
          </button>
        </form>
        {parseNote && <p className="mt-2.5 text-xs text-[#15803D]">{parseNote}</p>}
        {parseError && <p className="mt-2.5 text-xs text-[#B45309]">{parseError}</p>}
      </section>

      {/* Structured Deterministic Check Form */}
      <section className="bg-white border border-slate-200 rounded-md p-6">
        <h2 className="text-base font-bold text-[#0B1F3A] mb-4">Structured Product Identifiers</h2>
        <form onSubmit={handleCheck} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="chk-name" className="block text-xs font-medium text-slate-700 mb-1">
                Product Name
              </label>
              <input
                id="chk-name"
                type="text"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="e.g. Lipstick Power Bank"
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label htmlFor="chk-brand" className="block text-xs font-medium text-slate-700 mb-1">
                Brand
              </label>
              <input
                id="chk-brand"
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g. HALO, Ford, KitchenAid"
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label htmlFor="chk-mfg" className="block text-xs font-medium text-slate-700 mb-1">
                Manufacturer
              </label>
              <input
                id="chk-mfg"
                type="text"
                value={manufacturer}
                onChange={(e) => setManufacturer(e.target.value)}
                placeholder="e.g. Alliance Sports Group"
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label htmlFor="chk-model" className="block text-xs font-medium text-slate-700 mb-1">
                Model Number
              </label>
              <input
                id="chk-model"
                type="text"
                value={modelNumber}
                onChange={(e) => setModelNumber(e.target.value)}
                placeholder="e.g. HAL-PBK-0060"
                className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label htmlFor="chk-barcode" className="block text-xs font-medium text-slate-700 mb-1">
                UPC / GTIN Barcode
              </label>
              <div className="flex gap-1.5">
                <input
                  id="chk-barcode"
                  type="text"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  placeholder="12 or 13 digit barcode"
                  className="flex-1 h-10 px-3 text-sm font-mono border border-slate-300 rounded-md"
                />
                <label
                  title="Scan barcode from photo (supported browsers)"
                  className="h-10 px-2.5 border border-slate-300 rounded-md flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer shrink-0"
                >
                  <ScanBarcode className="w-4 h-4" aria-hidden="true" />
                  <span className="sr-only">Upload barcode photo</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleBarcodeImageScan}
                    className="hidden"
                  />
                </label>
              </div>
              {barcodeSupportMsg && (
                <p className="mt-1 text-[11px] text-slate-600">{barcodeSupportMsg}</p>
              )}
            </div>

            <div>
              <label htmlFor="chk-serial" className="block text-xs font-medium text-slate-700 mb-1">
                Serial Number / VIN
              </label>
              <input
                id="chk-serial"
                type="text"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                placeholder="Serial number or range"
                className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label htmlFor="chk-lot" className="block text-xs font-medium text-slate-700 mb-1">
                Lot / Batch Number
              </label>
              <input
                id="chk-lot"
                type="text"
                value={lotNumber}
                onChange={(e) => setLotNumber(e.target.value)}
                placeholder="e.g. NFI26265ODP"
                className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label htmlFor="chk-category" className="block text-xs font-medium text-slate-700 mb-1">
                Category (for saving)
              </label>
              <select
                id="chk-category"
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

          {checkError && (
            <div className="p-3 bg-[#FEF2F2] border border-red-200 rounded-md text-xs text-[#B91C1C]">
              {checkError}
            </div>
          )}

          {savedNotice && (
            <div className="p-3 bg-[#F0FDF4] border border-emerald-200 rounded-md text-xs text-[#15803D]">
              {savedNotice}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={checking}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] disabled:opacity-50 cursor-pointer"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              {checking ? 'Checking Recall Database…' : 'Check Against Official Recalls'}
            </button>

            <button
              type="button"
              onClick={handleSaveToMyProducts}
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#0B1F3A] bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              <BookmarkPlus className="w-4 h-4" aria-hidden="true" />
              {user ? (saving ? 'Saving…' : 'Save & Monitor in My Products') : 'Sign In to Save & Monitor'}
            </button>
          </div>
        </form>
      </section>

      {/* Deterministic Match Evaluation Results */}
      {result && (
        <section ref={resultsRef} className="space-y-5 scroll-mt-20" aria-live="polite">
          {/* Status Classification Banner */}
          {result.overallStatus === 'confirmed' ? (
            <div className="p-6 bg-[#FEF2F2] border border-red-200 rounded-md">
              <div className="flex items-center gap-2 text-[#B91C1C] font-bold text-lg">
                <ShieldAlert className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>Confirmed Match Identified ({result.confirmedCount})</span>
              </div>
              <p className="mt-1.5 text-sm text-[#0B1F3A]">
                One or more exact unit identifiers (model number, UPC/GTIN barcode, lot code, or serial number) matched an official federal recall notice. Follow the official agency instructions immediately.
              </p>
            </div>
          ) : result.overallStatus === 'possible' ? (
            <div className="p-6 bg-[#FFFBEB] border border-amber-200 rounded-md">
              <div className="flex items-center gap-2 text-[#B45309] font-bold text-lg">
                <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>Possible Match Requiring User Verification ({result.possibleCount})</span>
              </div>
              <p className="mt-1.5 text-sm text-[#0B1F3A]">
                Brand, manufacturer, or product keywords matched official recall notices, but exact unit-level identifiers were either unavailable or not yet confirmed. Verify directly against the official notice below.
              </p>
            </div>
          ) : (
            <div className="p-6 bg-[#F0FDF4] border border-emerald-200 rounded-md">
              <div className="flex items-center gap-2 text-[#15803D] font-bold text-lg">
                <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>No Matching Recall Identified</span>
              </div>
              <p className="mt-1.5 text-sm text-[#0B1F3A]">
                No imported official recall record matched the provided identifiers at this time.
              </p>
            </div>
          )}

          {/* Mandatory Safety Disclaimer */}
          <div className="p-4 bg-white border border-slate-200 rounded-md text-xs text-slate-700 space-y-2">
            <p className="font-semibold text-[#0B1F3A]">Important Safety Notice</p>
            <p>{result.safetyDisclaimer}</p>
            {result.unavailableIdentifiers.length > 0 && (
              <p className="text-slate-600">
                <strong className="font-semibold">Identifiers not supplied in this check:</strong>{' '}
                {result.unavailableIdentifiers.join(' · ')}
              </p>
            )}
          </div>

          {/* Detailed Matched Recalls List */}
          {result.matches.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-md divide-y divide-slate-200">
              {result.matches.map((m) => (
                <div key={m.recallId} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      <span
                        className={
                          m.tier === 'confirmed'
                            ? 'font-bold text-[#B91C1C]'
                            : 'font-bold text-[#B45309]'
                        }
                      >
                        {m.tier === 'confirmed'
                          ? 'CONFIRMED MATCH'
                          : 'POSSIBLE MATCH — VERIFY'}
                      </span>
                      <span>·</span>
                      <span className="font-mono font-semibold text-[#0B1F3A]">{m.sourceAgency}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">#{m.recallNumber}</span>
                      <span>·</span>
                      <span className="tabular-nums">{formatShortDate(m.publishedAt)}</span>
                      <span>·</span>
                      <span>{getCategoryLabel(m.category)}</span>
                      <span>·</span>
                      <span className={severityTextClass(m.severity)}>{m.severity}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onNavigate('recall-detail', { recallId: m.recallId })}
                    className="text-left text-base font-semibold text-[#0B1F3A] hover:text-[#1D4ED8] cursor-pointer"
                  >
                    {m.title}
                  </button>

                  <p className="text-sm text-slate-700">{m.explanation}</p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs bg-[#F8FAFC] p-3.5 rounded-md border border-slate-200">
                    <div>
                      <span className="font-semibold text-[#0B1F3A]">Matched Identifiers:</span>
                      <ul className="mt-1 space-y-0.5 text-slate-700 list-disc pl-4">
                        {m.matchedIdentifiers.map((idLabel, idx) => (
                          <li key={idx}>{idLabel}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <span className="font-semibold text-[#0B1F3A]">Unavailable / Unchecked Identifiers:</span>
                      {m.unavailableIdentifiers.length === 0 ? (
                        <p className="mt-1 text-slate-500">All published identifiers evaluated.</p>
                      ) : (
                        <ul className="mt-1 space-y-0.5 text-slate-600 list-disc pl-4">
                          {m.unavailableIdentifiers.map((u, idx) => (
                            <li key={idx}>{u}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500">Manufacturer: {m.manufacturer}</span>
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => onNavigate('recall-detail', { recallId: m.recallId })}
                        className="font-semibold text-[#0B1F3A] hover:underline cursor-pointer"
                      >
                        Inspect Full Recall →
                      </button>
                      <a
                        href={safeExternalUrl(m.officialUrl)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#0B1F3A] hover:underline"
                      >
                        Official Agency Notice
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
        </div>
      )}
    </div>
  );
}
