import type { Account, Customer, State } from '../domain/types';
import { emptyCustomer, extendDemoInventory, seed } from './demo';

export interface Repository {
  read(): State;
  transact<T>(operation: (state: State) => T): Promise<{ state: State; result: T }>;
  reset(): Promise<State>;
}
export const stateKey = 'attira.estate.v1';
export const customerPasswordMinimum = 8;
export const customerPasswordMaximum = 128;
export type NewCustomer = { name: string; email: string; password: string };

type CustomerRegistration = { id: string; email: string; salt: string; verifier: string };
type LocalData = { state: State; registrations: CustomerRegistration[] };

const normalizeEmail = (email: string) => email.trim().toLowerCase();
const encodeBytes = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

function isRegistration(value: unknown): value is CustomerRegistration {
  if (!value || typeof value !== 'object') return false;
  const { id, email, salt, verifier } = value as Partial<CustomerRegistration>;
  return (
    typeof id === 'string' &&
    id.startsWith('cliente-') &&
    typeof email === 'string' &&
    typeof salt === 'string' &&
    typeof verifier === 'string'
  );
}

function registeredAccount(record: CustomerRegistration, profile: Customer): Account {
  return { id: record.id, name: profile.name || record.email, email: record.email, role: 'customer' };
}

async function derivePasswordVerifier(password: string, salt: string) {
  if (!globalThis.crypto?.subtle)
    throw Error('Abre ATTIRA mediante una conexión HTTPS para usar esta cuenta.');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bytes = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: Uint8Array.from(atob(salt), (char) => char.charCodeAt(0)),
      iterations: 600_000,
    },
    key,
    256,
  );
  return encodeBytes(new Uint8Array(bytes));
}

export class LocalRepository implements Repository {
  constructor(private readonly storage: Storage) {}

  private readData(): LocalData {
    try {
      const raw = this.storage.getItem(stateKey);
      if (raw) {
        const { registeredCustomers, ...state } = JSON.parse(raw) as State & {
          registeredCustomers?: unknown;
        };
        if (Array.isArray(state.products) && Array.isArray(state.units) && state.customers) {
          return {
            state: extendDemoInventory(state),
            registrations: Array.isArray(registeredCustomers)
              ? registeredCustomers.filter(isRegistration)
              : [],
          };
        }
      }
    } catch {
      // Seed a fresh demonstration when the browser has no readable state.
    }
    return { state: seed(), registrations: [] };
  }

  private writeData({ state, registrations }: LocalData) {
    this.storage.setItem(
      stateKey,
      JSON.stringify({
        ...state,
        registeredCustomers: registrations.filter(({ id }) => Object.hasOwn(state.customers, id)),
      }),
    );
  }

  read() {
    return this.readData().state;
  }

  findRegisteredAccount(id: string) {
    const { state, registrations } = this.readData();
    const record = registrations.find((item) => item.id === id);
    const profile = state.customers[id];
    return record && profile ? registeredAccount(record, profile) : undefined;
  }

  async authenticateCustomer(email: string, password: string) {
    const identifier = normalizeEmail(email);
    if (password.length < customerPasswordMinimum || password.length > customerPasswordMaximum) return;
    const record = this.readData().registrations.find((item) => item.email === identifier);
    if (!record || (await derivePasswordVerifier(password, record.salt)) !== record.verifier) return;
    return this.findRegisteredAccount(record.id);
  }

  async registerCustomer(input: NewCustomer) {
    const name = input.name.trim();
    const email = normalizeEmail(input.email);
    const { password } = input;
    if (!name || name.length > 100) throw Error('Escribe un nombre de hasta 100 caracteres.');
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw Error('Escribe un correo electrónico válido.');
    if (email.endsWith('@demo.attira.do'))
      throw Error('Usa un correo distinto al de las cuentas de prueba.');
    if (
      password.length < customerPasswordMinimum ||
      password.length > customerPasswordMaximum ||
      !password.trim()
    )
      throw Error(
        `La contraseña debe tener entre ${customerPasswordMinimum} y ${customerPasswordMaximum} caracteres.`,
      );

    const salt = encodeBytes(crypto.getRandomValues(new Uint8Array(16)));
    const verifier = await derivePasswordVerifier(password, salt);
    return this.locked(() => {
      const data = this.readData();
      if (data.registrations.some((record) => record.email === email))
        throw Error('Este correo ya tiene una cuenta en este navegador. Puedes iniciar sesión.');
      const id = 'cliente-' + crypto.randomUUID();
      const profile = { ...emptyCustomer(), name };
      const record = { id, email, salt, verifier };
      data.state.customers[id] = profile;
      data.registrations.push(record);
      this.writeData(data);
      return { state: data.state, account: registeredAccount(record, profile) };
    });
  }

  private locked<T>(task: () => T): Promise<T> {
    if (typeof window !== 'undefined' && window.navigator.locks)
      return window.navigator.locks.request(stateKey, task);
    return Promise.resolve().then(task);
  }
  transact<T>(operation: (state: State) => T) {
    return this.locked(() => {
      const data = this.readData();
      const result = operation(data.state);
      this.writeData(data);
      return { state: data.state, result };
    });
  }
  reset() {
    return this.locked(() => {
      const state = seed();
      this.writeData({ state, registrations: [] });
      return state;
    });
  }
}
