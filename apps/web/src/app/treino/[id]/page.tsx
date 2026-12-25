import type { Metadata } from 'next';
import { AuthGate } from '@/components/shell/AuthGate';
import { TreinoScreen } from '@/screens/treino';

export const metadata: Metadata = { title: 'Treino' };
export default function Page() {
  return (
    <AuthGate mode="onboarded">
      <TreinoScreen />
    </AuthGate>
  );
}
