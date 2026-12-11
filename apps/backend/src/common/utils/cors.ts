const DEV_DEFAULT_CORS_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:5173',
];

export function getAllowedCorsOrigins(): string[] {
  const raw = process.env.CORS_ORIGINS?.trim();
  if (raw) {
    return raw
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);
  }

  // Never allow permissive default origins in production when CORS_ORIGINS is omitted
  if (process.env.NODE_ENV === 'production') {
    return [];
  }

  return [...DEV_DEFAULT_CORS_ORIGINS];
}

export function isAllowedCorsOrigin(origin: string | undefined): boolean {
  // Non-browser clients (e.g. native services or backend test harnesses) omit Origin
  if (!origin) {
    return true;
  }
  const normalized = origin.trim();
  return getAllowedCorsOrigins().includes(normalized);
}
