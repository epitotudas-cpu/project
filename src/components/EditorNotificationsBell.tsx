import { useState, useEffect, useCallback, useRef } from 'react';
import { Bell, CheckCheck, Trash2, RefreshCw, MessageSquare, FileCheck2 } from 'lucide-react';
import {
  listUserNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  type UserNotification,
} from '../services/notificationService';

export function EditorNotificationsBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<UserNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await listUserNotifications(30);
      setItems(rows);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
    const interval = setInterval(() => {
      void loadNotifications();
    }, 60000);
    return () => clearInterval(interval);
  }, [loadNotifications]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const unreadCount = items.filter((n) => !n.is_read).length;

  const handleMarkRead = async (n: UserNotification) => {
    if (n.is_read) return;
    setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
    await markNotificationRead(n.id);
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;
    setItems((prev) => prev.map((x) => ({ ...x, is_read: true })));
    await markAllNotificationsRead();
  };

  const renderIcon = (type: UserNotification['type']) => {
    if (type === 'article_deleted') return <Trash2 className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />;
    if (type === 'support_reply') return <MessageSquare className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />;
    return <FileCheck2 className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />;
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadNotifications();
        }}
        className="relative p-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/80 text-slate-300 hover:text-white transition-colors"
        title="Értesítések"
        aria-label="Értesítések"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 max-h-[70vh] flex flex-col bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-400" />
              <span className="text-xs font-bold text-white">Értesítések</span>
              {unreadCount > 0 && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold">
                  {unreadCount} új
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void loadNotifications()}
                className="p-1 text-slate-400 hover:text-white rounded"
                title="Frissítés"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkAllRead()}
                  className="flex items-center gap-1 text-[11px] font-semibold text-amber-400 hover:text-amber-300"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Mind olvasott
                </button>
              )}
            </div>
          </div>

          <div className="overflow-y-auto divide-y divide-slate-800/80">
            {items.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Még nincs értesítésed.
              </div>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => void handleMarkRead(n)}
                  className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors ${
                    n.is_read ? 'bg-transparent hover:bg-slate-800/40' : 'bg-amber-500/5 hover:bg-amber-500/10'
                  }`}
                >
                  {renderIcon(n.type)}
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className={`text-xs leading-snug ${n.is_read ? 'text-slate-300' : 'text-white font-semibold'}`}>
                      {n.message}
                    </p>
                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                      <span className="truncate max-w-[180px]">{n.article_title}</span>
                      <span>{new Date(n.created_at).toLocaleString('hu-HU')}</span>
                    </div>
                  </div>
                  {!n.is_read && <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0 mt-1.5" />}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
