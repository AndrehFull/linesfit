import type { Metadata } from 'next';
import { PlanoScreen } from '@/screens/plano';

export const metadata: Metadata = { title: 'Plano' };
export default function Page() {
  return <PlanoScreen />;
}
