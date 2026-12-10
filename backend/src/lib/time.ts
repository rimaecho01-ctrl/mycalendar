export type KstLocal = { date: string; time: string };

const KST_OFFSET_MS = 9 * 60 * 60 * 1000; // KST는 서머타임 없는 고정 +9h

function kstIsoUtc(instant: Date): string {
  return new Date(instant.getTime() + KST_OFFSET_MS).toISOString();
}

export function toKstIso(instant: Date): string {
  return `${kstIsoUtc(instant).slice(0, 19)}+09:00`;
}

export function toKstLocal(instant: Date): KstLocal {
  const s = kstIsoUtc(instant);
  return { date: s.slice(0, 10), time: s.slice(11, 16) };
}

export function nowKst(): KstLocal {
  return toKstLocal(new Date());
}
