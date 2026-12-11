'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Edit2,
  Image as ImageIcon,
  IndianRupee,
  MonitorCheck,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  PRODUCT_UNITS,
  type CategoryItem,
  type DashboardSummary,
  type ProductItem,
} from '@smartprice/shared';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-context';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { StatusBadge } from '@/components/ui/status-badge';
import { useToast } from '@/components/ui/toast-provider';
import { api, ApiClientError } from '@/lib/api';
import { formatInr } from '@/lib/format';
import { processUploadedImageFile } from '@/lib/image-upload';

interface LastPriceUpdateState {
  productName: string;
  updateId: string;
  datasetVersion: number;
  sellingPrice: number;
  offerPrice: number | null;
  updatedAt: string;
  publishedToDisplay: boolean;
  checkingSync: boolean;
  syncSummary: {
    pairedDisplays: number;
    onlineDisplays: number;
    syncedCount: number;
    failedDevice: string | null;
  } | null;
}

export default function ProductsPage() {
  const { user } = useAuth();
  const toast = useToast();

  const [products, setProducts] = useState<ProductItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [lastPriceUpdate, setLastPriceUpdate] = useState<LastPriceUpdateState | null>(null);
  const syncPollTimersRef = useRef<number[]>([]);

  // Filters
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  // Add / Edit Product modal state
  const [formMode, setFormMode] = useState<'create' | 'edit' | null>(null);
  const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);
  const [formName, setFormName] = useState('');
  const [formSku, setFormSku] = useState('');
  const [formCategoryId, setFormCategoryId] = useState('');
  const [formUnit, setFormUnit] = useState('1 KG');
  const [formDescription, setFormDescription] = useState('');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formSellingPrice, setFormSellingPrice] = useState('');
  const [formOfferEnabled, setFormOfferEnabled] = useState(false);
  const [formOfferPrice, setFormOfferPrice] = useState('');
  const [formDisplayEnabled, setFormDisplayEnabled] = useState(true);

  // Price update confirmation modal state (FR-010)
  const [selectedProduct, setSelectedProduct] = useState<ProductItem | null>(null);
  const [newSellingPrice, setNewSellingPrice] = useState('');
  const [newOfferPrice, setNewOfferPrice] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<ProductItem | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [catList, prodRes] = await Promise.all([
        api.listCategories(),
        api.listProducts({
          search: query.trim() || undefined,
          category_id: categoryFilter !== 'ALL' ? categoryFilter : undefined,
          status: statusFilter,
          limit: 100,
        }),
      ]);
      setCategories(catList);
      setProducts(prodRes.items);
      setTotal(prodRes.total);
    } catch (err) {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load store products from the server.',
      );
    } finally {
      setLoading(false);
    }
  }, [query, categoryFilter, statusFilter, toast]);

  useEffect(() => {
    if (user?.role === 'STORE_OWNER') {
      void loadData();
    }
  }, [user, loadData]);

  useEffect(() => {
    return () => {
      syncPollTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
      syncPollTimersRef.current = [];
    };
  }, []);

  const refreshPriceSyncStatus = useCallback(async (datasetVersion: number) => {
    setLastPriceUpdate((prev) => (prev ? { ...prev, checkingSync: true } : prev));
    try {
      const dash: DashboardSummary = await api.getDashboard();
      const latestByDevice = new Map<
        string,
        DashboardSummary['recent_device_syncs'][number]
      >();
      for (const item of dash.recent_device_syncs) {
        if (!latestByDevice.has(item.device_id)) {
          latestByDevice.set(item.device_id, item);
        }
      }

      let syncedCount = 0;
      let failedDevice: string | null = null;
      for (const log of latestByDevice.values()) {
        if (log.sync_version >= datasetVersion) {
          if (log.sync_status === 'SUCCESS') {
            syncedCount += 1;
          } else if (log.sync_status === 'FAILED' && !failedDevice) {
            failedDevice = log.device_name;
          }
        }
      }

      setLastPriceUpdate((prev) =>
        prev && prev.datasetVersion === datasetVersion
          ? {
              ...prev,
              checkingSync: false,
              syncSummary: {
                pairedDisplays: dash.paired_displays,
                onlineDisplays: dash.online_displays,
                syncedCount,
                failedDevice,
              },
            }
          : prev,
      );
    } catch {
      setLastPriceUpdate((prev) => (prev ? { ...prev, checkingSync: false } : prev));
    }
  }, []);

  const openAddModal = () => {
    const activeCat = categories.find((c) => c.is_active) || categories[0];
    setFormMode('create');
    setEditingProduct(null);
    setFormName('');
    setFormSku('');
    setFormCategoryId(activeCat?.id || '');
    setFormUnit('1 KG');
    setFormDescription('');
    setFormImageUrl('');
    setFormSellingPrice('');
    setFormOfferEnabled(false);
    setFormOfferPrice('');
    setFormDisplayEnabled(true);
  };

  const openEditModal = (item: ProductItem) => {
    setFormMode('edit');
    setEditingProduct(item);
    setFormName(item.product_name);
    setFormSku(item.sku || '');
    setFormCategoryId(item.category_id);
    setFormUnit(item.unit);
    setFormDescription(item.description || '');
    setFormImageUrl(item.image_url || '');
    setFormSellingPrice(item.selling_price.toFixed(2));
    const hasOffer = item.offer_price !== null && item.offer_price !== undefined;
    setFormOfferEnabled(hasOffer);
    setFormOfferPrice(
      hasOffer && item.offer_price !== null ? item.offer_price.toFixed(2) : '',
    );
    setFormDisplayEnabled(item.display_enabled);
  };

  const handleProductImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    processUploadedImageFile(file, {
      maxInputBytes: 5 * 1024 * 1024,
      maxDimension: 1000,
      maxDataUriLength: 480000,
      maxSvgLength: 250000,
      preferJpeg: true,
      fieldLabel: 'Product image',
      onSuccess: (uri) => setFormImageUrl(uri),
      onError: (msg) => toast.error(msg),
    });
  };

  const handleProductFormSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const cleanName = formName.trim();
    const cleanUnit = formUnit.trim();
    if (!cleanName) {
      toast.error('Product name is mandatory.');
      return;
    }
    if (!formCategoryId) {
      toast.error('Category is mandatory.');
      return;
    }
    if (!cleanUnit) {
      toast.error('Unit is mandatory.');
      return;
    }

    const selling = Number(formSellingPrice);
    const offer = formOfferEnabled && formOfferPrice.trim() ? Number(formOfferPrice) : null;
    const willBePublished =
      formMode === 'create'
        ? formDisplayEnabled
        : Boolean(editingProduct?.is_active && formDisplayEnabled);

    if (!Number.isFinite(selling) || selling < 0 || !formSellingPrice.trim()) {
      toast.error('Selling price is required and must be a non-negative amount.');
      return;
    }
    if (willBePublished && selling <= 0) {
      toast.error(
        'Products published to the screen must have a selling price greater than ₹0.00.',
      );
      return;
    }
    if (formOfferEnabled && (!formOfferPrice.trim() || offer === null)) {
      toast.error('Enter an Offer Price or disable the Enable Offer Price toggle.');
      return;
    }
    if (offer !== null && (!Number.isFinite(offer) || offer <= 0 || offer >= selling)) {
      toast.error(
        'Offer price must be greater than ₹0.00 and lower than the selling price.',
      );
      return;
    }

    setSaving(true);
    try {
      if (formMode === 'create') {
        await api.createProduct({
          product_name: cleanName,
          category_id: formCategoryId,
          unit: cleanUnit,
          selling_price: selling,
          offer_price: offer,
          sku: formSku.trim() || null,
          description: formDescription.trim() || null,
          image_url: formImageUrl.trim() || null,
          display_enabled: formDisplayEnabled,
        });
        toast.success('Added successfully!');
      } else if (formMode === 'edit' && editingProduct) {
        await api.updateProduct(editingProduct.id, {
          product_name: cleanName,
          category_id: formCategoryId,
          unit: cleanUnit,
          selling_price: selling,
          offer_price: offer,
          sku: formSku.trim() || null,
          description: formDescription.trim() || null,
          image_url: formImageUrl.trim() || null,
          display_enabled: formDisplayEnabled,
        });
        toast.success('Updated successfully!');
      }

      setFormMode(null);
      await loadData();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'Failed to save product.',
      );
    } finally {
      setSaving(false);
    }
  };

  const openPriceModal = (product: ProductItem) => {
    setSelectedProduct(product);
    setNewSellingPrice(product.selling_price.toFixed(2));
    setNewOfferPrice(product.offer_price !== null ? product.offer_price.toFixed(2) : '');
  };

  const confirmPriceUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;

    const selling = Number(newSellingPrice);
    const offer = newOfferPrice.trim() ? Number(newOfferPrice) : null;

    if (!Number.isFinite(selling) || selling < 0) {
      toast.error('Selling price must be a non-negative monetary amount.');
      return;
    }
    if (selectedProduct.is_active && selectedProduct.display_enabled && selling <= 0) {
      toast.error(
        'Products published to the screen must have a selling price greater than ₹0.00.',
      );
      return;
    }
    if (offer !== null && (!Number.isFinite(offer) || offer <= 0 || offer >= selling)) {
      toast.error(
        'Offer price must be greater than ₹0.00 and lower than selling price.',
      );
      return;
    }

    setSaving(true);
    try {
      const saved = await api.updateProductPrice(selectedProduct.id, {
        selling_price: selling,
        offer_price: offer,
        confirm_change: true,
      });
      const publishedToDisplay =
        selectedProduct.is_active && selectedProduct.display_enabled;
      syncPollTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
      syncPollTimersRef.current = [];

      setLastPriceUpdate({
        productName: selectedProduct.product_name,
        updateId: saved.update_id,
        datasetVersion: saved.dataset_version,
        sellingPrice: saved.selling_price,
        offerPrice: saved.offer_price,
        updatedAt: saved.updated_at,
        publishedToDisplay,
        checkingSync: publishedToDisplay,
        syncSummary: null,
      });
      toast.success('Updated successfully!');
      setSelectedProduct(null);
      await loadData();

      if (publishedToDisplay) {
        void refreshPriceSyncStatus(saved.dataset_version);
        const t1 = window.setTimeout(
          () => void refreshPriceSyncStatus(saved.dataset_version),
          2000,
        );
        const t2 = window.setTimeout(
          () => void refreshPriceSyncStatus(saved.dataset_version),
          5000,
        );
        syncPollTimersRef.current = [t1, t2];
      }
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'Failed to update product price.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (item: ProductItem) => {
    try {
      await api.updateProductStatus(item.id, !item.is_active);
      toast.success('Updated successfully!');
      await loadData();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'Failed to update product status.',
      );
    }
  };

  const confirmSoftDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await api.deleteProduct(deleteTarget.id);
      toast.success('Deleted successfully!');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'Failed to delete product.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Products & Price Updates"
      subtitle={`Manage store products, bilingual names, display visibility, and confirmed price changes (${total} total).`}
      actions={
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
        >
          <Plus className="h-4 w-4" />
          <span>Add Product</span>
        </button>
      }
    >
      <div className="space-y-5">
        {lastPriceUpdate && (
          <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-3.5 text-sm text-emerald-950 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <div className="space-y-1">
                <p className="font-semibold">
                  Display Sync Status — &ldquo;{lastPriceUpdate.productName}&rdquo;:{' '}
                  {formatInr(lastPriceUpdate.sellingPrice)}
                  {lastPriceUpdate.offerPrice !== null && (
                    <span className="ml-1.5 text-emerald-700">
                      (Offer {formatInr(lastPriceUpdate.offerPrice)})
                    </span>
                  )}
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-emerald-800">
                  <span>
                    Update ID:{' '}
                    <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px]">
                      {lastPriceUpdate.updateId.slice(0, 8)}
                    </code>
                  </span>
                  <span>Dataset v{lastPriceUpdate.datasetVersion}</span>
                  <span className="inline-flex items-center gap-1 font-medium">
                    <MonitorCheck className="h-3.5 w-3.5" />
                    {!lastPriceUpdate.publishedToDisplay
                      ? 'Saved in history (currently hidden from TV display).'
                      : !lastPriceUpdate.syncSummary
                        ? 'Checking display sync status...'
                        : lastPriceUpdate.syncSummary.pairedDisplays === 0
                          ? 'No display devices paired yet.'
                          : lastPriceUpdate.syncSummary.failedDevice
                            ? `Sync warning on ${lastPriceUpdate.syncSummary.failedDevice}`
                            : lastPriceUpdate.syncSummary.syncedCount > 0
                              ? `Synced to ${lastPriceUpdate.syncSummary.syncedCount} of ${lastPriceUpdate.syncSummary.pairedDisplays} paired display(s)`
                              : `Broadcasted to ${lastPriceUpdate.syncSummary.onlineDisplays} online / ${lastPriceUpdate.syncSummary.pairedDisplays} paired display(s) (sync pending)`}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {lastPriceUpdate.publishedToDisplay && (
                <button
                  type="button"
                  disabled={lastPriceUpdate.checkingSync}
                  onClick={() =>
                    void refreshPriceSyncStatus(lastPriceUpdate.datasetVersion)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${lastPriceUpdate.checkingSync ? 'animate-spin' : ''}`}
                  />
                  <span>Refresh sync</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setLastPriceUpdate(null)}
                className="rounded-lg px-2 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Search & Filters */}
        <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search product name (EN / தமிழ்) or SKU..."
              className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
          >
            <option value="ALL">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.category_name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')
            }
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active Only</option>
            <option value="INACTIVE">Inactive Only</option>
          </select>
        </div>

        {/* Products Table */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="w-20 px-5 py-3">Image</th>
                  <th className="px-5 py-3">Product (EN / தமிழ்)</th>
                  <th className="px-5 py-3">Category</th>
                  <th className="px-5 py-3">Unit</th>
                  <th className="px-5 py-3">Selling Price</th>
                  <th className="px-5 py-3">Offer Price</th>
                  <th className="px-5 py-3">Status / Display</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && products.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-5 py-10 text-center text-slate-500">
                      Loading store products...
                    </td>
                  </tr>
                ) : products.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-5 py-10 text-center text-slate-500">
                      No products match the selected filters.
                    </td>
                  </tr>
                ) : (
                  products.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                          {item.image_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.image_url}
                              alt={item.product_name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <ImageIcon className="h-5 w-5 text-slate-400" />
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-slate-900">{item.product_name}</p>
                        {item.sku && (
                          <p className="text-xs text-slate-500">SKU: {item.sku}</p>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">{item.category_name}</td>
                      <td className="px-5 py-3.5 text-slate-700">{item.unit}</td>
                      <td className="px-5 py-3.5 font-semibold text-slate-900">
                        {formatInr(item.selling_price)}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-emerald-700">
                        {formatInr(item.offer_price)}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge tone={item.is_active ? 'emerald' : 'rose'}>
                            {item.is_active ? 'Active' : 'Inactive'}
                          </StatusBadge>
                          <StatusBadge
                            tone={
                              item.is_active && item.display_enabled ? 'emerald' : 'slate'
                            }
                          >
                            {item.is_active && item.display_enabled
                              ? 'Published'
                              : 'Hidden'}
                          </StatusBadge>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openPriceModal(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                          >
                            <IndianRupee className="h-3.5 w-3.5" />
                            <span>Update Price</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleStatus(item)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            {item.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Add / Edit Product Modal (SRS FR-006 & FR-007) */}
      {formMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/40 p-4">
          <form
            onSubmit={handleProductFormSubmit}
            className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <h2 className="text-lg font-bold text-slate-900">
              {formMode === 'create' ? 'Add Product' : 'Edit Product'}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Supports Tamil &amp; English Unicode names (e.g., Basmati Rice / பாஸ்மதி அரிசி).
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Product Name (EN / தமிழ்)
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Basmati Rice / பாஸ்மதி அரிசி"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Category
                  </label>
                  <select
                    required
                    value={formCategoryId}
                    onChange={(e) => setFormCategoryId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  >
                    {categories.length === 0 && (
                      <option value="">No categories available</option>
                    )}
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.category_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700">Unit</label>
                  <input
                    type="text"
                    required
                    list="smartprice-units"
                    value={formUnit}
                    onChange={(e) => setFormUnit(e.target.value)}
                    placeholder="1 KG"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                  <datalist id="smartprice-units">
                    {PRODUCT_UNITS.map((u) => (
                      <option key={u} value={u} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
                  <div>
                    <label className="block text-sm font-medium text-slate-700">
                      Selling Price (₹) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      required
                      value={formSellingPrice}
                      onChange={(e) => setFormSellingPrice(e.target.value)}
                      placeholder="0.00"
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                    />
                  </div>

                  <label className="inline-flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800">
                    <span>Enable Offer Price</span>
                    <input
                      type="checkbox"
                      checked={formOfferEnabled}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setFormOfferEnabled(checked);
                        if (!checked) setFormOfferPrice('');
                      }}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                    />
                  </label>
                </div>

                {formOfferEnabled && (
                  <div className="space-y-2 border-t border-slate-200 pt-3">
                    <div>
                      <label className="block text-sm font-medium text-slate-700">
                        Offer Price (₹) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min={0.01}
                        required
                        value={formOfferPrice}
                        onChange={(e) => setFormOfferPrice(e.target.value)}
                        placeholder="Must be lower than selling price"
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                      />
                    </div>
                    {(() => {
                      const s = Number(formSellingPrice);
                      const o = Number(formOfferPrice);
                      if (
                        formOfferPrice.trim() &&
                        Number.isFinite(s) &&
                        Number.isFinite(o) &&
                        s > 0 &&
                        o > 0 &&
                        o < s
                      ) {
                        const savings = Math.round((s - o) * 100) / 100;
                        const pct = Math.round((savings / s) * 100);
                        return (
                          <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                            <span>TV Display Preview: Offer {formatInr(o)} (was {formatInr(s)})</span>
                            <span>Save {formatInr(savings)} ({pct}% OFF)</span>
                          </div>
                        );
                      }
                      return null;
                    })()}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 items-center gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    SKU (Optional)
                  </label>
                  <input
                    type="text"
                    value={formSku}
                    onChange={(e) => setFormSku(e.target.value)}
                    placeholder="e.g. RICE-002"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <label className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={formDisplayEnabled}
                    onChange={(e) => setFormDisplayEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                  />
                  <span>Show on Display</span>
                </label>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Product Image (Optional)
                </label>
                <div className="mt-1 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
                    {formImageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={formImageUrl}
                        alt="Product preview"
                        className="h-full w-full object-contain p-1"
                      />
                    ) : (
                      <ImageIcon className="h-6 w-6 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <input
                      type="text"
                      value={formImageUrl}
                      onChange={(e) => setFormImageUrl(e.target.value)}
                      placeholder="https://... or upload image from computer"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50">
                        <Upload className="h-3.5 w-3.5 text-emerald-700" />
                        <span>{formImageUrl ? 'Replace Image' : 'Upload Image'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          onChange={handleProductImageUpload}
                          className="sr-only"
                        />
                      </label>
                      {formImageUrl && (
                        <button
                          type="button"
                          onClick={() => setFormImageUrl('')}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Description (Optional)
                </label>
                <textarea
                  rows={2}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFormMode(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {saving
                  ? 'Saving...'
                  : formMode === 'create'
                    ? 'Add Product'
                    : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Price Confirmation Modal (SRS FR-010 & FR-012) */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={confirmPriceUpdate}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <h2 className="text-lg font-bold text-slate-900">Confirm Price Update</h2>
            <p className="mt-1 text-sm font-medium text-slate-700">
              {selectedProduct.product_name} ({selectedProduct.unit})
            </p>

            <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
              <div>
                <p className="text-xs text-slate-500">Current Selling</p>
                <p className="font-semibold text-slate-900">
                  {formatInr(selectedProduct.selling_price)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Current Offer</p>
                <p className="font-semibold text-slate-900">
                  {formatInr(selectedProduct.offer_price)}
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  New Selling Price (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={newSellingPrice}
                  onChange={(e) => setNewSellingPrice(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Optional Offer Price (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={newOfferPrice}
                  onChange={(e) => setNewOfferPrice(e.target.value)}
                  placeholder="Leave blank if no offer"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              {/* Old vs New Price Comparison Preview (SRS 7.2 Step 10) */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs">
                <p className="font-semibold uppercase tracking-wide text-emerald-900">
                  Price Change Summary (Old → New)
                </p>
                <div className="mt-2 space-y-1.5 text-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600">Selling Price:</span>
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <span className="text-slate-500">
                        {formatInr(selectedProduct.selling_price)}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-emerald-700" />
                      <span className="text-emerald-900">
                        {newSellingPrice.trim() && Number.isFinite(Number(newSellingPrice))
                          ? formatInr(Number(newSellingPrice))
                          : '—'}
                      </span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600">Offer Price:</span>
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <span className="text-slate-500">
                        {selectedProduct.offer_price !== null
                          ? formatInr(selectedProduct.offer_price)
                          : 'None'}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-emerald-700" />
                      <span className="text-emerald-900">
                        {newOfferPrice.trim() && Number.isFinite(Number(newOfferPrice))
                          ? formatInr(Number(newOfferPrice))
                          : 'None'}
                      </span>
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {saving ? 'Updating...' : 'Confirm & Save Price'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Soft Delete Confirmation Modal (SRS 7.1) */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Product"
        description={
          deleteTarget ? (
            <>
              Delete{' '}
              <span className="font-semibold text-slate-900">
                {deleteTarget.product_name}
              </span>
              ? This soft-deletes the product so it is removed from display screens while preserving all price history and audit records.
            </>
          ) : null
        }
        loading={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmSoftDelete()}
      />
    </AppShell>
  );
}
