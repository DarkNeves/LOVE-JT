import { env } from '../config/env';
import type { ApiClient, ApiEnvelope } from './http';

interface SignatureResponse {
  signature: string;
  timestamp: number;
}

interface ManagedUploadSignature {
  asset_id: string;
  public_id: string;
  resource_type: 'image';
  overwrite: false;
  signature: string;
  timestamp: number;
}

interface CompletedManagedUpload {
  asset_id: string;
  url: string;
}

interface CloudinaryUploadResponse {
  secure_url?: string;
  error?: { message?: string };
}

export function createCloudinaryService(api: ApiClient) {
  const sendToCloudinary = async (formData: FormData) => {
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
    return result;
  };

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

    return sendToCloudinary(formData);
  };

  return {
    isConfigured() {
      return Boolean(env.cloudinaryCloudName && (env.cloudinaryUploadPreset || env.cloudinaryApiKey));
    },
    async uploadImage(file: File) {
      return (await upload(file)).secure_url!;
    },
    isMemoryUploadConfigured() {
      return Boolean(env.cloudinaryCloudName && env.cloudinaryApiKey);
    },
    async uploadMemoryImage(file: File, roomId: string) {
      if (!env.cloudinaryCloudName || !env.cloudinaryApiKey) {
        throw new Error('A configuração pública do Cloudinary ainda não foi adicionada.');
      }
      const signed = (await api.post<ApiEnvelope<ManagedUploadSignature>>(
        '/cloudinary-assets/sign',
        { room_id: roomId }
      )).data;
      if (
        !signed.asset_id
        || !signed.public_id
        || signed.resource_type !== 'image'
        || signed.overwrite !== false
        || !signed.signature
        || !Number.isFinite(signed.timestamp)
      ) {
        throw new Error('O servidor não retornou uma autorização de upload válida.');
      }

      const formData = new FormData();
      formData.append('file', file, file.name);
      formData.append('api_key', env.cloudinaryApiKey);
      formData.append('timestamp', String(signed.timestamp));
      formData.append('signature', signed.signature);
      formData.append('public_id', signed.public_id);
      formData.append('overwrite', String(signed.overwrite));
      await sendToCloudinary(formData);

      const completed = (await api.post<ApiEnvelope<CompletedManagedUpload>>(
        `/cloudinary-assets/${encodeURIComponent(signed.asset_id)}/complete`
      )).data;
      if (completed.asset_id !== signed.asset_id || !completed.url?.startsWith('https://')) {
        throw new Error('O servidor não confirmou o envio da foto.');
      }
      return { assetId: completed.asset_id };
    },
    async discardManagedUpload(assetId: string) {
      await api.delete<void>(`/cloudinary-assets/${encodeURIComponent(assetId)}`);
    },
    fetchExportImage(url: string) {
      return api.getBlob(`/export-image?url=${encodeURIComponent(url)}`);
    },
    async createImageDownload(photoId: string, kind: 'memoria' | 'conquista') {
      const result = await api.post<ApiEnvelope<{ path: string }>>('/media-download/tickets', { photoId: photoId.replace(/:primary$/, ''), kind });
      if (!result.data.path.startsWith('/media-download/')) throw new Error('Resposta de download inválida.');
      return `${env.apiBaseUrl}${result.data.path}`;
    }
  };
}

export type CloudinaryService = ReturnType<typeof createCloudinaryService>;
