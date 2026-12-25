import Link from 'next/link';
import { AppShell } from '@/components/app-shell';

const trend = 'M2 42 C30 40 42 30 70 32 S112 22 142 25 S184 10 218 14 S252 8 286 6';

export default function Home() {
  return <AppShell><svg className="progress-line" viewBox="0 0 288 48" role="img" aria-label="Tendência semanal em crescimento"><path d={trend} /></svg><section className="intro"><p className="eyebrow">SÁBADO · 18 JUL</p><h1>Hoje</h1><p>Seu plano está ativo há 3 semanas.</p></section><section className="group feature-group"><div><p className="eyebrow">TREINO B · 52 MIN</p><h2>Costas e bíceps</h2><p>5 exercícios · foco em largura de costas</p></div><Link className="primary button-link" href="/treino">Começar treino</Link></section><section className="content-section"><div className="section-title"><div><p className="eyebrow">ALIMENTAÇÃO</p><h2>1.340 de 2.180 kcal</h2></div><Link className="text-link" href="/dieta">Ver dieta</Link></div><div className="macro-track"><span style={{ width: '61%' }} /></div><div className="macros"><span><strong>92 g</strong> proteína</span><span><strong>138 g</strong> carboidrato</span><span><strong>46 g</strong> gordura</span></div></section><section className="callout"><div><p className="eyebrow">AJUSTAR O PLANO</p><h3>Algo não encaixou na rotina?</h3><p>Peça uma troca de exercício, alimento ou horário sem refazer tudo.</p></div><Link className="secondary button-link" href="/conversa">Conversar com a IA</Link></section></AppShell>;
}
