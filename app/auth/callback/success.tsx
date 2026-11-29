import AuthCallbackScreen from '@/shared/auth/ui/AuthCallbackScreen';
import { DreamerArtworkWindow } from '@/shared/ui/DreamerBackground';

export default function DreamerAuthCallback() {
  return <AuthCallbackScreen destination="/recording" background={<DreamerArtworkWindow scene="reverie" />} deferToReturnIntent />;
}
