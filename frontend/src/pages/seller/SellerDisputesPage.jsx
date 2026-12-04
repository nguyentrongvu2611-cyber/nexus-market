import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle,
  Eye,
  Image as ImageIcon,
  Package,
  PackageCheck,
  Scale,
  ShieldAlert,
  Upload,
  User,
  X,
} from 'lucide-react';
import { sellerApi } from '../../api/seller';
import { uploadFile } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Button } from '../../components/ui/Button';
import Spinner from '../../components/Spinner';
import StatusBadge from '../../components/StatusBadge';
import { formatDate, formatVND } from '../../utils/format';

const REASON_LABELS = {
  DEFECTIVE: 'Sản phẩm bị lỗi / hư hỏng',
  WRONG_ITEM: 'Giao sai sản phẩm / màu / size',
  NOT_AS_DESCRIBED: 'Không đúng mô tả',
  CHANGE_OF_MIND: 'Khách đổi ý không muốn mua nữa',
};

const TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'REQUESTED', label: 'Chờ phản hồi' },
  { key: 'DISPUTED', label: 'Đang khiếu nại Admin' },
  { key: 'APPROVED', label: 'Chờ nhận hàng hoàn' },
  { key: 'REFUNDED', label: 'Đã hoàn tiền' },
  { key: 'REJECTED', label: 'Đã từ chối' },
];

function extractEvidence(rawEvidence) {
  if (!rawEvidence) return { customer: [], seller: [] };
  if (Array.isArray(rawEvidence)) {
    return { customer: rawEvidence, seller: [] };
  }
  return {
    customer: Array.isArray(rawEvidence.customer) ? rawEvidence.customer : [],
    seller: Array.isArray(rawEvidence.seller) ? rawEvidence.seller : [],
  };
}

// Đồng bộ trạng thái hiển thị: nếu kiện hàng đã hoàn tiền thì coi là REFUNDED
function getEffectiveStatus(d) {
  if (['REFUNDED', 'PARTIALLY_REFUNDED'].includes(d.sub_order_status)) {
    return 'REFUNDED';
  }
  return d.status;
}

