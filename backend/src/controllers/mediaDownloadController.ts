import type { NextFunction, Request, Response } from "express";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { AuthenticatedRequest } from "../middleware/auth";
import { createDownloadTicket, fetchDownload, MAX_DOWNLOAD_BYTES, MediaDownloadError } from "../services/mediaDownloadService";

function handleError(error: unknown, res: Response, next: NextFunction) {
  if (res.headersSent || res.destroyed) { res.destroy(); return; }
  if (error instanceof MediaDownloadError) res.status(error.status).json({ error: error.message });
  else next(error);
}
export async function prepareDownload(req: AuthenticatedRequest<{}, unknown, { photoId?: unknown; kind?: unknown }>, res: Response, next: NextFunction) {
  try {
    res.setHeader("Cache-Control", "private, no-store");
    res.json({ data: await createDownloadTicket(req.body.photoId, req.body.kind, req.user?.id ?? "") });
  } catch (error) { handleError(error, res, next); }
}
export async function downloadMedia(req: Request<{ ticket: string }>, res: Response, next: NextFunction) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  timer.unref();
  const abort = () => controller.abort();
  res.on("close", abort);
  try {
    const { response, mime, filename } = await fetchDownload(req.params.ticket, controller.signal);
    res.setHeader("Content-Type", mime);
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    let bytes = 0;
    const limit = new Transform({ transform(chunk: Buffer, _encoding, done) {
      bytes += chunk.length;
      done(bytes > MAX_DOWNLOAD_BYTES ? new Error("Image limit exceeded") : null, chunk);
    } });
    await pipeline(Readable.fromWeb(response.body! as Parameters<typeof Readable.fromWeb>[0]), limit, res);
  } catch (error) { handleError(error, res, next); }
  finally { clearTimeout(timer); res.off("close", abort); controller.abort(); }
}
