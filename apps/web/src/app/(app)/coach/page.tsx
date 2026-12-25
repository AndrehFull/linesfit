import type { Metadata } from 'next';
import { CoachScreen } from '@/screens/coach';

export const metadata: Metadata = { title: 'Coach' };
export default function Page() {
  return <CoachScreen />;
}
