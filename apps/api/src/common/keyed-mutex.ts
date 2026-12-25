/**
 * Fila por chave em memória: tarefas com a mesma chave rodam uma de cada vez, na ordem de chegada.
 * Suficiente para instância única (V1). Com réplicas, trocar por lock distribuído/fila (ver NOTES.md).
 */
export class KeyedMutex {
  private readonly tails = new Map<string, Promise<unknown>>();

  run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    const result = previous.catch(() => undefined).then(task);
    const tail = result.catch(() => undefined);
    this.tails.set(key, tail);
    void tail.then(() => {
      if (this.tails.get(key) === tail) this.tails.delete(key);
    });
    return result;
  }
}
