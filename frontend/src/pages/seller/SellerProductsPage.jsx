import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Download,
  Edit3,
  Eye,
  EyeOff,
  Package,
  Plus,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { sellerApi } from '../../api/seller';
import client from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Button } from '../../components/ui/Button';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import StatusBadge from '../../components/StatusBadge';
import { formatVND, getThumbUrl } from '../../utils/format';

const TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'ACTIVE', label: 'Đang bán' },
  { key: 'PENDING', label: 'Chờ duyệt' },
  { key: 'DRAFT', label: 'Bản nháp' },
  { key: 'OUT_OF_STOCK', label: 'Hết hàng' },
];

const EXCEL_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export default function SellerProductsPage() {
  const toast = useToast();
  const fileInputRef = useRef(null);

  const [products, setProducts] = useState([]);
  const [stats, setStats] = useState({
    total: 0,
    active: 0,
    pending: 0,
    draft: 0,
    out_of_stock: 0,
  });

  const [statusTab, setStatusTab] = useState('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  const [initialLoading, setInitialLoading] = useState(true);
  const [fetching, setFetching] = useState(false);

  const [selectedIds, setSelectedIds] = useState([]);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // State Modal sửa nhanh
  const [editingProduct, setEditingProduct] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Debounce 300ms cho ô tìm kiếm
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchInput.trim()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadProducts = useCallback(async () => {
    setFetching(true);
    try {
      const res = await sellerApi.listProducts({
        status: statusTab,
        q: debouncedQuery || undefined,
      });
      const list = res.products || res.data?.products || [];
      const st = res.stats || res.data?.stats || {};
      setProducts(list);
      setStats((prev) => ({ ...prev, ...st }));
      setSelectedIds([]);
    } catch (err) {
      toast.error(err.message || 'Không thể tải danh sách sản phẩm.');
    } finally {
      setInitialLoading(false);
      setFetching(false);
    }
  }, [statusTab, debouncedQuery, toast]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const toggleSelectAll = (checked) => {
    setSelectedIds(checked ? products.map((p) => p.id) : []);
  };

  const toggleSelectOne = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBulkAction = async (action) => {
    if (!selectedIds.length) return;
    if (
      action === 'DELETE' &&
      !window.confirm(`Xóa vĩnh viễn ${selectedIds.length} sản phẩm đã chọn?`)
    ) {
      return;
    }
    try {
      const res = await sellerApi.bulkAction(selectedIds, action);
      toast.success(res.message || 'Đã cập nhật hàng loạt thành công!');
      loadProducts();
    } catch (err) {
      toast.error(err.message || 'Thao tác hàng loạt thất bại.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await sellerApi.deleteProduct(deleteTarget.id);
      toast.success('Đã xóa sản phẩm thành công.');
      setDeleteTarget(null);
      loadProducts();
    } catch (err) {
      toast.error(err.message || 'Không thể xóa sản phẩm.');
    } finally {
      setDeleting(false);
    }
  };

  const handleExportExcel = async () => {
    try {
      const res = await client.get('/seller/products/export/csv', {
        responseType: 'blob',
      });
      const blob = new Blob([res], { type: EXCEL_MIME });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'danh_sach_san_pham_nexus.xlsx';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err.message || 'Xuất file Excel thất bại.');
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      const res = await client.get('/seller/products/template/csv', {
        responseType: 'blob',
      });
      const blob = new Blob([res], { type: EXCEL_MIME });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'mau_nhap_san_pham_nexus.xlsx';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err.message || 'Không thể tải file mẫu Excel.');
    }
  };

  const handleImportExcel = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('file', file);
    try {
      const res = await client.post('/seller/products/import/csv', formData);
      toast.success(res.message || 'Đã nhập sản phẩm vào Bản nháp!');
      setStatusTab('DRAFT');
      loadProducts();
    } catch (err) {
      toast.error(err.message || 'Nhập file Excel/CSV thất bại.');
    } finally {
      e.target.value = '';
    }
  };

  const openEditModal = (product) => {
    setEditingProduct({
      id: product.id,
      name: product.name,
      status: product.status,
      variants: (product.variants || []).map((v) => ({
        id: v.id,
        sku: v.sku,
        option_label: v.option_values
          ? Object.values(v.option_values).join(' / ')
          : 'Mặc định',
        price_amount: v.price_amount,
        stock_quantity: v.stock_quantity,
      })),
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingProduct) return;
    setSavingEdit(true);
    try {
      await sellerApi.updateProduct(editingProduct.id, {
        name: editingProduct.name.trim(),
        status: editingProduct.status,
        variants: editingProduct.variants.map((v) => ({
          id: v.id,
          price_amount: Number(v.price_amount) || 0,
          stock_quantity: Number(v.stock_quantity) || 0,
        })),
      });
      toast.success('Cập nhật sản phẩm thành công!');
      setEditingProduct(null);
      loadProducts();
    } catch (err) {
      toast.error(err.message || 'Không thể cập nhật sản phẩm.');
    } finally {
      setSavingEdit(false);
    }
  };

  const getTabCount = (key) => {
    if (key === 'ALL') return stats.total;
    if (key === 'ACTIVE') return stats.active;
    if (key === 'PENDING') return stats.pending;
    if (key === 'DRAFT') return stats.draft;
    if (key === 'OUT_OF_STOCK') return stats.out_of_stock;
    return 0;
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Quản lý Sản phẩm</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Quản lý kho hàng, giá bán và trạng thái hiển thị của gian hàng.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.csv"
            className="hidden"
            onChange={handleImportExcel}
          />
          <Button variant="outline" size="sm" onClick={handleDownloadTemplate}>
            <Download className="w-4 h-4 mr-1.5" /> Tải mẫu Excel
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="w-4 h-4 mr-1.5" /> Nhập Excel
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportExcel}>
            <Download className="w-4 h-4 mr-1.5" /> Xuất Excel
          </Button>
          <Link to="/seller/products/create">
            <Button size="sm">
              <Plus className="w-4 h-4 mr-1.5" /> Thêm sản phẩm mới
            </Button>
          </Link>
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-4 pt-3 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-1 overflow-x-auto">
            {TABS.map((tab) => {
              const active = statusTab === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => setStatusTab(tab.key)}
                  className={`px-3.5 py-2.5 text-sm font-medium border-b-2 transition whitespace-nowrap ${
                    active
                      ? 'border-brand-600 text-brand-600'
                      : 'border-transparent text-gray-500 hover:text-gray-800'
                  }`}
                >
                  {tab.label}{' '}
                  <span
                    className={`ml-1 text-xs px-1.5 py-0.5 rounded-full ${
                      active
                        ? 'bg-brand-50 text-brand-700'
                        : 'bg-gray-100 text-gray-500'
                    }`}
                  >
                    {getTabCount(tab.key)}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-72 mb-2.5">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm tên SP, mã Nexus, SKU..."
              className="input pl-9 py-1.5 text-sm"
            />
          </div>
        </div>

        {/* Thanh thao tác hàng loạt */}
        {selectedIds.length > 0 && (
          <div className="px-5 py-2.5 bg-brand-50 border-b border-brand-100 flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="font-medium text-brand-800">
              Đã chọn <b>{selectedIds.length}</b> sản phẩm
            </span>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => handleBulkAction('SUBMIT')}>
                <Send className="w-3.5 h-3.5 mr-1" /> Gửi duyệt Admin
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleBulkAction('ACTIVE')}
              >
                <Eye className="w-3.5 h-3.5 mr-1" /> Hiện bán
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleBulkAction('HIDE')}
              >
                <EyeOff className="w-3.5 h-3.5 mr-1" /> Ẩn đi
              </Button>
              <Button
                size="sm"
                variant="danger"
                onClick={() => handleBulkAction('DELETE')}
              >
                <Trash2 className="w-3.5 h-3.5 mr-1" /> Xóa đã chọn
              </Button>
            </div>
          </div>
        )}

        {/* Bảng sản phẩm (mờ nhẹ khi đang lọc, không chớp trắng) */}
        <div
          className={`overflow-x-auto transition-opacity duration-150 ${
            fetching && !initialLoading ? 'opacity-60 pointer-events-none' : ''
          }`}
        >
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50 text-gray-600 border-b text-xs uppercase font-semibold">
              <tr>
                <th className="px-4 py-3.5 w-10">
                  <input
                    type="checkbox"
                    checked={
                      products.length > 0 &&
                      selectedIds.length === products.length
                    }
                    onChange={(e) => toggleSelectAll(e.target.checked)}
                    className="rounded border-gray-300"
                  />
                </th>
                <th className="px-4 py-3.5">Sản phẩm</th>
                <th className="px-4 py-3.5">Mã Nexus</th>
                <th className="px-4 py-3.5">Giá bán</th>
                <th className="px-4 py-3.5">Tồn kho</th>
                <th className="px-4 py-3.5">Trạng thái</th>
                <th className="px-4 py-3.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {initialLoading ? (
                <tr>
                  <td colSpan="7" className="py-12 text-center text-gray-400">
                    Đang tải danh sách sản phẩm...
                  </td>
                </tr>
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan="7" className="py-14 text-center text-gray-400">
                    <Package className="w-10 h-10 mx-auto mb-2 opacity-40" />
                    <div>Chưa có sản phẩm nào phù hợp.</div>
                  </td>
                </tr>
              ) : (
                products.map((p) => {
                  const variants = p.variants || [];
                  const prices = variants.map((v) => v.price_amount);
                  const minPrice = prices.length ? Math.min(...prices) : 0;
                  const maxPrice = prices.length ? Math.max(...prices) : 0;
                  const totalStock = variants.reduce(
                    (s, v) => s + (v.stock_quantity || 0),
                    0
                  );
                  const thumb = getThumbUrl(p.image_urls?.[0]);

                  return (
                    <tr key={p.id} className="hover:bg-gray-50/80">
                      <td className="px-4 py-3.5">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(p.id)}
                          onChange={() => toggleSelectOne(p.id)}
                          className="rounded border-gray-300"
                        />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 rounded-lg bg-gray-100 border border-gray-200 overflow-hidden shrink-0">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={p.name}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-gray-300">
                                <Package className="w-5 h-5" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-gray-900 line-clamp-1">
                              {p.name}
                            </div>
                            <div className="text-xs text-gray-500 mt-0.5">
                              {variants.length} phân loại
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-gray-500">
                        {p.nexus_code}
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-gray-900 whitespace-nowrap">
                        {minPrice === maxPrice
                          ? formatVND(minPrice)
                          : `${formatVND(minPrice)} - ${formatVND(maxPrice)}`}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`font-semibold ${
                            totalStock === 0
                              ? 'text-red-600'
                              : totalStock < 10
                              ? 'text-amber-600'
                              : 'text-gray-800'
                          }`}
                        >
                          {totalStock}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={p.status} />
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Link to={`/seller/products/${p.id}/edit`}>
  <Button size="sm" variant="outline">
    <Edit3 className="w-3.5 h-3.5 mr-1" /> Sửa
  </Button>
</Link>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-red-600 hover:bg-red-50"
                            onClick={() => setDeleteTarget(p)}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal sửa nhanh sản phẩm & tồn kho */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b flex justify-between items-center">
              <h3 className="font-bold text-lg text-gray-900">
                Cập nhật nhanh sản phẩm
              </h3>
              <button
                onClick={() => setEditingProduct(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveEdit}
              className="p-6 space-y-4 overflow-y-auto"
            >
              <div>
                <label className="label">Tên sản phẩm</label>
                <input
                  className="input"
                  value={editingProduct.name}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, name: e.target.value })
                  }
                  required
                />
              </div>

              <div>
                <label className="label">Trạng thái hiển thị</label>
                <select
                  className="input"
                  value={editingProduct.status}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      status: e.target.value,
                    })
                  }
                >
                  <option value="DRAFT">Bản nháp (DRAFT)</option>
                  <option value="PENDING">Gửi duyệt Admin (PENDING)</option>
                  <option value="ACTIVE">Đang bán (ACTIVE)</option>
                  <option value="HIDDEN">Tạm ẩn (HIDDEN)</option>
                </select>
              </div>

              <div>
                <label className="label">Giá bán & Tồn kho theo SKU</label>
                <div className="border rounded-xl divide-y divide-gray-100">
                  {editingProduct.variants.map((v, idx) => (
                    <div
                      key={v.id}
                      className="p-3 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-gray-800 truncate">
                          {v.option_label}
                        </div>
                        <div className="text-[11px] font-mono text-gray-400 truncate">
                          {v.sku}
                        </div>
                      </div>
                      <div>
                        <label className="text-[11px] text-gray-500">
                          Giá (VNĐ)
                        </label>
                        <input
                          type="number"
                          min="0"
                          className="input py-1 text-sm"
                          value={v.price_amount}
                          onChange={(e) => {
                            const next = [...editingProduct.variants];
                            next[idx] = {
                              ...next[idx],
                              price_amount: e.target.value,
                            };
                            setEditingProduct({
                              ...editingProduct,
                              variants: next,
                            });
                          }}
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-gray-500">
                          Tồn kho
                        </label>
                        <input
                          type="number"
                          min="0"
                          className="input py-1 text-sm"
                          value={v.stock_quantity}
                          onChange={(e) => {
                            const next = [...editingProduct.variants];
                            next[idx] = {
                              ...next[idx],
                              stock_quantity: e.target.value,
                            };
                            setEditingProduct({
                              ...editingProduct,
                              variants: next,
                            });
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingProduct(null)}
                >
                  Hủy
                </Button>
                <Button type="submit" isLoading={savingEdit}>
                  Lưu thay đổi
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={!!deleteTarget}
        title="Xóa sản phẩm?"
        message={`Bạn có chắc muốn xóa "${deleteTarget?.name}"? Hành động này không thể hoàn tác.`}
        confirmText="Xóa sản phẩm"
        isLoading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}