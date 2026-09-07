function read(value: string | undefined) {
  return value?.trim() ?? '';
}

export const env = {
  apiBaseUrl: read(import.meta.env.VITE_API_BASE_URL).replace(/\/$/, ''),
  supabaseUrl: read(import.meta.env.VITE_SUPABASE_URL),
  supabaseAnonKey: read(import.meta.env.VITE_SUPABASE_ANON_KEY),
  cloudinaryCloudName: read(import.meta.env.VITE_CLOUDINARY_CLOUD_NAME),
  cloudinaryApiKey: read(import.meta.env.VITE_CLOUDINARY_API_KEY),
  cloudinaryUploadPreset: read(import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET)
} as const;

export const missingRequiredConfiguration = [
  !env.apiBaseUrl && 'VITE_API_BASE_URL',
  !env.supabaseUrl && 'VITE_SUPABASE_URL',
  !env.supabaseAnonKey && 'VITE_SUPABASE_ANON_KEY'
].filter((name): name is string => Boolean(name));
