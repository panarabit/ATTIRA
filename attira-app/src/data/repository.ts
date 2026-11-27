import type { State } from '../domain/types';
import { extendDemoInventory, seed } from './demo';

export interface Repository {
  read(): State;
  transact<T>(operation: (state: State) => T): Promise<{ state: State; result: T }>;
  reset(): Promise<State>;
}
export const stateKey = 'attira.estate.v1';
export class LocalRepository implements Repository {
  constructor(private readonly storage: Storage) {}
  read() {
    try {
      const raw = this.storage.getItem(stateKey);
      if (!raw) return seed();
      const state = JSON.parse(raw) as State;
      if (!Array.isArray(state.products) || !Array.isArray(state.units) || !state.customers)
        return seed();
      return extendDemoInventory(state);
    } catch {
      return seed();
    }
  }
  private locked<T>(task: () => T): Promise<T> {
    if (typeof window !== 'undefined' && window.navigator.locks)
      return window.navigator.locks.request(stateKey, task);
    return Promise.resolve().then(task);
  }
  transact<T>(operation: (state: State) => T) {
    return this.locked(() => {
      const state = this.read();
      const result = operation(state);
      this.storage.setItem(stateKey, JSON.stringify(state));
      return { state, result };
    });
  }
  reset() {
    return this.locked(() => {
      const state = seed();
      this.storage.setItem(stateKey, JSON.stringify(state));
      return state;
    });
  }
}
