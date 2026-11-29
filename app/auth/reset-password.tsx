import ResetPasswordRoute from '@/shared/auth/ui/ResetPasswordRoute';

export default function DreamerResetPasswordRoute() {
  return <ResetPasswordRoute continueDestination="/recording" signInDestination="/settings" />;
}
