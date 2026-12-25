export function isAndroidApp(): boolean {
  return true;
}

if (typeof document !== 'undefined') {
  document.documentElement.dataset.platform = 'android';
}
