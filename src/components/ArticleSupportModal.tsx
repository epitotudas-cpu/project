import { useState, useEffect, useCallback } from 'react';
import { X, MessageSquare, Send, Loader2, ShieldCheck } from 'lucide-react';
import type { Article } from '../lib/supabase';
import {
  listSupportThreads,
  listSupportMessages,
  createArticleSupportThread,
  sendSupportMessage,
  type SupportThread,
  type SupportMessage,
} from '../services/supportService';
import { useToast } from '../components/ToastProvider';

interface ArticleSupportModalProps {
  article: Article;
  onClose: () => void;
}

const THREAD_STATUS_LABELS: Record<SupportThread['status'], { label: string; className: string }> = {
  open: { label: 'Nyitott', className: 'bg-amber-500/20 text-amber-300 border-amber-500/30' },
  answered: { label: 'Megválaszolva', className: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' },
  closed: { label: 'Lezárva', className: 'bg-slate-700/60 text-slate-300 border-slate-600' },
};

export function ArticleSupportModal({ article, onClose }: ArticleSupportModalProps) {
  const toast = useToast();
  const [threads, setThreads] = useState<SupportThread[]>([]);
  const [activeThread, setActiveThread] = useState<SupportThread | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const loadThreadsAndMessages = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listSupportThreads(article.id);
      setThreads(list);
      const selected = list[0] || null;
      setActiveThread(selected);
      if (selected) {
        const msgs = await listSupportMessages(selected.id);
        setMessages(msgs);
      } else {
        setMessages([]);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Hiba a Support üzenetek betöltésekor.');
    } finally {
      setLoading(false);
    }
  }, [article.id, toast]);

  useEffect(() => {
    void loadThreadsAndMessages();
  }, [loadThreadsAndMessages]);

  const handleSelectThread = async (thread: SupportThread) => {
    setActiveThread(thread);
    try {
      const msgs = await listSupportMessages(thread.id);
      setMessages(msgs);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Üzenetek betöltése sikertelen.');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newMessage.trim();
    if (!trimmed) return;

    setSending(true);
    try {
      if (!activeThread) {
        await createArticleSupportThread({
          articleId: article.id,
          articleTitle: article.title,
          articleStatus: article.status || 'draft',
          messageBody: trimmed,
        });
        toast.success('Üzenet elküldve a Supportnak!');
      } else {
        await sendSupportMessage({
          threadId: activeThread.id,
          senderRole: 'editor',
          body: trimmed,
        });
        toast.success('Válasz elküldve!');
      }
      setNewMessage('');
      await loadThreadsAndMessages();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Üzenet küldése sikertelen.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div className="bg-[#121212] border border-cyan-500/30 rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden text-white shadow-2xl">
        <div className="p-4 border-b border-gray-800 flex items-center justify-between bg-gray-900/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <MessageSquare className="w-5 h-5 text-cyan-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white truncate">Üzenet a Supportnak</h3>
              <p className="text-[11px] text-gray-400 truncate">
                Cikk: <span className="text-gray-200 font-semibold">{article.title}</span> • Státusz:{' '}
                <span className="text-amber-400 font-semibold uppercase">{article.status}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-white rounded-lg hover:bg-gray-800"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {loading ? (
            <div className="py-10 flex items-center justify-center text-gray-400 text-xs gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Betöltés...
            </div>
          ) : (
            <>
              {threads.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-gray-800">
                  {threads.map((t, idx) => {
                    const badge = THREAD_STATUS_LABELS[t.status] || THREAD_STATUS_LABELS.open;
                    const isSelected = activeThread?.id === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => void handleSelectThread(t)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-2 transition-colors ${
                          isSelected
                            ? 'bg-cyan-500/20 border-cyan-400 text-white'
                            : 'bg-gray-900 border-gray-800 text-gray-400 hover:text-white'
                        }`}
                      >
                        <span>#{threads.length - idx} Megkeresés</span>
                        <span className={`px-1.5 py-0.5 rounded text-[10px] border ${badge.className}`}>
                          {badge.label}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setActiveThread(null);
                      setMessages([]);
                    }}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-dashed border-gray-700 text-cyan-400 hover:border-cyan-400"
                  >
                    + Új üzenetváltás
                  </button>
                </div>
              )}

              {!activeThread ? (
                <div className="p-4 rounded-xl bg-gray-900/60 border border-gray-800 text-xs text-gray-300 space-y-1">
                  <p className="font-semibold text-white">Új megkeresés indítása ehhez a cikkhez</p>
                  <p className="text-gray-400">
                    Az üzenet automatikusan csatolja a cikk azonosítóját (<code className="text-cyan-300">{article.id.slice(0, 8)}...</code>), címét és aktuális státuszát.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {messages.map((m) => {
                    const isSupport = m.sender_role === 'admin';
                    return (
                      <div
                        key={m.id}
                        className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
                          isSupport
                            ? 'bg-emerald-950/30 border-emerald-500/30 mr-6'
                            : 'bg-cyan-950/30 border-cyan-500/30 ml-6'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className={`font-bold flex items-center gap-1 ${isSupport ? 'text-emerald-400' : 'text-cyan-300'}`}>
                            {isSupport && <ShieldCheck className="w-3.5 h-3.5" />}
                            {isSupport ? 'Support / Admin' : 'Te (Editor)'}
                          </span>
                          <span className="text-gray-500">{new Date(m.created_at).toLocaleString('hu-HU')}</span>
                        </div>
                        <p className="text-gray-200 whitespace-pre-wrap leading-relaxed">{m.body}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        <form onSubmit={handleSend} className="p-4 border-t border-gray-800 bg-gray-900/60 space-y-3">
          <textarea
            rows={3}
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            placeholder={
              activeThread
                ? 'Írd meg a válaszod a Supportnak...'
                : 'Írd le a kérdésedet vagy kérésedet a cikkel kapcsolatban...'
            }
            className="w-full bg-black/60 border border-gray-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400 resize-none"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-gray-800 hover:bg-gray-700 text-xs font-semibold text-gray-300"
            >
              Bezárás
            </button>
            <button
              type="submit"
              disabled={sending || !newMessage.trim()}
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 text-xs font-extrabold flex items-center gap-1.5"
            >
              {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Küldés
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
