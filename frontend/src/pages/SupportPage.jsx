import { Search, ShieldAlert, ShoppingBag, CreditCard, Truck, RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function SupportPage() {
  const topics = [
    { icon: ShieldAlert, title: 'Chính sách bảo mật', path: '/privacy' },
    { icon: ShoppingBag, title: 'Mua sắm cùng Nexus' },
    { icon: CreditCard, title: 'Thanh toán' },
    { icon: Truck, title: 'Đơn hàng & Vận chuyển' },
    { icon: RotateCcw, title: 'Trả hàng & Hoàn tiền' },
  ];

  return (
    <div>
      <div className="bg-brand-600 py-16 text-center text-white">
        <h1 className="text-3xl font-bold mb-6">Xin chào, Nexus có thể giúp gì cho bạn?</h1>
        <div className="max-w-2xl mx-auto relative px-4">
           <input className="w-full h-12 px-4 rounded-sm text-gray-900 focus:outline-none" placeholder="Nhập từ khóa..." />
           <Search className="absolute right-8 top-3 text-brand-600 w-6 h-6" />
        </div>
      </div>
      
      <div className="max-w-5xl mx-auto p-8">
        <h2 className="text-xl font-bold mb-4">Danh mục</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
           {topics.map((t, i) => (
             <Link to={t.path || '#'} key={i} className="flex items-center gap-4 p-4 border rounded-lg hover:shadow-md transition bg-white">
                <t.icon className="w-8 h-8 text-brand-600" />
                <span className="font-medium text-gray-700">{t.title}</span>
             </Link>
           ))}
        </div>
      </div>
    </div>
  );
}