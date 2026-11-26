import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { accounts, emptyCustomer } from '../data/demo';
import { LocalRepository, stateKey } from '../data/repository';
import type { Account, Customer, Line, State } from '../domain/types';
import { sameLine } from '../domain/rules';
import { owns } from '../domain/operations';

const guest: Account = { id: 'visitor', name: 'Invitado', role: 'visitor' };
const repo = new LocalRepository(localStorage);
const sessionKey = 'attira.account.v1';
type Execute = <T>(
  operation: (state: State, account: Account) => T,
  message?: string,
) => Promise<T | undefined>;
type AppStore = {
  state: State;
  account: Account;
  customer: Customer;
  notice: string;
  notify: (text: string) => void;
  signIn: (id: string) => void;
  run: Execute;
  reset: () => Promise<void>;
};
const Context = createContext<AppStore | null>(null);
export function Store({ children }: { children: ReactNode }) {
  const [state, setState] = useState(() => repo.read());
  const [account, setAccount] = useState(
    () => accounts.find((x) => x.id === sessionStorage.getItem(sessionKey)) ?? guest,
  );
  const [notice, notify] = useState('');
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === stateKey) setState(repo.read());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => notify(''), 6200);
    return () => window.clearTimeout(id);
  }, [notice]);
  const signIn = (id: string) => {
    const next = accounts.find((x) => x.id === id) ?? guest;
    sessionStorage.setItem(sessionKey, next.id);
    setAccount(next);
  };
  const run: Execute = useCallback(
    async (operation, message) => {
      try {
        const result = await repo.transact((next) => operation(next, account));
        setState(result.state);
        if (message) notify(message);
        return result.result;
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Ocurrió un error al guardar.');
        return undefined;
      }
    },
    [account],
  );
  const reset = async () => {
    try {
      setState(await repo.reset());
      signIn('visitor');
      notify('Demostración restablecida.');
    } catch {
      notify('No fue posible restablecer los datos.');
    }
  };
  return (
    <Context.Provider
      value={{
        state,
        account,
        customer: state.customers[account.id] ?? emptyCustomer(),
        notice,
        notify,
        signIn,
        run,
        reset,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useApp() {
  const app = useContext(Context);
  if (!app) throw Error('Falta el proveedor ATTIRA');
  return app;
}
export function addLines(state: State, account: Account, lines: Line[]) {
  owns(account, account.id);
  const cart = state.customers[account.id]!.cart;
  for (const line of lines) if (!cart.some((x) => sameLine(x, line))) cart.push(line);
  return true;
}
