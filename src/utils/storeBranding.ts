export interface StoreBranding {
  storeName: string;
  storeLogoDataUrl: string;
}

const STORE_BRANDING_STORAGE_KEY = 'alghaith_store_branding_v1';

export function getStoreBranding(): StoreBranding {
  if (typeof window === 'undefined') {
    return { storeName: '', storeLogoDataUrl: '' };
  }
  try {
    const raw = localStorage.getItem(STORE_BRANDING_STORAGE_KEY);
    if (!raw) {
      return { storeName: '', storeLogoDataUrl: '' };
    }
    const parsed = JSON.parse(raw) as Partial<StoreBranding>;
    const storeName = typeof parsed.storeName === 'string' ? parsed.storeName : '';
    const rawLogo =
      typeof parsed.storeLogoDataUrl === 'string' ? parsed.storeLogoDataUrl : '';
    const storeLogoDataUrl = rawLogo.startsWith('data:image/') ? rawLogo : '';
    return { storeName, storeLogoDataUrl };
  } catch {
    return { storeName: '', storeLogoDataUrl: '' };
  }
}

export function saveStoreBranding(next: Partial<StoreBranding>): StoreBranding {
  const current = getStoreBranding();
  const updated: StoreBranding = {
    storeName:
      typeof next.storeName === 'string' ? next.storeName.trim() : current.storeName,
    storeLogoDataUrl:
      typeof next.storeLogoDataUrl === 'string'
        ? next.storeLogoDataUrl.startsWith('data:image/')
          ? next.storeLogoDataUrl
          : ''
        : current.storeLogoDataUrl,
  };

  if (typeof window !== 'undefined') {
    localStorage.setItem(STORE_BRANDING_STORAGE_KEY, JSON.stringify(updated));
  }
  return updated;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Invalid image file'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

/**
 * Compresses and resizes a selected logo image so it reliably fits in localStorage
 * for offline persistence while staying sharp in the UI and exported PDF headers.
 */
export async function resizeLogoImageToDataUrl(
  file: File,
  maxDimension = 280
): Promise<string> {
  const rawDataUrl = await readFileAsDataUrl(file);
  if (!rawDataUrl.startsWith('data:image/')) {
    throw new Error('Unsupported file format');
  }

  // Keep small SVG logos directly if under 150 KB
  if (file.type === 'image/svg+xml' && rawDataUrl.length < 150_000) {
    return rawDataUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const naturalW = img.naturalWidth || img.width || maxDimension;
        const naturalH = img.naturalHeight || img.height || maxDimension;
        const scale = Math.min(1, maxDimension / Math.max(naturalW, naturalH));
        const targetW = Math.max(1, Math.round(naturalW * scale));
        const targetH = Math.max(1, Math.round(naturalH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }

        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        // Prefer PNG to preserve transparent backgrounds; fallback to JPEG if too large
        const pngUrl = canvas.toDataURL('image/png');
        if (pngUrl.length <= 260_000) {
          resolve(pngUrl);
          return;
        }
        const jpegUrl = canvas.toDataURL('image/jpeg', 0.85);
        resolve(jpegUrl);
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}
