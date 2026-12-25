import type { Metadata } from 'next';
import { AuthGate } from '@/components/shell/AuthGate';
import { OnboardingScreen } from '@/screens/onboarding';

export const metadata: Metadata = { title: 'Configurar' };
export default function Page() {
  return (
    <AuthGate mode="authed">
      <OnboardingScreen />
    </AuthGate>
  );
}
