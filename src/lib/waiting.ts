// "Sent on … · waiting N days" on the review page's follow-up lists.
const bangkokDay = (iso: string | Date) => Math.floor((new Date(iso).getTime() + 7 * 3600_000) / 86_400_000);

// calendar days in Thailand since that moment (0 = today)
export const daysSince = (iso: string, now: Date = new Date()) => Math.max(0, bangkokDay(now) - bangkokDay(iso));

// amber from 3 days, red from 7
export const waitLevel = (days: number): "ok" | "slow" | "late" => (days >= 7 ? "late" : days >= 3 ? "slow" : "ok");
