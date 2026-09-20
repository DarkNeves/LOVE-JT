export interface SafeErrorMetadata {
  name: string;
  code?: string;
  status?: number;
}

function safeLabel(value: unknown): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const normalized = String(value)
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, "")
    .slice(0, 80);
  return normalized || undefined;
}

function safeStatus(value: unknown): number | undefined {
  const status = Number(value);
  return Number.isInteger(status) && status >= 100 && status <= 599 ? status : undefined;
}

export function safeErrorMetadata(error: unknown): SafeErrorMetadata {
  const value = typeof error === "object" && error !== null
    ? error as Record<string, unknown>
    : {};
  const response = typeof value.response === "object" && value.response !== null
    ? value.response as Record<string, unknown>
    : {};
  const name = safeLabel(error instanceof Error ? error.name : value.name) ?? "UnknownError";
  const code = safeLabel(value.code);
  const status = safeStatus(value.status ?? value.statusCode ?? response.status);

  return {
    name,
    ...(code && { code }),
    ...(status !== undefined && { status }),
  };
}
