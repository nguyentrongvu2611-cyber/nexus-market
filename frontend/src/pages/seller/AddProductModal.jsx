import { useState } from 'react';
import { X, UploadCloud, Plus, Trash2 } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { sellerApi } from '../../api/seller';
import { useToast } from '../../context/ToastContext';

export default function AddProductModal({ isOpen, onClose, onSuccess }) {
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const toast = useToast();

  const [form, setForm] = useState({
    name: '', sku: '', price_amount: '', stock_quantity: '', category_id: 1, description: '', image_url: ''
  });

  // State cho Phân loại (Variations)
  const [variations, setVariations] = useState([{ name: 'Màu sắc', options: ['Đỏ', 'Xanh'] }]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await sellerApi.createProduct({
        ...form,
        price_amount: Number(form.price_amount),
        stock_quantity: Number(form.stock_quantity),
        image_urls: form.image_url ? [form.image_url] : [],
        status: 'PENDING' // Mặc định gửi duyệt
      });
      toast.success('Đã gửi duyệt sản phẩm thành công!');
      onSuccess();
      onClose();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl w-full max-w-4xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        
        {/* Header */}
        <div className="p-4 border-b flex justify-between items-center bg-gray-50">
           <h2 className="font-bold text-lg text-gray-800">Thêm Sản Phẩm Mới</h2>
           <button onClick={onClose}><X className="text-gray-500 hover:text-red-500"/></button>
        </div>

        {/* Steps */}
        <div className="flex border-b text-sm font-medium">
           <div className={`flex-1 text-center py-3 ${step === 1 ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-gray-500'}`}>1. Thông tin cơ bản</div>
           <div className={`flex-1 text-center py-3 ${step === 2 ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-gray-500'}`}>2. Phân loại & Giá</div>
           <div className={`flex-1 text-center py-3 ${step === 3 ? 'text-indigo-600 border-b-2 border-indigo-600' : 'text-gray-500'}`}>3. Vận chuyển & Hoàn tất</div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1">
          {step === 1 && (
            <div className="space-y-4">
               <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Tên sản phẩm *</label>
                  <input required className="w-full border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-indigo-500" 
                    value={form.name} onChange={e => setForm({...form, name: e.target.value})} placeholder="VD: Áo thun nam cotton" />
               </div>
               <div className="grid grid-cols-2 gap-4">
                  <div>
                     <label className="block text-sm font-medium text-gray-700 mb-1">Mã SKU *</label>
                     <input required className="w-full border rounded-lg px-3 py-2 outline-none" 
                       value={form.sku} onChange={e => setForm({...form, sku: e.target.value})} placeholder="VD: AT-001" />
                  </div>
                  <div>
                     <label className="block text-sm font-medium text-gray-700 mb-1">Danh mục *</label>
                     <select className="w-full border rounded-lg px-3 py-2 outline-none bg-white">
                        <option>Thời trang nam</option>
                        <option>Điện thoại</option>
                     </select>
                  </div>
               </div>
               <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Mô tả chi tiết</label>
                  <textarea rows="4" className="w-full border rounded-lg px-3 py-2 outline-none" 
                    value={form.description} onChange={e => setForm({...form, description: e.target.value})} />
               </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-6">
               {/* Phân loại */}
               <div>
                  <h3 className="font-bold text-gray-800 mb-2">Phân loại Hàng hóa (Variations)</h3>
                  <div className="border rounded-lg p-4 bg-gray-50">
                     <div className="flex justify-between items-center mb-3">
                        <span className="font-medium text-sm">Nhóm phân loại 1: Màu sắc</span>
                        <button className="text-red-500 text-sm hover:underline">Xóa nhóm</button>
                     </div>
                     <div className="flex gap-2 mb-3">
                        <input placeholder="Thêm thuộc tính (VD: Đỏ)" className="flex-1 border rounded px-2 py-1 text-sm" />
                        <button className="bg-indigo-100 text-indigo-700 px-3 py-1 rounded text-sm font-medium">Thêm</button>
                     </div>
                     <div className="flex gap-2">
                        <span className="px-2 py-1 bg-white border rounded text-sm">Đỏ</span>
                        <span className="px-2 py-1 bg-white border rounded text-sm">Xanh</span>
                     </div>
                  </div>
                  <button className="mt-2 text-sm text-indigo-600 font-medium flex items-center gap-1"><Plus className="w-4 h-4"/> Thêm nhóm phân loại</button>
               </div>

               {/* Giá & Kho */}
               <div className="grid grid-cols-2 gap-4 border-t pt-4">
                  <div>
                     <label className="block text-sm font-medium text-gray-700 mb-1">Giá bán (VNĐ) *</label>
                     <input type="number" required className="w-full border rounded-lg px-3 py-2 outline-none" 
                       value={form.price_amount} onChange={e => setForm({...form, price_amount: e.target.value})} placeholder="VD: 150000" />
                  </div>
                  <div>
                     <label className="block text-sm font-medium text-gray-700 mb-1">Số lượng tồn kho *</label>
                     <input type="number" required className="w-full border rounded-lg px-3 py-2 outline-none" 
                       value={form.stock_quantity} onChange={e => setForm({...form, stock_quantity: e.target.value})} placeholder="VD: 100" />
                  </div>
               </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
               <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Ảnh đại diện sản phẩm</label>
                  <div className="border-2 border-dashed rounded-xl p-8 text-center hover:bg-gray-50 cursor-pointer relative">
                     {form.image_url ? (
                        <img src={form.image_url} className="h-32 mx-auto object-contain" />
                     ) : (
                        <div className="text-gray-500 flex flex-col items-center">
                           <UploadCloud className="w-10 h-10 mb-2 text-indigo-500" />
                           <span>Kéo thả hoặc click để tải ảnh lên (URL)</span>
                        </div>
                     )}
                  </div>
                  <input type="text" placeholder="Hoặc dán link ảnh trực tiếp vào đây" className="w-full border rounded-lg px-3 py-2 outline-none mt-2 text-sm"
                     value={form.image_url} onChange={e => setForm({...form, image_url: e.target.value})} />
               </div>
               <div className="bg-amber-50 p-4 rounded-lg border border-amber-200 text-sm text-amber-800 mt-4">
                  <b>Lưu ý:</b> Sản phẩm sau khi tạo sẽ ở trạng thái <b>Chờ duyệt</b>. Admin sẽ kiểm tra và phê duyệt trước khi hiển thị lên sàn.
               </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t flex justify-between bg-gray-50">
           <Button variant="outline" onClick={() => setStep(step - 1)} disabled={step === 1}>Quay lại</Button>
           <div className="flex gap-2">
              <Button variant="ghost">Lưu nháp</Button>
              {step < 3 ? (
                 <Button onClick={() => setStep(step + 1)} className="bg-indigo-600 text-white">Tiếp tục</Button>
              ) : (
                 <Button onClick={handleSubmit} isLoading={loading} className="bg-emerald-600 hover:bg-emerald-700 text-white">Gửi duyệt ngay</Button>
              )}
           </div>
        </div>
      </div>
    </div>
  );
}