import AuthCallbackScreen from '@/shared/auth/ui/AuthCallbackScreen';
import { AtmosphericBackground } from '@/shared/ui/AtmosphericBackground';

export default function LucidAuthCallback() { return <AuthCallbackScreen destination="/lucid" background={<AtmosphericBackground />} deferToReturnIntent={false} />; }
