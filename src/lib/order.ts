/** Runs jobs one after another, in the order they were given. A failed job does not stop the next one. */
export function inOrder() {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(job: () => Promise<T>): Promise<T> => {
    const next = last.then(job);
    last = next.catch(() => undefined);
    return next;
  };
}

/** Loads data without an old answer ever replacing a newer change or a newer answer. */
export function newestFirst<T>(load: () => Promise<T>) {
  let changes: Promise<unknown> = Promise.resolve();
  let started = 0;
  let shown = 0;
  return {
    /** Tells the loader about a change that is on its way. */
    track<R>(change: Promise<R>): Promise<R> {
      changes = Promise.allSettled([changes, change]);
      return change;
    },
    /** Loads everything and passes it on, unless a load that started later already did. */
    async refresh(show: (data: T) => void): Promise<T> {
      const turn = ++started;
      let before: Promise<unknown>;
      let data: T;
      do {
        before = changes;
        await before;
        data = await load();
        // A change made meanwhile may be missing from this answer.
      } while (changes !== before);
      if (turn > shown) {
        shown = turn;
        show(data);
      }
      return data;
    },
  };
}
