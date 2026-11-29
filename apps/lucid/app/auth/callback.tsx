import AuthCallbackScreen from '@/components/auth/AuthCallbackScreen';
import { AtmosphericBackground } from '@/shared/ui/AtmosphericBackground';

export default function LucidAuthCallback() { return <AuthCallbackScreen destination="/lucid" background={<AtmosphericBackground />} deferToReturnIntent={false} />; }
