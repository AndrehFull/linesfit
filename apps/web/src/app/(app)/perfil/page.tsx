import type { Metadata } from 'next';
import { PerfilScreen } from '@/screens/perfil';

export const metadata: Metadata = { title: 'Perfil' };
export default function Page() {
  return <PerfilScreen />;
}
