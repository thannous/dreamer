import ResetPasswordRoute from '@/shared/auth/ui/ResetPasswordRoute';

export default function LucidResetPasswordRoute() {
  return <ResetPasswordRoute continueDestination="/lucid" signInDestination="/lucid/account" />;
}
