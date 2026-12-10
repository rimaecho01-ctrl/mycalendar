import type { CSSProperties } from 'react';

export const OWNER_PALETTE_SIZE = 8;
export const MINE_COLOR = 'var(--color-mine)';

export function ownerColorIndex(ownerId: number): number {
  if (!Number.isInteger(ownerId)) return 0;
  return (((ownerId - 1) % OWNER_PALETTE_SIZE) + OWNER_PALETTE_SIZE) % OWNER_PALETTE_SIZE;
}

export function ownerColor(ownerId: number): string {
  return `var(--owner-${ownerColorIndex(ownerId) + 1})`;
}

export type OwnerColorStyle = CSSProperties & { '--owner': string };

export function ownerColorStyle(ownerId: number): OwnerColorStyle {
  return { '--owner': ownerColor(ownerId) } as OwnerColorStyle;
}
