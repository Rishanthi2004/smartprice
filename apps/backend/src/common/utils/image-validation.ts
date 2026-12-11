import { BadRequestException } from '@nestjs/common';

/**
 * Validates and normalizes an optional HTTP(S), relative `/`, or base64 image data URI.
 */
export function normalizeOptionalImageSource(
  rawValue: string | null | undefined,
  errorCode: string,
  fieldLabel: string,
): string | null | undefined {
  if (rawValue === undefined) return undefined;
  const trimmed = rawValue?.trim() || null;
  if (!trimmed) return null;

  const isValid =
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith('/') ||
    /^data:image\/(png|jpe?g|webp|svg\+xml);base64,/i.test(trimmed);

  if (!isValid) {
    throw new BadRequestException({
      error_code: errorCode,
      message: `${fieldLabel} must be an HTTP(S) URL or a valid PNG/JPG/WebP/SVG image data URI`,
    });
  }

  return trimmed;
}
