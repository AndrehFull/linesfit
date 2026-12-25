import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { CoachProposal, PlanExercise } from '@linesfit/contracts';
import { CheckInCard } from '@/components/checkin/CheckInCard';
import { SetLogger } from '@/components/workout/SetLogger';
import { ProposalCard, describePayload } from '@/components/coach/ProposalCard';
import { Markdown } from '@/lib/markdown';
import { ApiError } from '@/lib/api/errors';

describe('CheckInCard', () => {
  it('exige sono, energia e dor muscular e envia em poucos toques', async () => {
    const onSubmit = vi.fn(async () => {});
    render(<CheckInCard onSubmit={onSubmit} />);
    const send = screen.getByRole('button', { name: /enviar check-in/i });
    expect((send as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getAllByRole('radio', { name: /^4 de 5/ })[0]!); // sono
    fireEvent.click(screen.getAllByRole('radio', { name: /^3 de 5/ })[1]!); // energia
    expect((send as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getAllByRole('radio', { name: /^2 de 5/ })[2]!); // dor muscular
    expect((send as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(send);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({ sleepQuality: 4, energy: 3, soreness: 2, stress: 3, painLocations: [], notes: '' });
  });

  it('com dor relatada, exige escolher o local', async () => {
    const onSubmit = vi.fn(async () => {});
    render(<CheckInCard onSubmit={onSubmit} />);
    fireEvent.click(screen.getAllByRole('radio', { name: /^2 de 5/ })[0]!);
    fireEvent.click(screen.getAllByRole('radio', { name: /^2 de 5/ })[1]!);
    fireEvent.click(screen.getAllByRole('radio', { name: /^1 de 5/ })[2]!);
    fireEvent.click(screen.getByRole('button', { name: /sim, senti dor/i }));
    const send = screen.getByRole('button', { name: /enviar check-in/i });
    expect((send as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Ombro' }));
    expect((send as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(send);
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0]).toEqual([expect.objectContaining({ painLocations: ['shoulder'] })]);
  });

  it('mostra erro amigável quando o envio falha', async () => {
    const onSubmit = vi.fn(async () => { throw new ApiError({ status: 0, code: 'network_error', message: 'x' }); });
    render(<CheckInCard onSubmit={onSubmit} />);
    fireEvent.click(screen.getAllByRole('radio', { name: /^3 de 5/ })[0]!);
    fireEvent.click(screen.getAllByRole('radio', { name: /^3 de 5/ })[1]!);
    fireEvent.click(screen.getAllByRole('radio', { name: /^3 de 5/ })[2]!);
    fireEvent.click(screen.getByRole('button', { name: /enviar check-in/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/sem conexão/i);
  });
});

const exercise: PlanExercise = { exerciseId: 'bench_press', name: 'Supino reto com barra', sets: 4, repMin: 6, repMax: 10, restSeconds: 120 };

describe('SetLogger', () => {
  it('pré-preenche com a sugestão, ajusta com steppers e registra a série', async () => {
    const onLog = vi.fn(async () => {});
    render(<SetLogger exercise={exercise} setNumber={2} loadStep={2.5}
      suggestion={{ exerciseId: 'bench_press', loadKg: 60, repTarget: 8, reason: 'Mantenha', lastPerformance: '60 kg × 8 · 8 · 7' }}
      onLog={onLog} />);
    expect(screen.getByText(/série 2 de 4/i)).toBeTruthy();
    const load = screen.getByLabelText('Carga') as HTMLInputElement;
    const reps = screen.getByLabelText('Repetições') as HTMLInputElement;
    expect(load.value).toBe('60');
    expect(reps.value).toBe('8');
    fireEvent.click(screen.getByRole('button', { name: /aumentar carga em 2,5/i }));
    expect(load.value).toBe('62,5');
    fireEvent.click(screen.getByRole('button', { name: /diminuir repetições/i }));
    expect(reps.value).toBe('7');
    fireEvent.click(screen.getByRole('radio', { name: /^9/ }));
    fireEvent.click(screen.getByRole('button', { name: /concluir série/i }));
    await waitFor(() => expect(onLog).toHaveBeenCalledWith({ exerciseId: 'bench_press', setNumber: 2, loadKg: 62.5, repetitions: 7, rpe: 9 }));
  });

  it('aceita digitação com vírgula e envia carga nula em peso corporal', async () => {
    const onLog = vi.fn(async () => {});
    const { unmount } = render(<SetLogger exercise={exercise} setNumber={1} onLog={onLog} />);
    fireEvent.change(screen.getByLabelText('Carga'), { target: { value: '47,5' } });
    fireEvent.click(screen.getByRole('button', { name: /concluir série/i }));
    await waitFor(() => expect(onLog).toHaveBeenCalledWith(expect.objectContaining({ loadKg: 47.5, repetitions: 6, rpe: null })));
    unmount();
    const onLog2 = vi.fn(async () => {});
    render(<SetLogger exercise={{ ...exercise, exerciseId: 'push_up', name: 'Flexão' }} setNumber={1} bodyweight onLog={onLog2} />);
    expect(screen.queryByLabelText('Carga')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /concluir série/i }));
    await waitFor(() => expect(onLog2).toHaveBeenCalledWith(expect.objectContaining({ loadKg: null })));
  });
});

const proposal: CoachProposal = {
  id: '3f2504e0-4f89-41d3-9a0c-0305e82c3310', kind: 'swap_exercise', title: 'Trocar desenvolvimento por landmine press',
  rationale: 'Dor no ombro 2× em 14 dias.', evidence: ['Check-in 16/12: ombro', 'Check-in 21/12: ombro'],
  payload: { type: 'swap_exercise', dayKey: 'A', fromExerciseId: 'db_shoulder_press', toExerciseId: 'landmine_press' },
  status: 'pending', createdAt: '2026-12-22T11:00:00.000Z', decidedAt: null,
};

describe('ProposalCard', () => {
  it('mostra mudança, evidências e chama aceitar/recusar', async () => {
    const onAccept = vi.fn(async () => {});
    const onReject = vi.fn(async () => {});
    render(<ProposalCard proposal={proposal} onAccept={onAccept} onReject={onReject} names={{ db_shoulder_press: 'Desenvolvimento com halteres', landmine_press: 'Landmine press' }} />);
    expect(screen.getByText('Treino A: Desenvolvimento com halteres → Landmine press')).toBeTruthy();
    expect(screen.getByText('Check-in 21/12: ombro')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /aceitar/i }));
    await waitFor(() => expect(onAccept).toHaveBeenCalledWith(proposal.id));
    fireEvent.click(screen.getByRole('button', { name: /recusar/i }));
    await waitFor(() => expect(onReject).toHaveBeenCalledWith(proposal.id));
  });

  it('proposta decidida não tem ações e evidências podem recolher', () => {
    render(<ProposalCard proposal={{ ...proposal, status: 'accepted', decidedAt: '2026-12-23T10:00:00.000Z' }} onAccept={vi.fn()} onReject={vi.fn()} compact />);
    expect(screen.queryByRole('button', { name: /aceitar/i })).toBeNull();
    expect(screen.getByText('Aceita')).toBeTruthy();
    const toggle = screen.getByRole('button', { name: /evidências/i });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(screen.getByText('Check-in 16/12: ombro')).toBeTruthy();
  });

  it('descreve payloads', () => {
    expect(describePayload({ type: 'deload' })).toMatch(/−40%/);
    expect(describePayload({ type: 'nutrition_target', energyKcal: 2800, proteinGrams: 160 })).toBe('Meta: 2.800 kcal · 160 g de proteína');
    expect(describePayload({ type: 'none' })).toBeNull();
  });
});

describe('Markdown seguro', () => {
  it('renderiza ênfase e listas e escapa HTML', () => {
    const { container } = render(<Markdown source={'**Forte** e *leve*\n\n- item 1\n- item <script>alert(1)</script>'} />);
    expect(container.querySelector('strong')?.textContent).toBe('Forte');
    expect(container.querySelector('em')?.textContent).toBe('leve');
    expect(container.querySelectorAll('li')).toHaveLength(2);
    expect(container.querySelector('script')).toBeNull();
    expect(container.textContent).toContain('<script>alert(1)</script>');
  });
});
