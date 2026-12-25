import { AuthGate } from '@/components/shell/AuthGate';
import { AppShell } from '@/components/shell/AppShell';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGate mode="onboarded">
      <AppShell>{children}</AppShell>
    </AuthGate>
  );
}
