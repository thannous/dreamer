import { PaywallScreen } from '@/apps/dreamer/features/paywall/PaywallScreen';
import { useAuth } from '@/shared/auth/AuthContext';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';

// `/paywall` is the paywall's path: the route stays here and the screen lives in its feature.
const PaywallWithHeader = withHeaderScroll(PaywallScreen);

export default function SessionPaywall() {
  const { user, sessionGeneration } = useAuth();
  return <PaywallWithHeader key={`${sessionGeneration}:${user?.id ?? ''}`} />;
}
