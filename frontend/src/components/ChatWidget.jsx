import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bot,
  Check,
  Copy,
  ExternalLink,
  MessageCircle,
  Minus,
  Package,
  Search,
  Send,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Store,
  Ticket,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import client from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { formatVND } from '../utils/format';

const AI_CONVO_ID = 'AI_ASSISTANT';

export default function ChatWidget() {
  const { user } = useAuth();
  const cart = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const { connected, incomingMessages, sendChatMessage } = useRealtime();

  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeId, setActiveId] = useState(AI_CONVO_ID);
  const [inputText, setInputText] = useState('');
  const [sendingAi, setSendingAi] = useState(false);
  const [copiedCode, setCopiedCode] = useState('');
  const messagesEndRef = useRef(null);

  const [conversations, setConversations] = useState([
    {
      id: AI_CONVO_ID,
      type: 'AI',
      shopId: null,
      partnerUserId: null,
      name: 'Trợ lý AI Nexus',
      avatar: 'AI',
      lastMsg: 'Hỏi tìm món hàng, kiểm tra đơn hoặc mã giảm giá...',
      time: 'Trực tuyến',
      unread: 0,
    },
  ]);

  const [chatHistory, setChatHistory] = useState({
    [AI_CONVO_ID]: [
      {
        id: 'welcome-ai',
        sender: 'them',
        text: 'Xin chào! Mình là Trợ lý AI của Nexus Market. Bạn muốn tìm sản phẩm gì (VD: "tìm quạt mini dưới 600k"), kiểm tra đơn hàng hay xem mã giảm giá của bạn ạ?',
        time: 'Hôm nay',
        attachment: null,
      },
    ],
  });

  // Nạp lịch sử hội thoại AI + danh sách Shop từ Backend
  const loadConversationsAndAi = useCallback(async () => {
    if (!user) return;
    try {
      const [aiRes, shopConvosRes] = await Promise.all([
        client.get('/chat/messages', { params: { channel: 'AI' } }).catch(() => ({ data: [] })),
        client.get('/chat/conversations').catch(() => ({ data: [] })),
      ]);

      const aiMsgs = Array.isArray(aiRes.data) ? aiRes.data : [];
      if (aiMsgs.length > 0) {
        setChatHistory((prev) => ({
          ...prev,
          [AI_CONVO_ID]: aiMsgs.map((m) => ({
            id: m.id,
            sender: m.sender_role === 'CUSTOMER' ? 'me' : 'them',
            text: m.content,
            time: new Date(m.created_at).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
            attachment: m.attachment || null,
          })),
        }));
      }

      const shopList = Array.isArray(shopConvosRes.data) ? shopConvosRes.data : [];
      if (shopList.length > 0) {
        setConversations((prev) => {
          const aiItem = prev.find((c) => c.id === AI_CONVO_ID) || prev[0];
          const mappedShops = shopList.map((s) => ({
            id: `SHOP_${s.shop_id}`,
            type: 'SHOP',
            shopId: s.shop_id,
            partnerUserId: s.shop_id,
            name: s.shop_name,
            avatar: (s.shop_name || 'S').charAt(0).toUpperCase(),
            lastMsg: s.last_message,
            time: new Date(s.updated_at).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
            unread: 0,
          }));
          return [aiItem, ...mappedShops];
        });
      }
    } catch {
      // Bỏ qua nếu chưa bật backend chat
    }
  }, [user]);

  useEffect(() => {
    if (isOpen) {
      loadConversationsAndAi();
    }
  }, [isOpen, loadConversationsAndAi]);

  // Nạp lịch sử tin nhắn của một Shop (gồm cả thẻ đơn hàng tự động)
  const loadShopMessages = useCallback(async (shopId) => {
    if (!shopId) return;
    try {
      const res = await client.get('/chat/messages', {
        params: { channel: 'SHOP', shop_id: shopId },
      });
      const rows = Array.isArray(res.data) ? res.data : [];
      const cid = `SHOP_${shopId}`;
      setChatHistory((prev) => ({
        ...prev,
        [cid]: rows.map((m) => ({
          id: m.id,
          sender: m.sender_role === 'CUSTOMER' ? 'me' : 'them',
          text: m.content,
          time: new Date(m.created_at).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
          attachment: m.attachment || null,
        })),
      }));
    } catch {
      // ignore
    }
  }, []);

  // Lắng nghe sự kiện bấm nút "Chat ngay" từ trang ShopDetailPage
  useEffect(() => {
    const handleOpenShopChat = (e) => {
      const { shopId, shopName } = e.detail || {};
      if (!shopId) return;
      const cid = `SHOP_${shopId}`;
      setIsOpen(true);
      setActiveId(cid);
      setConversations((prev) => {
        if (prev.some((c) => c.id === cid)) return prev;
        return [
          prev[0],
          {
            id: cid,
            type: 'SHOP',
            shopId,
            partnerUserId: shopId,
            name: shopName || `Shop #${shopId}`,
            avatar: (shopName || 'S').charAt(0).toUpperCase(),
            lastMsg: 'Bắt đầu trò chuyện với Shop',
            time: 'Vừa xong',
            unread: 0,
          },
          ...prev.slice(1),
        ];
      });
      loadShopMessages(shopId);
    };

    window.addEventListener('open-shop-chat', handleOpenShopChat);
    return () => window.removeEventListener('open-shop-chat', handleOpenShopChat);
  }, [loadShopMessages]);

  // Nhận tin nhắn thời gian thực từ WebSocket
  useEffect(() => {
    if (!incomingMessages.length) return;
    const latest = incomingMessages[incomingMessages.length - 1];
    const senderId = latest.from_user_id;
    const cid = latest.shop_id ? `SHOP_${latest.shop_id}` : `USER_${senderId}`;

    setConversations((prev) => {
      const exists = prev.find((c) => c.id === cid);
      if (exists) {
        return prev.map((c) =>
          c.id === cid
            ? {
                ...c,
                lastMsg: latest.text,
                time: latest.time || 'Vừa xong',
                unread: isOpen && activeId === c.id ? 0 : (c.unread || 0) + 1,
              }
            : c
        );
      }
      return [
        prev[0],
        {
          id: cid,
          type: 'SHOP',
          partnerUserId: senderId,
          shopId: latest.shop_id || 0,
          name: latest.sender_name || `Người dùng #${senderId}`,
          avatar: (latest.sender_name || 'U').charAt(0).toUpperCase(),
          lastMsg: latest.text,
          time: latest.time || 'Vừa xong',
          unread: 1,
        },
        ...prev.slice(1),
      ];
    });

    setChatHistory((prev) => ({
      ...prev,
      [cid]: [
        ...(prev[cid] || []),
        {
          id: Date.now(),
          sender: 'them',
          text: latest.text,
          time:
            latest.time ||
            new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
        },
      ],
    }));
  }, [incomingMessages, isOpen, activeId]);

  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatHistory, activeId, isOpen, sendingAi]);

  const filteredConversations = useMemo(
    () =>
      conversations.filter((c) =>
        c.name.toLowerCase().includes(searchTerm.toLowerCase())
      ),
    [conversations, searchTerm]
  );

  const totalUnread = useMemo(
    () => conversations.reduce((sum, c) => sum + (c.unread || 0), 0),
    [conversations]
  );

  const currentConvo = conversations.find((c) => c.id === activeId);
  const currentMessages = chatHistory[activeId] || [];

  const handleSelectConvo = (convo) => {
    setActiveId(convo.id);
    setConversations((prev) =>
      prev.map((c) => (c.id === convo.id ? { ...c, unread: 0 } : c))
    );
    if (convo.type === 'SHOP' && convo.shopId) {
      loadShopMessages(convo.shopId);
    }
  };

  // Xử lý đặt nhanh món hàng từ gợi ý của AI
  const handleAiQuickOrder = (prod) => {
    setIsOpen(false);
    navigate('/checkout', {
      state: {
        items: [
          {
            product_id: prod.id,
            variant_id: prod.variant_id,
            name: prod.name,
            price: prod.price,
            quantity: 1,
            image: prod.image,
            shop: { id: prod.shop_id, name: prod.shop_name },
          },
        ],
      },
    });
  };

  const handleAiAddCart = (prod) => {
    cart.addItem?.({
      product_id: prod.id,
      variant_id: prod.variant_id,
      name: prod.name,
      price: prod.price,
      quantity: 1,
      image: prod.image,
      shop: { id: prod.shop_id, name: prod.shop_name },
    });
    toast.success(`Đã thêm "${prod.name}" vào giỏ hàng!`);
  };

  const handleCopyVoucher = (code) => {
    navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    toast.success(`Đã sao chép mã ${code}!`);
    setTimeout(() => {
      setCopiedCode((prev) => (prev === code ? '' : prev));
    }, 2000);
  };

  const handleSend = async (e) => {
    e.preventDefault();
    const text = inputText.trim();
    if (!text || !currentConvo) return;

    const nowTime = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    setChatHistory((prev) => ({
      ...prev,
      [activeId]: [
        ...(prev[activeId] || []),
        { id: Date.now(), sender: 'me', text, time: nowTime },
      ],
    }));
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeId ? { ...c, lastMsg: text, time: nowTime } : c
      )
    );
    setInputText('');

    if (currentConvo.type === 'AI') {
      setSendingAi(true);
      try {
        await client.post('/chat/send', { channel: 'AI', content: text });
        const res = await client.get('/chat/messages', {
          params: { channel: 'AI' },
        });
        const rows = Array.isArray(res.data) ? res.data : [];
        if (rows.length > 0) {
          setChatHistory((prev) => ({
            ...prev,
            [AI_CONVO_ID]: rows.map((m) => ({
              id: m.id,
              sender: m.sender_role === 'CUSTOMER' ? 'me' : 'them',
              text: m.content,
              time: new Date(m.created_at).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              }),
              attachment: m.attachment || null,
            })),
          }));
        }
      } catch {
        setChatHistory((prev) => ({
          ...prev,
          [AI_CONVO_ID]: [
            ...(prev[AI_CONVO_ID] || []),
            {
              id: Date.now() + 1,
              sender: 'them',
              text: 'Trợ lý AI đang tạm bận, bạn thử lại sau giây lát nhé!',
              time: nowTime,
            },
          ],
        }));
      } finally {
        setSendingAi(false);
      }
      return;
    }

    // Nhắn tin trực tiếp với Shop (lưu DB + đẩy WebSocket real-time)
    sendChatMessage(
      currentConvo.partnerUserId,
      currentConvo.shopId,
      text
    );
    client
      .post('/chat/send', {
        channel: 'SHOP',
        shop_id: currentConvo.shopId,
        content: text,
      })
      .catch(() => {});
  };

  if (!user) return null;

  return (
    <div className="fixed bottom-6 right-6 z-[100] flex flex-col items-end">
      {isOpen && (
        <div className="bg-white rounded-2xl shadow-2xl border border-gray-200 w-[94vw] sm:w-[760px] h-[510px] flex overflow-hidden mb-4 animate-in slide-in-from-bottom-5">
          {/* CỘT TRÁI: DANH SÁCH HỘI THOẠI */}
          <div className="w-1/3 border-r border-gray-200 flex flex-col bg-gray-50">
            <div className="p-3 border-b bg-white">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-gray-400" />
                <input
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-8 pr-2 py-1.5 text-sm bg-gray-100 rounded-lg focus:outline-none focus:ring-1 focus:ring-brand-500"
                  placeholder="Tìm AI hoặc tên Shop..."
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
              {filteredConversations.map((c) => {
                const isAi = c.type === 'AI';
                return (
                  <div
                    key={c.id}
                    onClick={() => handleSelectConvo(c)}
                    className={`flex items-center gap-3 p-3 cursor-pointer hover:bg-gray-100 transition ${
                      activeId === c.id ? 'bg-brand-50/80' : ''
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-full text-white flex items-center justify-center font-bold shrink-0 relative ${
                        isAi
                          ? 'bg-gradient-to-br from-indigo-600 to-brand-600'
                          : 'bg-brand-600'
                      }`}
                    >
                      {isAi ? <Bot className="w-5 h-5" /> : c.avatar}
                      {c.unread > 0 && (
                        <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] w-4 h-4 flex items-center justify-center rounded-full">
                          {c.unread}
                        </span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-center gap-1">
                        <div className="text-sm font-semibold truncate text-gray-800 flex items-center gap-1">
                          <span className="truncate">{c.name}</span>
                          {isAi && (
                            <span className="text-[9px] font-extrabold bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded">
                              LOCAL
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-gray-400 shrink-0">
                          {c.time}
                        </div>
                      </div>
                      <div className="text-xs text-gray-500 truncate mt-0.5">
                        {c.lastMsg}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* CỘT PHẢI: NỘI DUNG TIN NHẮN */}
          <div className="w-2/3 flex flex-col bg-white">
            <div className="p-3 border-b flex justify-between items-center bg-white shadow-sm z-10">
              <div className="flex items-center gap-2">
                {currentConvo?.type === 'AI' ? (
                  <Sparkles className="w-4 h-4 text-indigo-600" />
                ) : (
                  <Store className="w-4 h-4 text-brand-600" />
                )}
                <span className="font-semibold text-gray-800">
                  {currentConvo?.name || 'Nexus Chat'}
                </span>
                {currentConvo?.type === 'SHOP' && (
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full ${
                      connected
                        ? 'bg-emerald-50 text-emerald-600'
                        : 'bg-gray-100 text-gray-400'
                    }`}
                  >
                    {connected ? (
                      <>
                        <Wifi className="w-3 h-3" /> Trực tuyến
                      </>
                    ) : (
                      <>
                        <WifiOff className="w-3 h-3" /> Đang kết nối
                      </>
                    )}
                  </span>
                )}
              </div>

              <div className="flex gap-2 text-gray-400">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="hover:text-gray-600"
                >
                  <Minus className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="hover:text-gray-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Danh sách bong bóng chat */}
            <div className="flex-1 p-4 overflow-y-auto bg-gray-50 space-y-3">
              {currentMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.sender === 'me' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[85%] p-3 rounded-2xl text-sm whitespace-pre-line ${
                      msg.sender === 'me'
                        ? 'bg-brand-600 text-white rounded-tr-sm'
                        : 'bg-white border border-gray-200/80 text-gray-800 rounded-tl-sm shadow-sm'
                    }`}
                  >
                    <div>{msg.text}</div>

                    {/* THẺ VOUCHER / MÃ GIẢM GIÁ TỪ AI */}
                    {msg.attachment?.type === 'VOUCHER_LIST' &&
                      Array.isArray(msg.attachment.vouchers) && (
                        <div className="mt-2.5 space-y-2 pt-2 border-t border-gray-100">
                          {msg.attachment.vouchers.map((v) => {
                            const isFreeship = v.scope === 'FREESHIP';
                            const isCopied = copiedCode === v.code;
                            return (
                              <div
                                key={v.id}
                                className="flex items-stretch overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
                              >
                                {/* Dải màu bên trái */}
                                <div
                                  className={`w-24 shrink-0 px-2 py-2.5 flex flex-col items-center justify-center text-center text-white ${
                                    isFreeship
                                      ? 'bg-gradient-to-br from-emerald-500 to-teal-600'
                                      : 'bg-gradient-to-br from-indigo-600 to-violet-600'
                                  }`}
                                >
                                  <Ticket className="w-3.5 h-3.5 opacity-90 mb-0.5" />
                                  <span className="text-[9px] font-bold uppercase tracking-wider opacity-90">
                                    {isFreeship ? 'FREESHIP' : 'VOUCHER'}
                                  </span>
                                  <span className="text-[11px] font-extrabold mt-0.5 break-all leading-tight">
                                    {v.code}
                                  </span>
                                </div>

                                {/* Chi tiết voucher + nút sao chép */}
                                <div className="flex-1 min-w-0 px-3 py-2 flex items-center justify-between gap-2 bg-slate-50/60">
                                  <div className="min-w-0">
                                    <div className="text-xs font-extrabold text-gray-900 truncate">
                                      {v.title}
                                    </div>
                                    <div className="text-[11px] text-gray-500 mt-0.5">
                                      Đơn tối thiểu{' '}
                                      {formatVND(v.min_order_amount || 0)}
                                    </div>
                                    <div className="flex items-center gap-1.5 mt-1 text-[10px] text-gray-400">
                                      <span className="px-1.5 py-0.5 rounded bg-white border border-gray-200 font-semibold text-gray-600 truncate max-w-[110px]">
                                        {v.badge}
                                      </span>
                                      <span>Còn {v.remaining_uses} lượt</span>
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => handleCopyVoucher(v.code)}
                                    className={`shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition ${
                                      isCopied
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-600 hover:text-white'
                                    }`}
                                  >
                                    {isCopied ? (
                                      <>
                                        <Check className="w-3 h-3" /> Đã chép
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="w-3 h-3" /> Sao chép
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                    {/* THẺ TRA CỨU ĐƠN HÀNG TỪ AI */}
                    {msg.attachment?.type === 'ORDER_LIST' &&
                      Array.isArray(msg.attachment.orders) && (
                        <div className="mt-2.5 space-y-2 pt-2 border-t border-gray-100">
                          {msg.attachment.orders.map((ord, idx) => (
                            <div
                              key={`${ord.sub_order_number}-${idx}`}
                              className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-gray-900 truncate">
                                  {ord.sub_order_number}
                                </div>
                                <div className="text-[11px] text-gray-500 truncate">
                                  {ord.shop_name} •{' '}
                                  <span className="font-semibold text-brand-600">
                                    {formatVND(ord.total_amount)}
                                  </span>
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold text-[10px]">
                                  {ord.status}
                                </span>
                                <Link
                                  to={`/orders/${ord.parent_id}`}
                                  onClick={() => setIsOpen(false)}
                                  className="text-brand-600 hover:underline font-bold inline-flex items-center gap-0.5"
                                >
                                  Xem <ExternalLink className="w-3 h-3" />
                                </Link>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                    {/* THẺ GỢI Ý SẢN PHẨM TỪ AI LOCAL */}
                    {msg.attachment?.type === 'PRODUCT_LIST' &&
                      Array.isArray(msg.attachment.products) && (
                        <div className="mt-2.5 space-y-2 pt-2 border-t border-gray-100">
                          {msg.attachment.products.map((prod) => (
                            <div
                              key={prod.id}
                              className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-2.5"
                            >
                              <img
                                src={prod.image || 'https://placehold.co/56'}
                                alt={prod.name}
                                className="w-12 h-12 rounded-lg object-cover border shrink-0"
                              />
                              <div className="flex-1 min-w-0">
                                <Link
                                  to={`/products/${prod.id}`}
                                  onClick={() => setIsOpen(false)}
                                  className="text-xs font-bold text-gray-900 hover:text-brand-600 line-clamp-1"
                                >
                                  {prod.name}
                                </Link>
                                <div className="text-xs font-extrabold text-brand-600">
                                  {formatVND(prod.price)}
                                </div>
                                <div className="flex items-center gap-1.5 mt-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleAiQuickOrder(prod)}
                                    className="px-2.5 py-1 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                                  >
                                    <ShoppingBag className="w-3 h-3" /> Đặt ngay
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleAiAddCart(prod)}
                                    className="px-2 py-1 rounded-lg bg-white border border-gray-200 hover:bg-gray-100 text-gray-700 text-[11px] font-semibold inline-flex items-center gap-1"
                                  >
                                    <ShoppingCart className="w-3 h-3" /> + Giỏ
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                    {/* THẺ ĐƠN HÀNG TỰ ĐỘNG GỬI TỪ SHOP SANG KHÁCH HÀNG */}
                    {msg.attachment?.type === 'AUTO_ORDER_CARD' && (
                      <div className="mt-2.5 p-3 rounded-xl bg-indigo-50/70 border border-indigo-200/80 space-y-2 text-xs">
                        <div className="flex items-center justify-between font-bold text-indigo-900">
                          <span className="inline-flex items-center gap-1">
                            <Package className="w-3.5 h-3.5 text-brand-600" />
                            Đơn hàng {msg.attachment.sub_order_number}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-white text-brand-600 text-[10px] border border-indigo-100">
                            {msg.attachment.status}
                          </span>
                        </div>

                        <div className="divide-y divide-indigo-100">
                          {(msg.attachment.items || []).map((it, idx) => (
                            <div
                              key={idx}
                              className="py-1.5 flex items-center justify-between gap-2"
                            >
                              <span className="text-gray-700 line-clamp-1">
                                {it.product_name} <b>x{it.quantity}</b>
                              </span>
                              <span className="font-semibold text-gray-900 shrink-0">
                                {formatVND(it.unit_price * it.quantity)}
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="pt-1.5 border-t border-indigo-200/60 flex items-center justify-between">
                          <span className="text-gray-600">
                            Tổng tiền:{' '}
                            <b className="text-brand-600 text-sm">
                              {formatVND(msg.attachment.total_amount)}
                            </b>
                          </span>
                          <Link
                            to={`/orders/${msg.attachment.parent_order_id}`}
                            onClick={() => setIsOpen(false)}
                            className="inline-flex items-center gap-1 font-bold text-brand-600 hover:underline"
                          >
                            Chi tiết <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>
                      </div>
                    )}

                    <div
                      className={`text-[10px] mt-1 text-right ${
                        msg.sender === 'me'
                          ? 'text-brand-200'
                          : 'text-gray-400'
                      }`}
                    >
                      {msg.time}
                    </div>
                  </div>
                </div>
              ))}

              {sendingAi && (
                <div className="flex justify-start">
                  <div className="px-3.5 py-2 rounded-2xl bg-white border text-xs text-gray-500 animate-pulse">
                    Trợ lý AI đang kiểm tra dữ liệu...
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Gợi ý câu hỏi nhanh cho AI */}
            {currentConvo?.type === 'AI' && (
              <div className="px-3 pt-2 bg-white flex gap-1.5 overflow-x-auto text-[11px]">
                {[
                  'Mã giảm giá của tôi',
                  'Tìm quạt mini dưới 600k',
                  'Kiểm tra đơn hàng của tôi',
                  'Gợi ý sản phẩm bán chạy',
                ].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setInputText(chip)}
                    className="px-2.5 py-1 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-medium whitespace-nowrap transition"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}

            {/* Ô nhập tin nhắn */}
            <div className="p-3 border-t bg-white">
              <form
                onSubmit={handleSend}
                className="flex items-center gap-2 border rounded-xl p-1"
              >
                <input
                  className="flex-1 py-1.5 px-3 text-sm focus:outline-none"
                  placeholder={
                    currentConvo?.type === 'AI'
                      ? 'Hỏi AI tìm món hàng, kiểm tra đơn hoặc voucher...'
                      : `Nhắn tin cho ${currentConvo?.name || 'Shop'}...`
                  }
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                />
                <button
                  type="submit"
                  className="p-2 bg-brand-600 text-white hover:bg-brand-700 rounded-lg transition"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      <button
        onClick={() => setIsOpen(!isOpen)}
        className="bg-brand-600 hover:bg-brand-700 text-white p-4 rounded-full shadow-lg transition-transform hover:scale-105 relative flex items-center justify-center"
      >
        {isOpen ? (
          <X className="w-7 h-7" />
        ) : (
          <MessageCircle className="w-7 h-7" />
        )}
        {!isOpen && totalUnread > 0 && (
          <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs font-bold w-5 h-5 rounded-full flex items-center justify-center border-2 border-white">
            {totalUnread}
          </span>
        )}
      </button>
    </div>
  );
}