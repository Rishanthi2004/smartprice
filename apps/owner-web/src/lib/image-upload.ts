export interface ImageUploadOptions {
  maxInputBytes: number;
  maxDimension: number;
  maxDataUriLength: number;
  maxSvgLength: number;
  preferJpeg: boolean;
  fieldLabel: string;
  onSuccess: (dataUri: string) => void;
  onError: (message: string) => void;
}

const ALLOWED_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/svg+xml',
]);

/**
 * Validates, resizes, and compresses a browser-selected image file into a
 * persistent base64 data URI suitable for backend storage and offline TV sync.
 */
export function processUploadedImageFile(
  file: File,
  options: ImageUploadOptions,
): void {
  if (file.type && !ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) {
    options.onError(
      `${options.fieldLabel} must be a PNG, JPG, WebP, or SVG image file.`,
    );
    return;
  }

  if (file.size > options.maxInputBytes) {
    const maxMb = (options.maxInputBytes / (1024 * 1024)).toFixed(0);
    options.onError(`${options.fieldLabel} must be ${maxMb} MB or smaller.`);
    return;
  }

  const reader = new FileReader();
  reader.onload = () => {
    const result = typeof reader.result === 'string' ? reader.result : '';
    if (!result) return;

    if (file.type === 'image/svg+xml') {
      if (result.length > options.maxSvgLength) {
        options.onError(
          `${options.fieldLabel} SVG is too large. Please use a smaller file or URL.`,
        );
        return;
      }
      options.onSuccess(result);
      return;
    }

    const img = new window.Image();
    img.onload = () => {
      const scale = Math.min(
        1,
        options.maxDimension / Math.max(img.width || 1, img.height || 1),
      );
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, width, height);

      const primaryMime = options.preferJpeg ? 'image/jpeg' : 'image/png';
      let encoded = canvas.toDataURL(primaryMime, options.preferJpeg ? 0.84 : 0.85);
      if (encoded.length > options.maxDataUriLength) {
        encoded = canvas.toDataURL('image/jpeg', 0.72);
      }
      if (encoded.length > options.maxDataUriLength) {
        encoded = canvas.toDataURL('image/jpeg', 0.56);
      }
      if (encoded.length > options.maxDataUriLength) {
        options.onError(
          `${options.fieldLabel} is still too large after compression. Please use a smaller image.`,
        );
        return;
      }
      options.onSuccess(encoded);
    };
    img.onerror = () => {
      options.onError(`Unable to read the selected ${options.fieldLabel.toLowerCase()}.`);
    };
    img.src = result;
  };
  reader.readAsDataURL(file);
}
