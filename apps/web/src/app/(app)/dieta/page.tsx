import type { Metadata } from 'next';
import { DietaScreen } from '@/screens/dieta';

export const metadata: Metadata = { title: 'Dieta' };
export default function Page() {
  return <DietaScreen />;
}
