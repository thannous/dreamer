/**
 * Lets identical requests made at the same time share one answer.
 *
 * A settled request is forgotten, so a failure is never handed to a later caller. `clear`
 * cuts loose the requests already under way: they started before whatever emptied the cache,
 * so nobody may join them and `isCurrent` tells them not to write their answer to it.
 */
export class SharedRequests {
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private generation = 0;

  run<T>(key: string, task: (isCurrent: () => boolean) => Promise<T>): Promise<T> {
    const running = this.inFlight.get(key);
    if (running) return running as Promise<T>;

    const { generation } = this;
    const request = task(() => generation === this.generation).finally(() => {
      if (this.inFlight.get(key) === request) this.inFlight.delete(key);
    });
    this.inFlight.set(key, request);
    return request;
  }

  clear(): void {
    this.generation += 1;
    this.inFlight.clear();
  }
}
