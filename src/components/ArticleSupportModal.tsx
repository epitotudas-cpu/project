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
import { getContrastTextColor } from '../services/siteSettingsService';
import { useAdminTheme } from './admin/adminTheme';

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
      <div style={{ borderColor: cardBorder, color: textColor }} className="et-admin-glass et-admin-modal border max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden">
        <div style={{ backgroundColor: headerBg, borderColor: cardBorder }} className="p-4 border-b flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <MessageSquare className="w-5 h-5 shrink-0" style={{ color: badgeTextColor }} />
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate" style={{ color: textColor }}>Üzenet a Supportnak</h3>
              <p className="et-admin-muted truncate" style={{ color: mutedTextColor }}>
                Cikk: <span className="font-semibold" style={{ color: textColor }}>{article.title}</span> • Státusz:{' '}
                <span className="font-semibold uppercase" style={{ color: badgeTextColor }}>{article.status}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ color: mutedTextColor }}
            className="et-focus-ring p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {loading ? (
            <div className="py-10 flex items-center justify-center text-xs gap-2" style={{ color: mutedTextColor }}>
              <Loader2 className="w-4 h-4 animate-spin" /> Betöltés...
            </div>
          ) : (
            <>
              {threads.length > 0 && (
                <div style={{ borderColor: cardBorder }} className="flex flex-wrap items-center gap-2 pb-2 border-b">
                  {threads.map((t, idx) => {
                    const badge = THREAD_STATUS_LABELS[t.status] || THREAD_STATUS_LABELS.open;
                    const isSelected = activeThread?.id === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => void handleSelectThread(t)}
                        style={
                          isSelected
                            ? { backgroundColor: badgeBgColor, borderColor: cardHighlight, color: textColor }
                            : { backgroundColor: innerCardBg, borderColor: cardBorder, color: mutedTextColor }
                        }
                        className="et-focus-ring px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-2 transition-colors cursor-pointer"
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
                    style={{ borderColor: cardHighlight, color: badgeTextColor }}
                    className="et-focus-ring px-3 py-1.5 rounded-xl text-xs font-semibold border border-dashed cursor-pointer"
                  >
                    + Új üzenetváltás
                  </button>
                </div>
              )}

              {!activeThread ? (
                <div style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }} className="p-4 rounded-xl border text-xs space-y-1">
                  <p className="font-semibold" style={{ color: textColor }}>Új megkeresés indítása ehhez a cikkhez</p>
                  <p style={{ color: mutedTextColor }}>
                    Az üzenet automatikusan csatolja a cikk azonosítóját (<code style={{ color: badgeTextColor }}>{article.id.slice(0, 8)}...</code>), címét és aktuális státuszát.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {messages.map((m) => {
                    const isSupport = m.sender_role === 'admin';
                    return (
                      <div
                        key={m.id}
                        style={
                          isSupport
                            ? undefined
                            : { backgroundColor: innerCardBg, borderColor: cardBorder }
                        }
                        className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
                          isSupport
                            ? 'bg-emerald-500/10 border-emerald-500/30 mr-6'
                            : 'ml-6'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold flex items-center gap-1" style={{ color: isSupport ? '#34d399' : badgeTextColor }}>
                            {isSupport && <ShieldCheck className="w-3.5 h-3.5" />}
                            {isSupport ? 'Support / Admin' : 'Te (Editor)'}
                          </span>
                          <span style={{ color: mutedTextColor }}>{new Date(m.created_at).toLocaleString('hu-HU')}</span>
                        </div>
                        <p className="whitespace-pre-wrap leading-relaxed" style={{ color: textColor }}>{m.body}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        <form onSubmit={handleSend} style={{ backgroundColor: headerBg, borderColor: cardBorder }} className="p-4 border-t space-y-3">
          <textarea
            rows={3}
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            placeholder={
              activeThread
                ? 'Írd meg a válaszod a Supportnak...'
                : 'Írd le a kérdésedet vagy kérésedet a cikkel kapcsolatban...'
            }
            style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
            className="et-admin-input w-full px-3 py-2 text-xs resize-none"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
              className="et-admin-btn-secondary et-focus-ring border px-4 py-2"
            >
              Bezárás
            </button>
            <button
              type="submit"
              disabled={sending || !newMessage.trim()}
              style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
              className="et-admin-btn-primary et-focus-ring px-4 py-2"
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
