export interface JourneyContext {
  product: string;
  locale: string;
  featureSheets: boolean;
}

export interface JourneyPass {
  revision: string;
}

export interface JourneyDecision {
  exclude: Record<string, string>;
  relevance?: Record<string, number>;
  note?: string;
}

export function journeyContext(env: Record<string, string | undefined>): JourneyContext;
export function passLookup(root: string, context: JourneyContext, env?: Record<string, string | undefined>):
  ((test: { id: string, file: string }) => JourneyPass | null) | null;
export function withoutPassed<Decision extends JourneyDecision>(
  decision: Decision,
  tests: readonly { id: string, file: string }[],
  lookup: (test: { id: string, file: string }) => JourneyPass | null,
): Decision;
