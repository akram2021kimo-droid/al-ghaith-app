export interface SallaTestConfig {
  accessToken: string;
  proxyUrl: string;
}

export interface SallaTestProduct {
  name: string;
  priceDisplay: string;
}

export type SallaTestErrorKind = 'token' | 'cors' | 'proxy' | 'network' | 'unknown';

export type SallaTestResult =
  | {
      ok: true;
      products: SallaTestProduct[];
      totalInStore: number | null;
      usedProxy: boolean;
    }
  | {
      ok: false;
      errorKind: SallaTestErrorKind;
      message: string;
      details?: string;
    };

const SALLA_TEST_CONFIG_KEY = 'alghaith_salla_test_config_v1';
const SALLA_PRODUCTS_API_URL = 'https://api.salla.dev/admin/v2/products?per_page=25';

export function readSallaTestConfig(): SallaTestConfig {
  if (typeof window === 'undefined') {
    return { accessToken: '', proxyUrl: '' };
  }
  try {
    const raw = localStorage.getItem(SALLA_TEST_CONFIG_KEY);
    if (!raw) return { accessToken: '', proxyUrl: '' };
    const parsed = JSON.parse(raw) as Partial<SallaTestConfig>;
    return {
      accessToken: typeof parsed.accessToken === 'string' ? parsed.accessToken : '',
      proxyUrl: typeof parsed.proxyUrl === 'string' ? parsed.proxyUrl : '',
    };
  } catch {
    return { accessToken: '', proxyUrl: '' };
  }
}

export function saveSallaTestConfig(config: SallaTestConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      SALLA_TEST_CONFIG_KEY,
      JSON.stringify({
        accessToken: config.accessToken.trim(),
        proxyUrl: config.proxyUrl.trim(),
      })
    );
  } catch {
    // Ignore localStorage quota/availability errors
  }
}

export function buildSallaProxyUrl(proxyBase: string, targetUrl: string): string {
  const trimmed = proxyBase.trim();
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('INVALID_PROXY_PROTOCOL');
  }

  if (trimmed.includes('{url}')) {
    return trimmed.replace(/\{url\}/g, encodeURIComponent(targetUrl));
  }
  if (trimmed.endsWith('=') || trimmed.endsWith('?')) {
    return `${trimmed}${encodeURIComponent(targetUrl)}`;
  }
  if (trimmed.endsWith('https://') || trimmed.endsWith('http://')) {
    return `${trimmed}${targetUrl.replace(/^https?:\/\//, '')}`;
  }
  if (trimmed.includes('?')) {
    return `${trimmed}&url=${encodeURIComponent(targetUrl)}`;
  }
  const separator = trimmed.endsWith('/') ? '?url=' : '/?url=';
  return `${trimmed}${separator}${encodeURIComponent(targetUrl)}`;
}

function extractProductPrice(rawProduct: Record<string, unknown>): string {
  const candidate = rawProduct.price ?? rawProduct.regular_price ?? rawProduct.sale_price;

  if (typeof candidate === 'number' && Number.isFinite(candidate)) {
    return String(candidate);
  }
  if (typeof candidate === 'string' && candidate.trim()) {
    return candidate.trim();
  }
  if (candidate && typeof candidate === 'object') {
    const obj = candidate as Record<string, unknown>;
    const amount = obj.amount ?? obj.value ?? obj.price;
    const currency = typeof obj.currency === 'string' ? obj.currency.trim() : '';
    if (typeof amount === 'number' && Number.isFinite(amount)) {
      return currency ? `${amount} ${currency}` : String(amount);
    }
    if (typeof amount === 'string' && amount.trim()) {
      return currency ? `${amount.trim()} ${currency}` : amount.trim();
    }
  }
  return 'غير محدد';
}

function extractProductsNameAndPrice(payload: unknown): {
  products: SallaTestProduct[];
  totalInStore: number | null;
} {
  let rawList: unknown[] = [];
  let totalInStore: number | null = null;

  if (Array.isArray(payload)) {
    rawList = payload;
  } else if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.data)) {
      rawList = obj.data;
    }
    if (obj.pagination && typeof obj.pagination === 'object') {
      const pag = obj.pagination as Record<string, unknown>;
      if (typeof pag.total === 'number' && Number.isFinite(pag.total)) {
        totalInStore = pag.total;
      }
    }
  }

  const products: SallaTestProduct[] = rawList
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const rawName = typeof item.name === 'string' ? item.name.trim() : '';
      return {
        name: rawName || 'منتج بدون اسم',
        priceDisplay: extractProductPrice(item),
      };
    });

  return { products, totalInStore };
}

function extractServerErrorMessage(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return '';
  const obj = payload as Record<string, unknown>;
  if (typeof obj.message === 'string' && obj.message.trim()) {
    return obj.message.trim();
  }
  if (obj.error && typeof obj.error === 'object') {
    const errObj = obj.error as Record<string, unknown>;
    if (typeof errObj.message === 'string' && errObj.message.trim()) {
      return errObj.message.trim();
    }
  }
  return '';
}

