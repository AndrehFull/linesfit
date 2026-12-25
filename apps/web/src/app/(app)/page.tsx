import type { Metadata } from 'next';
import { HojeScreen } from '@/screens/hoje';

export const metadata: Metadata = { title: 'Hoje' };
export default function Page() {
  return <HojeScreen />;
}