export default function SellerDisputesPage() {
  const [disputes, setDisputes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('ALL');
  const [busyId, setBusyId] = useState(null);
  const [uploadingEvidence, setUploadingEvidence] = useState(false);

  const [detailModal, setDetailModal] = useState(null);
  const [previewImg, setPreviewImg] = useState(null);
  const [disputeForm, setDisputeForm] = useState({
    open: false,
    id: null,
    note: '',
    evidence_urls: [],
  });

  const toast = useToast();

  const load = () => {
    setLoading(true);
    sellerApi
      .listDisputes()
      .then((res) => setDisputes(res.data || []))
      .catch(() => setDisputes([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const filteredDisputes = useMemo(() => {
    if (activeTab === 'ALL') return disputes;
    return disputes.filter((d) => getEffectiveStatus(d) === activeTab);
  }, [disputes, activeTab]);

  const handleUploadShopEvidence = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingEvidence(true);
    try {
      const res = await uploadFile(file);
      const url = res.data?.url || res.url;
      if (url) {
        setDisputeForm((prev) => ({
          ...prev,
          evidence_urls: [...prev.evidence_urls, url],
        }));
        toast.success('Đã tải bằng chứng đóng gói lên!');
      }
    } catch (err) {
      toast.error(err.message || 'Tải tệp thất bại.');
    } finally {
      setUploadingEvidence(false);
    }
  };

  const submitRespond = async (id, action, note = '', evidenceUrls = []) => {
    setBusyId(id);
    try {
      await sellerApi.respondDispute(id, {
        action,
        note:
          note ||
          (action === 'APPROVE'
            ? 'Shop đồng ý nhận hàng hoàn. Vui lòng gửi trả sản phẩm về địa chỉ Shop.'
            : action === 'CONFIRM_RECEIPT'
            ? 'Shop đã nhận lại hàng hoàn nguyên vẹn và xác nhận hoàn tiền cho khách.'
            : ''),
        evidence_urls: evidenceUrls,
      });
      toast.success(
        action === 'APPROVE'
          ? 'Đã chấp nhận yêu cầu trả hàng! Chờ shipper thu hồi hàng hoàn về Shop.'
          : action === 'CONFIRM_RECEIPT'
          ? 'Đã xác nhận nhận hàng hoàn và chốt hoàn tiền cho khách!'
          : 'Đã gửi phản đối kèm bằng chứng lên Admin để đối soát 3 bên!'
      );
      setDisputeForm({ open: false, id: null, note: '', evidence_urls: [] });
      setDetailModal(null);
      load();
    } catch (err) {
      toast.error(err.message || 'Xử lý thất bại.');
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenDisputeModal = (id) => {
    setDisputeForm({ open: true, id, note: '', evidence_urls: [] });
  };

  if (loading) return <Spinner label="Đang tải danh sách khiếu nại..." />;

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Scale className="w-5 h-5 text-orange-600" /> Quản lý Khiếu nại & Trả hàng
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Kiểm tra bằng chứng từ khách hàng, chấp nhận hoàn trả, xác nhận nhận lại hàng hoàn hoặc gửi bằng chứng đóng gói cho Admin.
          </p>
        </div>
        <div className="text-sm text-slate-500">
          Tổng: <b className="text-slate-900">{filteredDisputes.length}</b> yêu cầu
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm px-4 flex gap-6 overflow-x-auto">
        {TABS.map((t) => {
          const count =
            t.key === 'ALL'
              ? disputes.length
              : disputes.filter((d) => getEffectiveStatus(d) === t.key).length;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`py-3.5 text-sm font-semibold border-b-2 whitespace-nowrap transition ${
                active
                  ? 'border-brand-600 text-brand-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.label} ({count})
            </button>
          );
        })}
      </div>

      {filteredDisputes.length === 0 ? (
        <div className="bg-white rounded-2xl p-14 text-center text-slate-400 border border-slate-100">
          Không có yêu cầu khiếu nại nào trong mục này.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredDisputes.map((d) => {
            const ev = extractEvidence(d.evidence_urls);
            const effectiveStatus = getEffectiveStatus(d);

            return (
              <div
                key={d.id}
                className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm space-y-4"
              >
                <div className="flex flex-wrap justify-between items-center gap-3 pb-3 border-b border-slate-100">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono font-bold text-slate-900">
                      {d.sub_order_number || `Đơn #${d.sub_order_id}`}
                    </span>
                    <StatusBadge status={effectiveStatus} />
                    <span className="text-xs text-slate-400">
                      Gửi lúc {formatDate(d.created_at)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <User className="w-3.5 h-3.5 text-slate-400" />
                    <span className="font-semibold">{d.buyer_name || 'Khách hàng'}</span>
                    {d.buyer_phone && <span>({d.buyer_phone})</span>}
                  </div>
                </div>

                <div className="grid md:grid-cols-12 gap-4 items-center">
                  <div className="md:col-span-5 space-y-2">
                    {(d.items || []).length > 0 ? (
                      d.items.map((it) => (
                        <div key={it.id} className="flex items-center gap-3">
                          <img
                            src={it.image_url || 'https://placehold.co/60'}
                            alt={it.product_name}
                            className="w-12 h-12 rounded-lg border object-cover shrink-0"
                          />
                          <div className="min-w-0 text-xs">
                            <div className="font-semibold text-slate-800 line-clamp-1">
                              {it.product_name}
                            </div>
                            <div className="text-slate-400">
                              SKU: {it.sku || '—'} · SL: x{it.quantity}
                            </div>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="text-xs text-slate-500 flex items-center gap-1.5">
                        <Package className="w-4 h-4 text-slate-400" /> Kiện hàng #
                        {d.sub_order_id}
                      </div>
                    )}
                  </div>

                  <div className="md:col-span-4 space-y-1.5 text-xs">
                    <div className="font-semibold text-amber-700">
                      {REASON_LABELS[d.reason_type] || d.reason_type}
                    </div>
                    <p className="text-slate-600 line-clamp-2">
                      {d.description || 'Không có mô tả thêm'}
                    </p>
                    {ev.customer.length > 0 && (
                      <div className="flex items-center gap-1.5 pt-1">
                        {ev.customer.map((url, idx) => (
                          <img
                            key={idx}
                            src={url}
                            alt="Bằng chứng khách"
                            onClick={() => setPreviewImg(url)}
                            className="w-10 h-10 rounded-lg border object-cover cursor-zoom-in hover:opacity-80"
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="md:col-span-3 flex flex-col items-end gap-2">
                    <div className="text-right">
                      <div className="text-[11px] text-slate-400">Số tiền yêu cầu hoàn</div>
                      <div className="text-base font-bold text-rose-600">
                        {formatVND(d.refund_amount || 0)}
                      </div>
                    </div>

                    <div className="flex flex-wrap justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setDetailModal(d)}
                      >
                        <Eye className="w-3.5 h-3.5 mr-1" /> Chi tiết
                      </Button>

                      {effectiveStatus === 'REQUESTED' && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-amber-700 border-amber-200 hover:bg-amber-50"
                            isLoading={busyId === d.id}
                            onClick={() => handleOpenDisputeModal(d.id)}
                          >
                            <AlertTriangle className="w-3.5 h-3.5 mr-1" /> Khiếu nại
                          </Button>
                          <Button
                            size="sm"
                            variant="success"
                            isLoading={busyId === d.id}
                            onClick={() => submitRespond(d.id, 'APPROVE')}
                          >
                            <CheckCircle className="w-3.5 h-3.5 mr-1" /> Chấp nhận
                          </Button>
                        </>
                      )}

                      {effectiveStatus === 'APPROVED' && (
                        <Button
                          size="sm"
                          variant="success"
                          isLoading={busyId === d.id}
                          onClick={() => submitRespond(d.id, 'CONFIRM_RECEIPT')}
                        >
                          <PackageCheck className="w-3.5 h-3.5 mr-1" /> Đã nhận hàng hoàn
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL XEM CHI TIẾT KHIẾU NẠI */}
      {detailModal && (() => {
        const ev = extractEvidence(detailModal.evidence_urls);
        const modalStatus = getEffectiveStatus(detailModal);

        return (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
              <div className="px-6 py-4 border-b flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <h3 className="font-bold text-slate-900 text-lg">
                    Chi tiết Khiếu nại —{' '}
                    {detailModal.sub_order_number || `#${detailModal.sub_order_id}`}
                  </h3>
                  <StatusBadge status={modalStatus} />
                </div>
                <button
                  type="button"
                  onClick={() => setDetailModal(null)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-5 overflow-y-auto text-sm">
                <div className="grid sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-100">
                  <div>
                    <div className="text-xs text-slate-400">Khách hàng</div>
                    <div className="font-bold text-slate-900">
                      {detailModal.buyer_name || 'Khách hàng'}
                    </div>
                    <div className="text-xs text-slate-600">
                      SĐT: {detailModal.buyer_phone || '—'} · Thanh toán:{' '}
                      {detailModal.payment_method || 'COD'}
                    </div>
                  </div>
                  <div className="sm:text-right">
                    <div className="text-xs text-slate-400">Số tiền yêu cầu hoàn</div>
                    <div className="text-xl font-bold text-rose-600">
                      {formatVND(detailModal.refund_amount || 0)}
                    </div>
                    <div className="text-xs text-slate-400">
                      Ngày gửi: {formatDate(detailModal.created_at)}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="font-bold text-slate-800">
                    Sản phẩm trong kiện hàng
                  </div>
                  <div className="border rounded-xl divide-y">
                    {(detailModal.items || []).map((it) => (
                      <div
                        key={it.id}
                        className="p-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={it.image_url || 'https://placehold.co/64'}
                            alt={it.product_name}
                            className="w-14 h-14 rounded-lg border object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 line-clamp-1">
                              {it.product_name}
                            </div>
                            <div className="text-xs text-slate-400">
                              SKU: {it.sku || '—'} · Số lượng: x{it.quantity}
                            </div>
                          </div>
                        </div>
                        <div className="font-semibold text-slate-800 shrink-0">
                          {formatVND(it.line_net_amount || it.unit_price_amount)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="font-bold text-slate-800">
                    Nội dung khiếu nại của khách hàng
                  </div>
                  <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-200/80 space-y-1.5">
                    <div className="font-bold text-amber-800">
                      Lý do:{' '}
                      {REASON_LABELS[detailModal.reason_type] ||
                        detailModal.reason_type}
                    </div>
                    <p className="text-slate-700">
                      {detailModal.description || 'Khách không nhập mô tả chi tiết.'}
                    </p>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <div className="font-bold text-slate-800 flex items-center gap-1.5 text-xs">
                      <ImageIcon className="w-4 h-4 text-rose-500" /> Bằng chứng từ Khách hàng ({ev.customer.length})
                    </div>
                    {ev.customer.length > 0 ? (
                      <div className="grid grid-cols-3 gap-2">
                        {ev.customer.map((url, idx) => (
                          <img
                            key={idx}
                            src={url}
                            alt={`Bằng chứng khách ${idx + 1}`}
                            onClick={() => setPreviewImg(url)}
                            className="w-full h-20 rounded-xl border object-cover cursor-zoom-in hover:opacity-85 transition"
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-slate-400 italic">
                        Khách hàng không đính kèm hình ảnh.
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="font-bold text-slate-800 flex items-center gap-1.5 text-xs">
                      <ShieldAlert className="w-4 h-4 text-brand-600" /> Bằng chứng đóng gói của Shop ({ev.seller.length})
                    </div>
                    {ev.seller.length > 0 ? (
                      <div className="grid grid-cols-3 gap-2">
                        {ev.seller.map((url, idx) => (
                          <img
                            key={idx}
                            src={url}
                            alt={`Bằng chứng Shop ${idx + 1}`}
                            onClick={() => setPreviewImg(url)}
                            className="w-full h-20 rounded-xl border object-cover cursor-zoom-in hover:opacity-85 transition"
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-slate-400 italic">
                        Chưa có bằng chứng phản hồi từ Shop.
                      </div>
                    )}
                  </div>
                </div>

                {detailModal.resolution_note && (
                  <div className="p-3.5 rounded-xl bg-slate-100 text-xs text-slate-700">
                    <b>Ghi chú xử lý:</b> {detailModal.resolution_note}
                  </div>
                )}
              </div>

              <div className="px-6 py-4 border-t bg-slate-50 flex flex-wrap justify-end gap-2">
                <Button variant="outline" onClick={() => setDetailModal(null)}>
                  Đóng
                </Button>
                {modalStatus === 'REQUESTED' && (
                  <>
                    <Button
                      variant="outline"
                      className="text-amber-700 border-amber-300 hover:bg-amber-50"
                      isLoading={busyId === detailModal.id}
                      onClick={() => handleOpenDisputeModal(detailModal.id)}
                    >
                      <AlertTriangle className="w-4 h-4 mr-1" /> Phản đối & Khiếu nại lên Admin
                    </Button>
                    <Button
                      variant="success"
                      isLoading={busyId === detailModal.id}
                      onClick={() => submitRespond(detailModal.id, 'APPROVE')}
                    >
                      <CheckCircle className="w-4 h-4 mr-1" /> Chấp nhận trả hàng
                    </Button>
                  </>
                )}
                {modalStatus === 'APPROVED' && (
                  <Button
                    variant="success"
                    isLoading={busyId === detailModal.id}
                    onClick={() => submitRespond(detailModal.id, 'CONFIRM_RECEIPT')}
                  >
                    <PackageCheck className="w-4 h-4 mr-1" /> Đã nhận hàng hoàn & Hoàn tiền
                  </Button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL NHẬP LÝ DO & TẢI BẰNG CHỨNG KHIẾU NẠI LÊN ADMIN */}
      {disputeForm.open && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="font-bold text-slate-900">
                Phản đối & Chuyển Admin đối soát 3 bên
              </h3>
              <button
                type="button"
                onClick={() =>
                  setDisputeForm({ open: false, id: null, note: '', evidence_urls: [] })
                }
              >
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>

            <div>
              <label className="label">Lý do Shop từ chối yêu cầu của khách *</label>
              <textarea
                rows={3}
                className="input"
                placeholder="VD: Shop có ảnh/video đóng gói đầy đủ, sản phẩm nguyên tem niêm phong trước khi bàn giao shipper..."
                value={disputeForm.note}
                onChange={(e) =>
                  setDisputeForm((prev) => ({ ...prev, note: e.target.value }))
                }
              />
            </div>

            <div>
              <label className="label">
                Ảnh / Bằng chứng đóng gói của Shop (Bảo vệ quyền lợi Shop)
              </label>
              <div className="flex gap-2 flex-wrap items-center">
                {disputeForm.evidence_urls.map((u, idx) => (
                  <div key={idx} className="relative">
                    <img
                      src={u}
                      alt="Bằng chứng đóng gói"
                      className="w-16 h-16 rounded-lg border object-cover"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDisputeForm((prev) => ({
                          ...prev,
                          evidence_urls: prev.evidence_urls.filter((_, i) => i !== idx),
                        }))
                      }
                      className="absolute -top-1.5 -right-1.5 bg-red-500 text-white rounded-full p-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}

                <label className="w-16 h-16 rounded-lg border-2 border-dashed flex flex-col items-center justify-center text-slate-400 hover:text-brand-600 cursor-pointer">
                  <Upload className="w-4 h-4" />
                  <span className="text-[10px]">
                    {uploadingEvidence ? 'Đang tải' : 'Tải ảnh'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingEvidence}
                    className="hidden"
                    onChange={handleUploadShopEvidence}
                  />
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() =>
                  setDisputeForm({ open: false, id: null, note: '', evidence_urls: [] })
                }
              >
                Hủy
              </Button>
              <Button
                isLoading={busyId === disputeForm.id}
                onClick={() => {
                  if (!disputeForm.note.trim()) {
                    toast.error('Vui lòng nhập lý do phản đối.');
                    return;
                  }
                  submitRespond(
                    disputeForm.id,
                    'DISPUTE',
                    disputeForm.note.trim(),
                    disputeForm.evidence_urls
                  );
                }}
              >
                Gửi khiếu nại lên Admin
              </Button>
            </div>
          </div>
        </div>
      )}

      {previewImg && (
        <div
          onClick={() => setPreviewImg(null)}
          className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4 cursor-zoom-out"
        >
          <img
            src={previewImg}
            alt="Phóng to bằng chứng"
            className="max-w-full max-h-[90vh] rounded-xl shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}