import { supabase } from '../lib/supabase';

export type SupportThreadStatus = 'open' | 'answered' | 'closed';

export interface SupportThread {
  id: string;
  article_id: string | null;
  article_title: string;
  article_status: string;
  created_by: string;
  status: SupportThreadStatus;
  created_at: string;
  updated_at: string;
  creator_email?: string | null;
  creator_name?: string | null;
}

export interface SupportMessage {
  id: string;
  thread_id: string;
  sender_id: string;
  sender_role: 'editor' | 'admin';
  body: string;
  created_at: string;
}

/**
 * Lists support threads for a specific article (Editor) or all threads (Admin).
 */
export async function listSupportThreads(articleId?: string): Promise<SupportThread[]> {
  let query = supabase
    .from('support_threads')
    .select('*')
    .order('updated_at', { ascending: false });

  if (articleId) {
    query = query.eq('article_id', articleId);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(error.message || 'Support megkeresések betöltése sikertelen.');
  }

  const threads = (data ?? []) as unknown as SupportThread[];
  if (threads.length === 0 || articleId) {
    return threads;
  }

  const creatorIds = Array.from(new Set(threads.map((t) => t.created_by).filter(Boolean)));
  if (creatorIds.length === 0) return threads;

  const { data: profilesData } = await supabase
    .from('profiles')
    .select('id, email, full_name')
    .in('id', creatorIds);

  const profileMap = new Map<string, { email?: string | null; full_name?: string | null }>();
  (profilesData ?? []).forEach((p: { id: string; email?: string | null; full_name?: string | null }) => {
    profileMap.set(p.id, p);
  });

  return threads.map((t) => {
    const prof = profileMap.get(t.created_by);
    return {
      ...t,
      creator_email: prof?.email ?? null,
      creator_name: prof?.full_name ?? null,
    };
  });
}

/**
 * Lists messages within a support thread.
 */
export async function listSupportMessages(threadId: string): Promise<SupportMessage[]> {
  const { data, error } = await supabase
    .from('support_messages')
    .select('*')
    .eq('thread_id', threadId)
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(error.message || 'Üzenetek betöltése sikertelen.');
  }

  return (data ?? []) as unknown as SupportMessage[];
}

/**
 * Creates a new support thread for an Editor's own article and posts the initial message.
 */
export async function createArticleSupportThread(params: {
  articleId: string;
  articleTitle: string;
  articleStatus: string;
  messageBody: string;
}): Promise<SupportThread> {
  const body = params.messageBody.trim();
  if (!body) {
    throw new Error('Az üzenet szövege nem lehet üres.');
  }

  const { data: authData, error: authError } = await supabase.auth.getUser();
  const userId = authData?.user?.id;
  if (authError || !userId) {
    throw new Error('Hitelesítés szükséges.');
  }

  const { data: threadData, error: threadError } = await supabase
    .from('support_threads')
    .insert({
      article_id: params.articleId,
      article_title: params.articleTitle,
      article_status: params.articleStatus,
      created_by: userId,
      status: 'open',
    })
    .select('*')
    .single();

  if (threadError || !threadData) {
    throw new Error(threadError?.message || 'Support megkeresés létrehozása sikertelen.');
  }

  const thread = threadData as unknown as SupportThread;

  const { error: msgError } = await supabase
    .from('support_messages')
    .insert({
      thread_id: thread.id,
      sender_id: userId,
      sender_role: 'editor',
      body,
    });

  if (msgError) {
    throw new Error(msgError.message || 'Üzenet küldése sikertelen.');
  }

  return thread;
}

/**
 * Appends a message to an existing support thread as Editor or Admin.
 */
export async function sendSupportMessage(params: {
  threadId: string;
  senderRole: 'editor' | 'admin';
  body: string;
}): Promise<SupportMessage> {
  const body = params.body.trim();
  if (!body) {
    throw new Error('Az üzenet szövege nem lehet üres.');
  }

  const { data: authData, error: authError } = await supabase.auth.getUser();
  const userId = authData?.user?.id;
  if (authError || !userId) {
    throw new Error('Hitelesítés szükséges.');
  }

  const { data, error } = await supabase
    .from('support_messages')
    .insert({
      thread_id: params.threadId,
      sender_id: userId,
      sender_role: params.senderRole,
      body,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Üzenet küldése sikertelen.');
  }

  return data as unknown as SupportMessage;
}

/**
 * Updates the status of a support thread (Admin only).
 */
export async function updateSupportThreadStatus(
  threadId: string,
  status: SupportThreadStatus
): Promise<void> {
  const { error } = await supabase
    .from('support_threads')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', threadId);

  if (error) {
    throw new Error(error.message || 'Státusz frissítése sikertelen.');
  }
}