async function fetchWithTimeout(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 12000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function testSallaProductsConnection(
  accessToken: string,
  proxyUrl = ''
): Promise<SallaTestResult> {
  const cleanToken = accessToken.trim().replace(/^Bearer\s+/i, '');
  const cleanProxy = proxyUrl.trim();

  if (!cleanToken) {
    return {
      ok: false,
      errorKind: 'token',
      message: 'يرجى إدخال رمز الوصول الخاص بمتجر سلة (Salla Access Token) أولاً.',
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      errorKind: 'network',
      message: 'لا يوجد اتصال بالإنترنت حالياً. يرجى الاتصال بالإنترنت لإجراء الاختبار.',
    };
  }

  let requestUrl = SALLA_PRODUCTS_API_URL;
  const usingProxy = cleanProxy.length > 0;

  if (usingProxy) {
    try {
      requestUrl = buildSallaProxyUrl(cleanProxy, SALLA_PRODUCTS_API_URL);
    } catch {
      return {
        ok: false,
        errorKind: 'proxy',
        message: 'رابط الوسيط (Proxy) غير صالح. تأكد من إدخال رابط يبدأ بـ https:// أو http://.',
      };
    }
  }

  let response: Response;
  try {
    response = await fetchWithTimeout(requestUrl, {
      Authorization: `Bearer ${cleanToken}`,
      Accept: 'application/json',
    });
  } catch (err) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return {
        ok: false,
        errorKind: 'network',
        message: 'انقطع الاتصال بالإنترنت أثناء محاولة الاتصال بواجهة سلة.',
      };
    }

    const isTimeout = err instanceof DOMException && err.name === 'AbortError';
    if (isTimeout) {
      return {
        ok: false,
        errorKind: usingProxy ? 'proxy' : 'network',
        message: usingProxy
          ? 'انتهت مهلة الاتصال بالوسيط (Proxy). تأكد من أن خادم الـ Proxy يعمل ويستجيب بسرعة.'
          : 'انتهت مهلة الاتصال بخادم سلة. تحقق من استقرار الإنترنت لديك.',
      };
    }

    if (usingProxy) {
      return {
        ok: false,
        errorKind: 'proxy',
        message:
          'تعذر الاتصال برابط الوسيط (Proxy)، أو أن خادم الـ Proxy نفسه يرفض طلبات المتصفح (CORS).',
        details: err instanceof Error ? err.message : undefined,
      };
    }

    return {
      ok: false,
      errorKind: 'cors',
      message:
        'تم حظر الطلب المباشر من المتصفح بسبب سياسة الحماية (CORS) في واجهة سلة. يرجى إدخال رابط وسيط (Proxy) لتمرير الطلب.',
      details: err instanceof Error ? err.message : undefined,
    };
  }

  let rawText = '';
  try {
    rawText = await response.text();
  } catch {
    return {
      ok: false,
      errorKind: usingProxy ? 'proxy' : 'network',
      message: 'تعذر قراءة استجابة الخادم.',
    };
  }

  let parsedJson: unknown = null;
  if (rawText.trim()) {
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      parsedJson = null;
    }
  }

  const serverMessage = extractServerErrorMessage(parsedJson);

  if (response.status === 401 || response.status === 403) {
    if (usingProxy && parsedJson === null && response.status === 403) {
      return {
        ok: false,
        errorKind: 'proxy',
        message: 'رفض خادم الوسيط (Proxy) الطلب (خطأ 403). تحقق من إعدادات صلاحيات الـ Proxy.',
      };
    }
    return {
      ok: false,
      errorKind: 'token',
      message:
        'رمز الوصول (Access Token) غير صحيح أو منتهي الصلاحية أو لا يملك صلاحية قراءة المنتجات.',
      details: serverMessage || `HTTP ${response.status}`,
    };
  }

  if (!response.ok) {
    if (usingProxy && [400, 404, 502, 503, 504].includes(response.status) && parsedJson === null) {
      return {
        ok: false,
        errorKind: 'proxy',
        message: `فشل رابط الوسيط (Proxy) في جلب البيانات من سلة (رمز الحالة ${response.status}). تأكد من صحة رابط الـ Proxy.`,
      };
    }
    return {
      ok: false,
      errorKind: usingProxy && !serverMessage ? 'proxy' : 'unknown',
      message: serverMessage
        ? `رفضت واجهة سلة الطلب: ${serverMessage}`
        : `تعذر جلب المنتجات من سلة (رمز الحالة ${response.status}).`,
      details: `HTTP ${response.status}`,
    };
  }

  if (!parsedJson || typeof parsedJson !== 'object') {
    return {
      ok: false,
      errorKind: usingProxy ? 'proxy' : 'unknown',
      message: usingProxy
        ? 'أعاد رابط الوسيط (Proxy) استجابة غير متوقعة (ليست JSON). تأكد من استخدام Proxy يدعم واجهات JSON وترويسة Authorization.'
        : 'أعادت واجهة سلة استجابة غير صالحة.',
    };
  }

  const { products, totalInStore } = extractProductsNameAndPrice(parsedJson);
  return {
    ok: true,
    products,
    totalInStore,
    usedProxy: usingProxy,
  };
}
