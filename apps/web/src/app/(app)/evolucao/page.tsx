import type { Metadata } from 'next';
import { EvolucaoScreen } from '@/screens/evolucao';

export const metadata: Metadata = { title: 'Evolução' };
export default function Page() {
  return <EvolucaoScreen />;
}
