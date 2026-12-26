import { createClient } from '@supabase/supabase-js';
import { DEFAULT_ADMIN_PASSWORD } from '../constants';

const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://enpmzkdyjtclnxrscuge.supabase.co';
const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVucG16a2R5anRjbG54cnNjdWdlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgyOTE0NDgsImV4cCI6MjExMzg2NzQ0OH0.xYidONmmPN3hId-VMuboBqQJOBYHUXIHCC8KT9kTjI4';

export const SUPABASE_MEDIA_BUCKET = 'media';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export async function hashPassword(password: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyPasswordAgainstStored(
  inputPassword: string,
  storedHash: string
): Promise<boolean> {
  if (!storedHash || storedHash === 'REPLACE_WITH_BCRYPT_HASH') {
    return inputPassword === DEFAULT_ADMIN_PASSWORD;
  }
  const inputHash = await hashPassword(inputPassword);
  return inputHash === storedHash;
}

export async function uploadToSupabaseStorage(
  file: File,
  folder: 'products' | 'avatars' | 'videos' | 'receipts'
): Promise<string> {
  const safeExt = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin';
  const filePath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${safeExt}`;

  const { error: uploadError } = await supabase.storage
    .from(SUPABASE_MEDIA_BUCKET)
    .upload(filePath, file, {
      contentType: file.type || undefined,
      upsert: false,
    });

  if (uploadError) {
    throw uploadError;
  }

  const { data } = supabase.storage.from(SUPABASE_MEDIA_BUCKET).getPublicUrl(filePath);
  return data.publicUrl;
}

export async function tryRemoveFromSupabaseStorage(publicUrl: string): Promise<void> {
  const marker = `/storage/v1/object/public/${SUPABASE_MEDIA_BUCKET}/`;
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return;
  const storagePath = decodeURIComponent(publicUrl.slice(idx + marker.length));
  if (!storagePath) return;
  await supabase.storage.from(SUPABASE_MEDIA_BUCKET).remove([storagePath]);
}
