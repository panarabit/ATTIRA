export const tryOnRoute = '/api/try-on';
export const tryOnService = 'attira-try-on';

type PageAddress = Pick<Location, 'protocol' | 'hostname'>;
const loopbackHosts = ['localhost', '127.0.0.1', '[::1]'];

export function usesHostedTryOn(page: PageAddress) {
  return page.protocol === 'https:' && !loopbackHosts.includes(page.hostname);
}

export function usesLocalTryOn(page: PageAddress) {
  return page.protocol === 'http:' && loopbackHosts.includes(page.hostname);
}
