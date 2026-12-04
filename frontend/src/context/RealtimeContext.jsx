import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { tokens } from '../api/client';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

const RealtimeContext = createContext(null);

export function RealtimeProvider({ children }) {
  const { user } = useAuth();
  const toast = useToast();
  const wsRef = useRef(null);

  const [connected, setConnected] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [incomingMessages, setIncomingMessages] = useState([]);

  useEffect(() => {
    if (!user || !tokens.access) {
      setConnected(false);
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = import.meta.env.VITE_WS_HOST || window.location.host;

    let ws;
    let reconnectTimer;
    let disposed = false;
    let retryCount = 0;

    const connect = () => {
      if (disposed || !tokens.access) return;
      const wsUrl = `${protocol}//${host}/api/v1/ws?token=${encodeURIComponent(
        tokens.access
      )}`;
      ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        retryCount = 0;
        setConnected(true);
      };
      ws.onclose = () => {
        setConnected(false);
        if (!disposed && retryCount < 3) {
          retryCount += 1;
          reconnectTimer = setTimeout(connect, 5000);
        }
      };
      ws.onerror = () => ws.close();

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'NOTIFICATION') {
            setNotifications((prev) => [msg.payload, ...prev].slice(0, 30));
            toast.info(msg.payload?.title || 'Bạn có thông báo mới');
          } else if (msg.type === 'CHAT_MESSAGE') {
            setIncomingMessages((prev) => [...prev, msg.payload]);
          }
        } catch {
          // ignore malformed packet
        }
      };
    };

    // Đợi 50ms để tránh React StrictMode đóng WebSocket khi chưa kịp bắt tay
    const initTimer = setTimeout(connect, 50);

    return () => {
      disposed = true;
      clearTimeout(initTimer);
      clearTimeout(reconnectTimer);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
    };
  }, [user, toast]);

  const sendChatMessage = useCallback((toUserId, shopId, text) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'CHAT_MESSAGE',
          to_user_id: toUserId,
          shop_id: shopId,
          text,
        })
      );
      return true;
    }
    return false;
  }, []);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const markAllRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const value = useMemo(
    () => ({
      connected,
      notifications,
      unreadCount,
      markAllRead,
      incomingMessages,
      sendChatMessage,
    }),
    [
      connected,
      notifications,
      unreadCount,
      markAllRead,
      incomingMessages,
      sendChatMessage,
    ]
  );

  return (
    <RealtimeContext.Provider value={value}>
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime() {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error('useRealtime must be used within RealtimeProvider');
  return ctx;
}