import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle,
  XCircle,
  ShieldAlert,
  ShieldCheck,
  Star,
  Scale,
  X,
  Eye,
  Play,
  Truck,
  Store,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/Skeleton';
import { useToast } from '../../context/ToastContext';
import { adminApi } from '../../api/admin';
import { formatVND } from '../../utils/format';
import ConfirmDialog from '../../components/ui/ConfirmDialog';

export default function AdminDisputesPage() {
  const [disputes, setDisputes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedDispute, setSelectedDispute] = useState(null);
  const [lightboxImg, setLightboxImg] = useState(null);

  const [confirmConfig, setConfirmConfig] = useState({
    isOpen: false,
    action: null,
    title: '',
    message: '',
    variant: 'danger',
  });
  const [isResolving, setIsResolving] = useState(false);

  const toast = useToast();

  const loadData = () => {
    setLoading(true);
    adminApi
      .getDisputes()
      .then((res) => setDisputes(res.data || []))
      .catch((err) => toast.error('Lỗi tải dữ liệu: ' + err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const openConfirm = (action) => {
    let title, message, variant;
    if (action === 'REFUND') {
      title = 'Ép Shop hoàn tiền 100%?';
      message =
        'Toàn bộ số tiền đơn hàng sẽ được hoàn lại cho Khách hàng từ tài khoản Escrow.';
      variant = 'danger';
    } else if (action === 'REJECT') {
      title = 'Bác bỏ khiếu nại của Khách?';
      message =
        'Khiếu nại bị từ chối. Tiền đơn hàng sẽ được giải phóng bình thường cho Shop.';
      variant = 'success';
    } else {
      title = 'Thỏa thuận chia sẻ rủi ro (50/50)?';
      message =
        'Sàn hỗ trợ hoàn 50% giá trị đơn hàng cho Khách, 50% còn lại thanh toán cho Shop.';
      variant = 'warning';
    }
    setConfirmConfig({ isOpen: true, action, title, message, variant });
  };

  const handleResolve = async () => {
    setIsResolving(true);
    try {
      await adminApi.resolveDispute(selectedDispute.id, confirmConfig.action);
      toast.success('Đã phán quyết thành công! Hệ thống đã cập nhật hồ sơ.');
      setConfirmConfig({ isOpen: false });
      setSelectedDispute(null);
      loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsResolving(false);
    }
  };

  const ReputationBadge = ({ tier, returnRate, return_rate, totalOrders, total_orders }) => {
    const ordersVal = totalOrders ?? total_orders ?? 0;
    const rateVal = returnRate ?? return_rate ?? '0%';
    const configs = {
      VIP: {
        icon: ShieldCheck,
        color: 'text-emerald-600 bg-emerald-50 border-emerald-200',
        label: 'Khách VIP (Uy tín cao)',
      },
      STANDARD: {
        icon: Star,
        color: 'text-blue-600 bg-blue-50 border-blue-200',
        label: 'Khách Tiêu chuẩn',
      },
      WARNING: {
        icon: ShieldAlert,
        color: 'text-red-600 bg-red-50 border-red-200',
        label: 'Cảnh báo (Tỷ lệ hoàn cao)',
      },
    };
    const cfg = configs[tier] || configs.STANDARD;
    const Icon = cfg.icon;

    return (
      <div className={`p-3 rounded-xl border flex items-center gap-3 ${cfg.color}`}>
        <Icon className="w-7 h-7 shrink-0" />
        <div>
          <div className="font-bold text-xs">{cfg.label}</div>
          <div className="text-[11px] opacity-80">
            Đã mua: {ordersVal} đơn | Tỷ lệ hoàn: {rateVal}
          </div>
        </div>
      </div>
    );
  };

  const MediaGallery = ({ media }) => {
    if (!media || media.length === 0)
      return <span className="text-xs text-slate-400 italic">Không có</span>;
    return (
      <div className="flex gap-2 flex-wrap">
        {media.map((m, i) => (
          <div
            key={i}
            onClick={() => m.type === 'image' && setLightboxImg(m.url)}
            className="w-16 h-16 rounded-lg border bg-slate-100 flex items-center justify-center cursor-pointer hover:opacity-80 overflow-hidden relative group"
          >
            {m.type === 'image' ? (
              <>
                <img
                  src={m.url}
                  alt="evidence"
                  className="w-full h-full object-cover"
                />
                <Eye className="w-4 h-4 absolute text-white opacity-0 group-hover:opacity-100" />
              </>
            ) : (
              <Play className="text-slate-500 w-6 h-6" />
            )}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">
          Trung tâm Phán quyết Tranh chấp 3 bên
        </h1>
        <p className="text-slate-500 mt-1 text-sm">
          Đối soát bằng chứng độc lập: Khách hàng — Đơn vị vận chuyển — Gian hàng.
        </p>
      </div>

      {loading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600 border-b text-xs uppercase font-semibold">
              <tr>
                <th className="px-6 py-4">Mã Vụ Việc</th>
                <th className="px-6 py-4">Khách hàng / Shop</th>
                <th className="px-6 py-4">Số tiền tranh chấp</th>
                <th className="px-6 py-4">Lý do khiếu nại</th>
                <th className="px-6 py-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {disputes.length === 0 ? (
                <tr>
                  <td colSpan="5" className="text-center py-12 text-slate-500">
                    Không có vụ việc tranh chấp nào đang chờ phán quyết.
                  </td>
                </tr>
              ) : (
                disputes.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="px-6 py-4">
                      <div className="font-bold text-red-600 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4" /> {d.id}
                      </div>
                      <div className="text-xs text-slate-400 font-mono">
                        {d.order}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-semibold text-slate-800">
                        {d.buyer?.name}
                      </div>
                      <div className="text-xs text-slate-500">vs {d.shop}</div>
                    </td>
                    <td className="px-6 py-4 font-bold text-emerald-600">
                      {formatVND(d.amount)}
                    </td>
                    <td className="px-6 py-4 text-slate-700 max-w-xs truncate">
                      {d.reason}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <Button size="sm" onClick={() => setSelectedDispute(d)}>
                        Xem hồ sơ đối soát
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* MODAL PHÁN QUYẾT 3 BÊN */}
      {selectedDispute && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-slate-50 rounded-2xl w-full max-w-5xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
            <div className="p-4 bg-white border-b flex justify-between items-center shadow-sm">
              <div>
                <h2 className="font-bold text-lg text-slate-800 flex items-center gap-2">
                  Hồ sơ Đối soát:{' '}
                  <span className="text-red-600">{selectedDispute.id}</span>
                </h2>
                <div className="text-xs text-slate-500 flex gap-4 mt-1">
                  <span>
                    Đơn: <b>{selectedDispute.order}</b>
                  </span>
                  <span>
                    Thanh toán: <b>{selectedDispute.payment}</b>
                  </span>
                  <span>
                    Ngày giao: <b>{selectedDispute.delivery_date}</b>
                  </span>
                </div>
              </div>
              <button
                onClick={() => setSelectedDispute(null)}
                className="p-2 hover:bg-slate-100 rounded-full"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* BÊN 1: KHÁCH HÀNG */}
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                <div className="flex flex-wrap justify-between items-start gap-3 mb-4">
                  <h3 className="font-bold text-slate-800 text-base flex items-center gap-2">
                    <span className="w-7 h-7 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-sm font-bold">
                      1
                    </span>
                    Bằng chứng từ Khách hàng ({selectedDispute.buyer?.name})
                  </h3>
                  <ReputationBadge {...selectedDispute.buyer} />
                </div>
                <div className="bg-slate-50 p-3 rounded-lg text-sm text-slate-700 mb-4 border">
                  <b>Nội dung khiếu nại:</b> {selectedDispute.reason}
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="border rounded-lg p-3 flex items-center justify-between">
                    <span className="text-sm font-medium">
                      Video khui hàng (Unbox):
                    </span>
                    {selectedDispute.customer_evidence?.has_video_unbox ? (
                      <span className="text-emerald-600 text-xs font-bold flex items-center gap-1">
                        <CheckCircle className="w-4 h-4" /> Có cung cấp
                      </span>
                    ) : (
                      <span className="text-red-600 text-xs font-bold flex items-center gap-1">
                        <XCircle className="w-4 h-4" /> Không có
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-slate-500 block mb-2">
                      Hình ảnh đính kèm:
                    </span>
                    <MediaGallery
                      media={selectedDispute.customer_evidence?.media}
                    />
                  </div>
                </div>
              </div>

              {/* BÊN 2: SHIPPER */}
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                <h3 className="font-bold text-slate-800 text-base flex items-center gap-2 mb-3">
                  <span className="w-7 h-7 rounded-full bg-purple-100 text-purple-600 flex items-center justify-center text-sm font-bold">
                    2
                  </span>
                  <Truck className="w-4 h-4 text-purple-600" /> Đối soát Đơn vị
                  Vận chuyển
                </h3>
                <p className="text-sm text-slate-600 bg-purple-50/50 p-3 rounded-lg border border-purple-100">
                  {selectedDispute.shipper_evidence?.note ||
                    'Bưu kiện giao nguyên vẹn, không ghi nhận rách vỡ ngoại quan.'}
                </p>
              </div>

              {/* BÊN 3: SHOP */}
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
                <h3 className="font-bold text-slate-800 text-base flex items-center gap-2">
                  <span className="w-7 h-7 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center text-sm font-bold">
                    3
                  </span>
                  <Store className="w-4 h-4 text-amber-600" /> Phản hồi từ Gian
                  hàng ({selectedDispute.shop})
                </h3>

                <div className="bg-amber-50/60 p-3 rounded-lg text-sm text-slate-700 border border-amber-100">
                  <b>Lý do phản đối của Shop:</b>{' '}
                  {selectedDispute.shop_evidence?.note ||
                    'Shop chưa để lại ghi chú phản đối.'}
                </div>

                <div>
                  <span className="text-xs font-semibold text-slate-500 block mb-2">
                    Hình ảnh / Video đóng gói của Shop:
                  </span>
                  <MediaGallery media={selectedDispute.shop_evidence?.media} />
                </div>
              </div>
            </div>

            {/* Footer Phán quyết */}
            <div className="p-4 bg-white border-t flex flex-wrap justify-between items-center gap-3">
              <div className="text-sm text-slate-600">
                Giá trị tranh chấp:{' '}
                <b className="text-lg text-rose-600">
                  {formatVND(selectedDispute.amount)}
                </b>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  onClick={() => openConfirm('SHARE')}
                >
                  <Scale className="w-4 h-4 mr-1.5" /> Chia sẻ 50/50
                </Button>
                <Button
                  variant="success"
                  onClick={() => openConfirm('REJECT')}
                >
                  <CheckCircle className="w-4 h-4 mr-1.5" /> Bác khiếu nại (Trả
                  Shop)
                </Button>
                <Button
                  variant="danger"
                  onClick={() => openConfirm('REFUND')}
                >
                  <XCircle className="w-4 h-4 mr-1.5" /> Hoàn tiền 100% cho Khách
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Phóng to ảnh */}
      {lightboxImg && (
        <div
          className="fixed inset-0 z-[100] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxImg(null)}
        >
          <img
            src={lightboxImg}
            alt="Zoom evidence"
            className="max-w-full max-h-[90vh] rounded-xl object-contain"
          />
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmConfig.isOpen}
        title={confirmConfig.title}
        message={confirmConfig.message}
        variant={confirmConfig.variant}
        isLoading={isResolving}
        onConfirm={handleResolve}
        onCancel={() => setConfirmConfig({ isOpen: false })}
      />
    </div>
  );
}