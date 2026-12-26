import { supabase } from '../lib/supabase';

export const MAX_ARTICLE_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export interface UploadedArticleImage {
  url: string;
  key: string;
  mime: string;
  size: number;
}

export async function uploadArticleImage(file: File): Promise<UploadedArticleImage> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Csak JPEG, PNG vagy WebP képformátum engedélyezett.');
  }
  if (file.size <= 0 || file.size > MAX_ARTICLE_IMAGE_BYTES) {
    throw new Error('A képfájl mérete 1 bájt és 5 MB között lehet.');
  }

  const formData = new FormData();
  formData.append('file', file);

  const { data, error } = await supabase.functions.invoke('article-images', {
    body: formData,
  });
  if (error) {
    throw new Error(error.message || 'A képfeltöltés nem sikerült.');
  }
  if (!data || data.success !== true || typeof data.url !== 'string' || typeof data.key !== 'string') {
    throw new Error(typeof data?.error === 'string' ? data.error : 'A szerver nem adott vissza érvényes kép URL-t.');
  }

  return {
    url: data.url,
    key: data.key,
    mime: typeof data.mime === 'string' ? data.mime : file.type,
    size: typeof data.size === 'number' ? data.size : file.size,
  };
}
