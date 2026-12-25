import { createHmac, timingSafeEqual } from "node:crypto";
import { findAccessibleImage } from "../models/mediaDownloadModel";
import { hasPrivateProjectAccess } from "../domain/projectAccess";

export class MediaDownloadError extends Error {
  constructor(readonly status: number, message = "Imagem não encontrada ou acesso não permitido.") { super(message); }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const extensions: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif", "image/gif": "gif", "image/heic": "heic", "image/heif": "heif" };
export const MAX_DOWNLOAD_BYTES = 30 * 1024 * 1024;
type Ticket = { photoId: string; kind: "memoria" | "conquista"; userId: string; expires: number };
function secret() {
  const value = process.env.MEDIA_DOWNLOAD_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!value || value.length < 32) throw new MediaDownloadError(503, "Download indisponível.");
  return value;
}
function sign(value: string) { return createHmac("sha256", secret()).update(`love-jt-media-download:${value}`).digest(); }
export function validateDownloadSource(source: string) {
  let url: URL;
  try { url = new URL(source); } catch { throw new MediaDownloadError(404); }
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME || (process.env.CLOUDINARY_URL ? new URL(process.env.CLOUDINARY_URL).hostname : "");
  if (!cloudName || url.protocol !== "https:" || url.hostname !== "res.cloudinary.com" || url.port || url.username || url.password
    || url.search || url.hash || !url.pathname.startsWith(`/${cloudName}/image/upload/`)) throw new MediaDownloadError(404);
  return url.href;
}
export async function createDownloadTicket(photoId: unknown, kind: unknown, userId: string) {
  if (!userId) throw new MediaDownloadError(401, "Autenticação necessária.");
  if (typeof photoId !== "string" || !UUID.test(photoId) || (kind !== "memoria" && kind !== "conquista")) throw new MediaDownloadError(400, "Imagem inválida.");
  const source = await findAccessibleImage(photoId, kind, userId);
  if (!source) throw new MediaDownloadError(404);
  validateDownloadSource(source);
  const payload = Buffer.from(JSON.stringify({ photoId, kind, userId, expires: Date.now() + 60_000 } satisfies Ticket)).toString("base64url");
  return { path: `/media-download/${payload}.${sign(payload).toString("base64url")}` };
}
export function readDownloadTicket(value: string): Ticket {
  if (value.length > 1024) throw new MediaDownloadError(404);
  const [payload, signature, extra] = value.split(".");
  if (!payload || !signature || extra) throw new MediaDownloadError(404);
  const actual = Buffer.from(signature, "base64url"), expected = sign(payload);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new MediaDownloadError(404);
  let ticket: Ticket;
  try { ticket = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); } catch { throw new MediaDownloadError(404); }
  if (!ticket || !UUID.test(ticket.photoId) || (ticket.kind !== "memoria" && ticket.kind !== "conquista") || typeof ticket.userId !== "string"
    || !ticket.userId || !Number.isFinite(ticket.expires) || ticket.expires <= Date.now() || ticket.expires > Date.now() + 60_000) throw new MediaDownloadError(404);
  return ticket;
}
export async function fetchDownload(value: string, signal: AbortSignal) {
  const ticket = readDownloadTicket(value);
  if (!await hasPrivateProjectAccess(ticket.userId)) throw new MediaDownloadError(404);
  const source = await findAccessibleImage(ticket.photoId, ticket.kind, ticket.userId);
  if (!source) throw new MediaDownloadError(404);
  let response: globalThis.Response;
  try { response = await fetch(validateDownloadSource(source), { redirect: "error", signal, headers: { Accept: "image/*" } }); }
  catch (error) { if (error instanceof MediaDownloadError) throw error; throw new MediaDownloadError(502, "Não foi possível obter a imagem."); }
  const mime = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
  const length = Number(response.headers.get("content-length") ?? 0);
  if (!response.ok || !response.body || !extensions[mime] || length > MAX_DOWNLOAD_BYTES) {
    await response.body?.cancel();
    throw new MediaDownloadError(502, "A imagem não está disponível para download.");
  }
  return { response, mime, filename: `${ticket.kind}-love-jt-${ticket.photoId.slice(0, 8)}.${extensions[mime]}` };
}
