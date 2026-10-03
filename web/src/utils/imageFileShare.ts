export function canShareFile(file: File) {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  if (typeof navigator.canShare !== 'function') return true;
  return navigator.canShare({ files: [file] });
}

function shareErrorName(reason: unknown) {
  if (!reason || typeof reason !== 'object') return '';
  const name = (reason as { name?: unknown }).name;
  return typeof name === 'string' ? name : '';
}

export function isCanceledShare(reason: unknown) {
  return shareErrorName(reason) === 'AbortError';
}

export function isUnsupportedShare(reason: unknown) {
  return reason instanceof TypeError
    || shareErrorName(reason) === 'NotSupportedError'
    || shareErrorName(reason) === 'DataError';
}

export function shareImageFile(file: File) {
  const shareData: ShareData = { files: [file] };
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  // Preserve the existing file-only payload on iOS.
  if (!ios) {
    shareData.title = 'Nossa memória no Love JT';
    shareData.text = 'Um momento nosso, guardado no Love JT 💙';
  }
  return navigator.share(shareData);
}
