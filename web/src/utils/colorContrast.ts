export function normalizeHexColor(value: string | null | undefined) {
  if (!value || !/^#[0-9a-f]{6}$/i.test(value)) return null;
  return value.toUpperCase();
}

function relativeLuminance(hexColor: string) {
  const channel = (offset: number) => {
    const normalized = Number.parseInt(hexColor.slice(offset, offset + 2), 16) / 255;
    return normalized <= 0.04045
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  };

  return channel(1) * 0.2126 + channel(3) * 0.7152 + channel(5) * 0.0722;
}

export function readableForegroundFor(background: string) {
  const normalized = normalizeHexColor(background);
  if (!normalized) return '#171114';
  const luminance = relativeLuminance(normalized);
  const whiteContrast = 1.05 / (luminance + 0.05);
  const darkLuminance = relativeLuminance('#171114');
  const darkContrast = (luminance + 0.05) / (darkLuminance + 0.05);
  return whiteContrast >= darkContrast ? '#FFFFFF' : '#171114';
}
