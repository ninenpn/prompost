// Transaction slips live in a private bucket. What is stored on the row is the address the file was
// given at upload; it no longer opens by itself, so the app always goes through /api/slips.
const MARK = "/slips/";

export function slipPath(stored: string | null | undefined): string | null {
  if (!stored) return null;
  const i = stored.lastIndexOf(MARK);
  if (i < 0) return null;
  const path = stored.slice(i + MARK.length).split(/[?#]/)[0];
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(path) ? path : null;
}

export const slipLink = (transactionId: string) => `/api/slips?id=${transactionId}`;
