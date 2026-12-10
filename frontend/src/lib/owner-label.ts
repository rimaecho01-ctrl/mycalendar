export interface OwnerIdentity {
  displayName: string;
  email: string;
}

export function findDuplicateNames(owners: readonly { displayName: string }[]): Set<string> {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const { displayName } of owners) {
    if (seen.has(displayName)) dup.add(displayName);
    seen.add(displayName);
  }
  return dup;
}

export function ownerLabel(owner: OwnerIdentity, duplicated: boolean): string {
  if (!duplicated) return owner.displayName;
  return `${owner.displayName} (${owner.email.split('@')[0]}@…)`;
}
