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
import { useToast } from '../components/ToastProvider';

const STATUS_BADGES: Record<SupportThread['status'], { label: string; className: string }> = {
  open: { label: 'Nyitott', className: 'bg-amber-500/20 text-amber-300 border-amber-500/30' },
  answered: { label: 'Megválaszolva', className: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' },
  closed: { label: 'Lezárva', className: 'bg-gray-700/60 text-gray-300 border-gray-600' },
};

export default function AdminSupportPage() {
  const toast = useToast();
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
    <div className="space-y-6 text-white">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black flex items-center gap-2.5">
            <MessageSquare className="w-6 h-6 text-amber-400" />
            Editor Support Megkeresések
          </h1>
          <p className="text-xs text-gray-400 mt-1">
            Beérkező szerkesztői üzenetek cikkekhez kapcsolva. Válaszadáskor az Editor automatikus értesítést kap.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as 'all' | SupportThread['status'])}
            className="bg-gray-900 border border-gray-700 rounded-xl px-3 py-2 text-xs text-white"
          >
            <option value="all">Minden státusz ({threads.length})</option>
            <option value="open">Nyitott ({threads.filter((t) => t.status === 'open').length})</option>
            <option value="answered">Megválaszolva ({threads.filter((t) => t.status === 'answered').length})</option>
            <option value="closed">Lezárva ({threads.filter((t) => t.status === 'closed').length})</option>
          </select>
          <button
            type="button"
            onClick={() => void loadThreads()}
            className="p-2 bg-gray-900 hover:bg-gray-800 border border-gray-700 rounded-xl text-gray-300"
            title="Frissítés"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Thread list */}
        <div className="bg-[#111111] border border-gray-800 rounded-2xl overflow-hidden flex flex-col max-h-[70vh]">
          <div className="px-4 py-3 border-b border-gray-800 text-xs font-bold text-gray-400 uppercase tracking-wider">
            Megkeresések ({visibleThreads.length})
          </div>
          <div className="overflow-y-auto divide-y divide-gray-800/80">
            {loading && threads.length === 0 ? (
              <div className="p-6 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Betöltés...
              </div>
            ) : visibleThreads.length === 0 ? (
              <div className="p-6 text-center text-xs text-gray-500">Nincs megjeleníthető megkeresés.</div>
            ) : (
              visibleThreads.map((t) => {
                const badge = STATUS_BADGES[t.status] || STATUS_BADGES.open;
                const active = selectedThread?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedThread(t)}
                    className={`w-full text-left p-4 space-y-1.5 transition-colors ${
                      active ? 'bg-amber-400/10 border-l-2 border-amber-400' : 'hover:bg-gray-900/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white truncate">{t.article_title}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] border shrink-0 ${badge.className}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-gray-400">
                      <span className="truncate flex items-center gap-1">
                        <User className="w-3 h-3" />
                        {t.creator_name || t.creator_email || 'Editor'}
                      </span>
                      <span className="text-[10px] text-gray-500">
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
        <div className="lg:col-span-2 bg-[#111111] border border-gray-800 rounded-2xl flex flex-col max-h-[70vh] overflow-hidden">
          {!selectedThread ? (
            <div className="flex-1 flex items-center justify-center p-8 text-xs text-gray-500">
              Válassz ki egy megkeresést a bal oldali listából.
            </div>
          ) : (
            <>
              <div className="p-4 border-b border-gray-800 bg-black/40 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-white truncate">{selectedThread.article_title}</h2>
                  <p className="text-[11px] text-gray-400 mt-0.5">
                    Cikk ID: <code className="text-gray-300">{selectedThread.article_id || 'törölve'}</code> • Cikk státusz:{' '}
                    <span className="text-amber-400 font-semibold uppercase">{selectedThread.article_status}</span> • Feladó:{' '}
                    <span className="text-gray-200">{selectedThread.creator_name || selectedThread.creator_email || selectedThread.created_by}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleClose(selectedThread)}
                  className="px-3 py-1.5 rounded-xl bg-gray-800 hover:bg-gray-700 text-xs font-semibold text-gray-200 flex items-center gap-1.5"
                >
                  {selectedThread.status === 'closed' ? (
                    <>
                      <Clock className="w-3.5 h-3.5 text-amber-400" /> Újranyitás
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5 text-gray-400" /> Lezárás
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
                      className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
                        isAdmin
                          ? 'bg-emerald-950/30 border-emerald-500/30 ml-8'
                          : 'bg-gray-900 border-gray-800 mr-8'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={`font-bold flex items-center gap-1 ${isAdmin ? 'text-emerald-400' : 'text-cyan-400'}`}>
                          {isAdmin && <CheckCircle2 className="w-3.5 h-3.5" />}
                          {isAdmin ? 'Support / Admin' : selectedThread.creator_name || 'Editor'}
                        </span>
                        <span className="text-gray-500">{new Date(m.created_at).toLocaleString('hu-HU')}</span>
                      </div>
                      <p className="text-gray-200 whitespace-pre-wrap leading-relaxed">{m.body}</p>
                    </div>
                  );
                })}
              </div>

              <form onSubmit={handleSendReply} className="p-4 border-t border-gray-800 bg-black/40 space-y-3">
                <textarea
                  rows={3}
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  placeholder="Írd meg a Support választ az Editornak..."
                  className="w-full bg-gray-950 border border-gray-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400 resize-none"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={sending || !replyBody.trim()}
                    className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black text-xs font-extrabold flex items-center gap-1.5"
                  >
                    {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    Válasz küldése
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
