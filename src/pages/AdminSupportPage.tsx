import { useState, useEffect, useCallback } from 'react';
import { MessageSquare, Send, RefreshCw, CheckCircle2, Clock, Lock, Loader2, User } from 'lucide-react';
import {
  listSupportThreads,
  listSupportMessages,
  sendSupportMessage,
  updateSupportThreadStatus,
  type SupportThread,
  type SupportMessage,
} from '../services/supportService';
import { getContrastTextColor } from '../services/siteSettingsService';
import { useAdminTheme } from '../components/admin/adminTheme';
import AdminPageHeader from '../components/admin/AdminPageHeader';
import AdminEmptyState from '../components/admin/AdminEmptyState';
import { useToast } from '../components/ToastProvider';

const STATUS_BADGES: Record<SupportThread['status'], { label: string; className: string }> = {
  open: { label: 'Nyitott', className: 'bg-amber-500/20 text-amber-300 border-amber-500/30' },
  answered: { label: 'Megválaszolva', className: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' },
  closed: { label: 'Lezárva', className: 'bg-gray-700/60 text-gray-300 border-gray-600' },
};

export default function AdminSupportPage() {
  const toast = useToast();
  const {
    cardHighlight,
    cardBorder,
    headerBg,
    inputBg,
    innerCardBg,
    textColor,
    inputTextColor,
    mutedTextColor,
    badgeTextColor,
    badgeBgColor,
  } = useAdminTheme();
  const highlightTextColor = getContrastTextColor(cardHighlight);
  const [threads, setThreads] = useState<SupportThread[]>([]);
  const [selectedThread, setSelectedThread] = useState<SupportThread | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [replyBody, setReplyBody] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | SupportThread['status']>('all');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const loadThreads = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listSupportThreads();
      setThreads(list);
      setSelectedThread((prev) => {
        if (!prev) return list[0] || null;
        return list.find((t) => t.id === prev.id) || list[0] || null;
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Megkeresések betöltése sikertelen.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const loadMessages = useCallback(
    async (threadId: string) => {
      try {
        const msgs = await listSupportMessages(threadId);
        setMessages(msgs);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Üzenetek betöltése sikertelen.');
      }
    },
    [toast]
  );

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    if (selectedThread) {
      void loadMessages(selectedThread.id);
    } else {
      setMessages([]);
    }
  }, [selectedThread, loadMessages]);

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedThread || !replyBody.trim()) return;
    setSending(true);
    try {
      await sendSupportMessage({
        threadId: selectedThread.id,
        senderRole: 'admin',
        body: replyBody.trim(),
      });
      setReplyBody('');
      toast.success('Support válasz elküldve (az Editor értesítést kap).');
      await loadThreads();
      await loadMessages(selectedThread.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Válasz küldése sikertelen.');
    } finally {
      setSending(false);
    }
  };

  const handleToggleClose = async (thread: SupportThread) => {
    const nextStatus: SupportThread['status'] = thread.status === 'closed' ? 'open' : 'closed';
    try {
      await updateSupportThreadStatus(thread.id, nextStatus);
      toast.success(nextStatus === 'closed' ? 'Megkeresés lezárva.' : 'Megkeresés újranyitva.');
      await loadThreads();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Státusz frissítése sikertelen.');
    }
  };

  const visibleThreads = threads.filter((t) => filterStatus === 'all' || t.status === filterStatus);

  return (
    <div className="space-y-6" style={{ color: textColor }}>
      <AdminPageHeader
        title="Editor Support Megkeresések"
        description="Beérkező szerkesztői üzenetek cikkekhez kapcsolva. Válaszadáskor az Editor automatikus értesítést kap."
        icon={<MessageSquare size={22} />}
        cardBorder={cardBorder}
        cardHighlight={cardHighlight}
        textColor={textColor}
        mutedTextColor={mutedTextColor}
        actions={
          <div className="flex items-center gap-2">
            <select
              aria-label="Megkeresés státusz szűrő"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as 'all' | SupportThread['status'])}
              style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
              className="et-admin-input px-3 py-2 text-xs font-semibold cursor-pointer"
            >
              <option value="all">Minden státusz ({threads.length})</option>
              <option value="open">Nyitott ({threads.filter((t) => t.status === 'open').length})</option>
              <option value="answered">Megválaszolva ({threads.filter((t) => t.status === 'answered').length})</option>
              <option value="closed">Lezárva ({threads.filter((t) => t.status === 'closed').length})</option>
            </select>
            <button
              type="button"
              onClick={() => void loadThreads()}
              style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
              className="et-admin-btn-secondary et-focus-ring border p-2.5"
              title="Frissítés"
              aria-label="Frissítés"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Thread list */}
        <div
          style={{ borderColor: cardBorder }}
          className="et-admin-glass et-dashboard-enter border rounded-2xl overflow-hidden flex flex-col max-h-[70vh]"
        >
          <div
            style={{ backgroundColor: headerBg, borderColor: cardBorder, color: mutedTextColor }}
            className="px-4 py-3 border-b text-xs font-bold uppercase tracking-wider"
          >
            Megkeresések ({visibleThreads.length})
          </div>
          <div className="overflow-y-auto divide-y divide-white/5">
            {loading && threads.length === 0 ? (
              <div className="p-6 text-center text-xs flex items-center justify-center gap-2" style={{ color: mutedTextColor }}>
                <Loader2 className="w-4 h-4 animate-spin" style={{ color: badgeTextColor }} /> Betöltés...
              </div>
            ) : visibleThreads.length === 0 ? (
              <div className="p-6 text-center text-xs" style={{ color: mutedTextColor }}>
                Nincs megjeleníthető megkeresés.
              </div>
            ) : (
              visibleThreads.map((t) => {
                const badge = STATUS_BADGES[t.status] || STATUS_BADGES.open;
                const active = selectedThread?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedThread(t)}
                    style={
                      active
                        ? {
                            backgroundColor: badgeBgColor,
                            borderLeftColor: cardHighlight,
                            borderLeftWidth: '3px',
                          }
                        : undefined
                    }
                    className="et-focus-ring w-full text-left p-4 space-y-1.5 transition-colors hover:bg-white/[0.03] cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold truncate" style={{ color: textColor }}>
                        {t.article_title}
                      </span>
                      <span className={`px-2 py-0.5 rounded-lg text-[10px] border shrink-0 font-bold ${badge.className}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px]" style={{ color: mutedTextColor }}>
                      <span className="truncate flex items-center gap-1">
                        <User className="w-3 h-3" />
                        {t.creator_name || t.creator_email || 'Editor'}
                      </span>
                      <span className="text-[10px]">
                        {new Date(t.updated_at).toLocaleDateString('hu-HU')}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Selected thread conversation */}
        <div
          style={{ borderColor: cardBorder }}
          className="lg:col-span-2 et-admin-glass et-dashboard-enter border rounded-2xl flex flex-col max-h-[70vh] overflow-hidden"
        >
          {!selectedThread ? (
            <div className="flex-1 flex items-center justify-center p-6">
              <AdminEmptyState
                icon={<MessageSquare size={22} />}
                title="Nincs kiválasztott megkeresés"
                description="Válassz ki egy megkeresést a bal oldali listából a beszélgetés megtekintéséhez."
                cardBorder={cardBorder}
                cardHighlight={cardHighlight}
                textColor={textColor}
                mutedTextColor={mutedTextColor}
              />
            </div>
          ) : (
            <>
              <div
                style={{ backgroundColor: headerBg, borderColor: cardBorder }}
                className="p-4 border-b flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <h2 className="text-sm font-bold truncate" style={{ color: textColor }}>
                    {selectedThread.article_title}
                  </h2>
                  <p className="text-[11px] mt-0.5" style={{ color: mutedTextColor }}>
                    Cikk ID: <code style={{ color: textColor }}>{selectedThread.article_id || 'törölve'}</code> • Cikk státusz:{' '}
                    <span className="font-semibold uppercase" style={{ color: badgeTextColor }}>
                      {selectedThread.article_status}
                    </span>{' '}
                    • Feladó:{' '}
                    <span style={{ color: textColor }}>
                      {selectedThread.creator_name || selectedThread.creator_email || selectedThread.created_by}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleClose(selectedThread)}
                  style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                  className="et-admin-btn-secondary et-focus-ring px-3 py-1.5 border"
                >
                  {selectedThread.status === 'closed' ? (
                    <>
                      <Clock className="w-3.5 h-3.5" style={{ color: badgeTextColor }} /> Újranyitás
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" style={{ color: mutedTextColor }} /> Lezárás
                    </>
                  )}
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.map((m) => {
                  const isAdmin = m.sender_role === 'admin';
                  return (
                    <div
                      key={m.id}
                      style={
                        isAdmin
                          ? undefined
                          : { backgroundColor: innerCardBg, borderColor: cardBorder }
                      }
                      className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
                        isAdmin ? 'bg-emerald-500/10 border-emerald-500/30 ml-8' : 'mr-8'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={`font-bold flex items-center gap-1 ${isAdmin ? 'text-emerald-400' : 'text-cyan-400'}`}>
                          {isAdmin && <CheckCircle2 className="w-3.5 h-3.5" />}
                          {isAdmin ? 'Support / Admin' : selectedThread.creator_name || 'Editor'}
                        </span>
                        <span style={{ color: mutedTextColor }}>
                          {new Date(m.created_at).toLocaleString('hu-HU')}
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap leading-relaxed" style={{ color: textColor }}>
                        {m.body}
                      </p>
                    </div>
                  );
                })}
              </div>

              <form
                onSubmit={handleSendReply}
                style={{ backgroundColor: headerBg, borderColor: cardBorder }}
                className="p-4 border-t space-y-3"
              >
                <textarea
                  rows={3}
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  placeholder="Írd meg a Support választ az Editornak..."
                  style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                  className="et-admin-input w-full px-3 py-2 text-xs resize-none"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={sending || !replyBody.trim()}
                    style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                    className="et-admin-btn-primary et-focus-ring px-4 py-2"
                  >
                    {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    <span>Válasz küldése</span>
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
