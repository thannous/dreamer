import type { OnboardingScope, ResolvedRecordingEntryIntent } from './state';

export type DoorAssociation = 'start' | 'home';

// The choice belongs to the current reading only. Unlike a recording intent it
// must never be serialized, inherited by a new account or put in a route.
export function createDoorQuestion(scope: OnboardingScope) {
  let pending: { entryId: string; association: DoorAssociation } | undefined;
  return {
    carryTo(entryId: string, association: DoorAssociation) {
      pending = { entryId, association };
    },
    take(owner: OnboardingScope, entry: ResolvedRecordingEntryIntent) {
      const question = pending;
      pending = undefined;
      if (owner !== scope || entry.source !== 'onboarding' || entry.entryId !== question?.entryId) return undefined;
      return question.association;
    },
  };
}
