export interface CurrencyOption {
  code: string;
  name: string;
  symbol: string;
}

export const CURRENCY_OPTIONS: CurrencyOption[] = [
  { code: 'NONE', name: 'بدون رمز (أرقام فقط)', symbol: '' },
  { code: 'SAR', name: 'ريال سعودي', symbol: 'ر.س' },
  { code: 'YER', name: 'ريال يمني', symbol: 'ر.ي' },
  { code: 'USD', name: 'دولار أمريكي', symbol: '$' },
  { code: 'AED', name: 'درهم إماراتي', symbol: 'د.إ' },
  { code: 'KWD', name: 'دينار كويتي', symbol: 'د.ك' },
  { code: 'OMR', name: 'ريال عماني', symbol: 'ر.ع' },
  { code: 'QAR', name: 'ريال قطري', symbol: 'ر.ق' },
  { code: 'BHD', name: 'دينار بحريني', symbol: 'د.ب' },
  { code: 'EGP', name: 'جنيه مصري', symbol: 'ج.م' },
];

export const CURRENCY_STORAGE_KEY = 'alghaith_currency_v1';
export const THEME_STORAGE_KEY = 'alghaith_theme_v1';

let activeCurrencyCode: string = getSavedCurrencyCode();

export function getSavedCurrencyCode(): string {
  if (typeof window === 'undefined') return 'NONE';
  try {
    const saved = localStorage.getItem(CURRENCY_STORAGE_KEY);
    if (saved && CURRENCY_OPTIONS.some((c) => c.code === saved)) {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'NONE';
}

export function setSavedCurrencyCode(code: string): string {
  const valid = CURRENCY_OPTIONS.some((c) => c.code === code) ? code : 'NONE';
  activeCurrencyCode = valid;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(CURRENCY_STORAGE_KEY, valid);
    } catch {
      // ignore storage errors
    }
  }
  return valid;
}

export function getActiveCurrencyOption(): CurrencyOption {
  return CURRENCY_OPTIONS.find((c) => c.code === activeCurrencyCode) || CURRENCY_OPTIONS[0];
}

export function getSavedDarkMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
  } catch {
    return false;
  }
}

export function applyDarkMode(enabled: boolean): void {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', enabled);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', enabled ? '#0f172a' : '#0f766e');
    }
  }
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, enabled ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }
}
