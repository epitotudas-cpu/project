import { supabase } from '../lib/supabase';

export type UserNotificationType =
  | 'article_status_changed'
  | 'article_deleted'
  | 'support_reply';

export interface UserNotification {
  id: string;
  user_id: string;
  type: UserNotificationType;
  article_id: string | null;
  article_title: string;
  old_status: string | null;
  new_status: string | null;
  message: string;
  thread_id: string | null;
  is_read: boolean;
  created_at: string;
}

/**
 * Fetches notifications for the currently authenticated user.
 */
export async function listUserNotifications(limit = 30): Promise<UserNotification[]> {
  const { data: authData } = await supabase.auth.getUser();
  const userId = authData?.user?.id;
  if (!userId) return [];

  const { data, error } = await supabase
    .from('user_notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error || !data) {
    return [];
  }
  return data as unknown as UserNotification[];
}

/**
 * Marks a single notification as read.
 */
export async function markNotificationRead(id: string): Promise<void> {
  await supabase
    .from('user_notifications')
    .update({ is_read: true })
    .eq('id', id);
}

/**
 * Marks all unread notifications for the current user as read.
 */
export async function markAllNotificationsRead(): Promise<void> {
  const { data: authData } = await supabase.auth.getUser();
  const userId = authData?.user?.id;
  if (!userId) return;

  await supabase
    .from('user_notifications')
    .update({ is_read: true })
    .eq('user_id', userId)
    .eq('is_read', false);
}
