import { AuthGate } from '@/components/shell/AuthGate';
import { BrandMark } from '@/components/ui/Icon';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGate mode="guest">
      <main className="auth">
        <div className="auth__brand reveal">
          <BrandMark size={52} />
          <div>
            <p className="auth__name">LinesFit</p>
            <p className="small muted">Treino, dieta e acompanhamento</p>
          </div>
        </div>
        {children}
      </main>
    </AuthGate>
  );
}
