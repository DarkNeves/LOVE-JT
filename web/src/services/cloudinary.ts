import { env } from '../config/env';
import type { ApiClient } from './http';

interface SignatureResponse {
  signature: string;
  timestamp: number;
}

interface CloudinaryUploadResponse {
  secure_url?: string;
  public_id?: string;
  error?: { message?: string };
}

export function createCloudinaryService(api: ApiClient) {
  const upload = async (file: File) => {
    if (!env.cloudinaryCloudName) {
      throw new Error('A configuração pública do Cloudinary ainda não foi adicionada.');
    }

    const formData = new FormData();
    formData.append('file', file, file.name);

    if (env.cloudinaryUploadPreset) {
      formData.append('upload_preset', env.cloudinaryUploadPreset);
    } else {
      if (!env.cloudinaryApiKey) {
        throw new Error('A chave pública do Cloudinary ainda não foi adicionada.');
      }
      const signed = await api.get<SignatureResponse>('/cloudinary-sign');
      if (!signed.signature || !Number.isFinite(signed.timestamp)) {
        throw new Error('O servidor não retornou uma assinatura de upload válida.');
      }
      formData.append('api_key', env.cloudinaryApiKey);
      formData.append('timestamp', String(signed.timestamp));
      formData.append('signature', signed.signature);
    }

    let response: Response;
    try {
      response = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(env.cloudinaryCloudName)}/image/upload`,
        { method: 'POST', body: formData }
      );
    } catch {
      throw new Error('Não foi possível enviar a foto. Confira sua conexão.');
    }

    const result = (await response.json().catch(() => ({}))) as CloudinaryUploadResponse;
    if (!response.ok || !result.secure_url?.startsWith('https://')) {
      throw new Error(result.error?.message || 'O Cloudinary não concluiu o envio da foto.');
    }
    return { url: result.secure_url, publicId: result.public_id ?? null };
  };

  return {
    isConfigured() {
      return Boolean(env.cloudinaryCloudName && (env.cloudinaryUploadPreset || env.cloudinaryApiKey));
    },
    async uploadImage(file: File) {
      return (await upload(file)).url;
    },
    uploadMemoryImage(file: File) {
      return upload(file);
    },
    fetchExportImage(url: string) {
      return api.getBlob(`/export-image?url=${encodeURIComponent(url)}`);
    }
  };
}

export type CloudinaryService = ReturnType<typeof createCloudinaryService>;
