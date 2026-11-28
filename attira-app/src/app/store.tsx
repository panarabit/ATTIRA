import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { accounts, emptyCustomer } from '../data/demo';
import { LocalRepository, stateKey } from '../data/repository';
import type { NewCustomer } from '../data/repository';
import type { Account, Customer, Line, State } from '../domain/types';
import { sameLine } from '../domain/rules';
import { owns } from '../domain/operations';
import { authenticateDemo, type AccessEntry } from './auth';

const guest: Account = { id: 'visitor', name: 'Invitado', role: 'visitor' };
const repo = new LocalRepository(localStorage);
export const sessionKey = 'attira.account.v1';
export const returnToKey = 'attira.returnTo.v1';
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
  signIn: (id: string) => Account;
  signInWithCredentials: (entry: AccessEntry, identifier: string, password: string) => Promise<Account>;
  registerCustomer: (input: NewCustomer) => Promise<Account>;
  signOut: () => void;
  run: Execute;
  reset: () => Promise<void>;
};
const Context = createContext<AppStore | null>(null);
const readSessionAccount = () => {
  const id = sessionStorage.getItem(sessionKey);
  return id
    ? (accounts.find((item) => item.id === id) ?? repo.findRegisteredAccount(id) ?? guest)
    : guest;
};

export function Store({ children }: { children: ReactNode }) {
  const [state, setState] = useState(() => repo.read());
  const [account, setAccount] = useState(readSessionAccount);
  const [notice, notify] = useState('');
  useEffect(() => {
    const refresh = () => {
      setState(repo.read());
      setAccount(readSessionAccount());
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === stateKey || event.key === null) refresh();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', refresh);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pageshow', refresh);
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => notify(''), 6200);
    return () => window.clearTimeout(id);
  }, [notice]);
  const establishSession = useCallback((next: Account) => {
    if (next.role === 'visitor') sessionStorage.removeItem(sessionKey);
    else sessionStorage.setItem(sessionKey, next.id);
    setAccount(next);
    return next;
  }, []);
  const signIn = useCallback(
    (id: string) => establishSession(accounts.find((item) => item.id === id) ?? guest),
    [establishSession],
  );
  const signInWithCredentials = useCallback(
    async (entry: AccessEntry, identifier: string, password: string) => {
      const matched =
        authenticateDemo(entry, identifier, password) ??
        (entry === 'customer' ? await repo.authenticateCustomer(identifier, password) : undefined);
      if (!matched) throw Error('El usuario o la contraseña no son correctos.');
      return establishSession(matched);
    },
    [establishSession],
  );
  const registerCustomer = useCallback(
    async (input: NewCustomer) => {
      const result = await repo.registerCustomer(input);
      setState(result.state);
      return establishSession(result.account);
    },
    [establishSession],
  );
  const signOut = useCallback(() => {
    sessionStorage.removeItem(sessionKey);
    sessionStorage.removeItem(returnToKey);
    setAccount(guest);
  }, []);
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
      signOut();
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
        signInWithCredentials,
        registerCustomer,
        signOut,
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
