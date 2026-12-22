import { isIP } from 'node:net';

export const sessionLifetime = 30 * 60 * 1000;

function validProxy(value: string) {
  const [address, prefix, extra] = value.split('/');
  const family = isIP(address);
  if (!family || extra !== undefined) return false;
  return prefix === undefined || (/^(?:[1-9][0-9]?|1[0-2][0-9])$/.test(prefix) && Number(prefix) <= (family === 4 ? 32 : 128));
}

export function runtimeConfig(env: NodeJS.ProcessEnv, production = env.NODE_ENV === 'production') {
  const host = env.HOST ?? '127.0.0.1';
  const port = Number(env.PORT ?? 3000);
  const loopback = ['127.0.0.1', '::1', 'localhost'].includes(host);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT debe ser un puerto válido.');
  if (!production) {
    if (!loopback) throw new Error('El modo local requiere una dirección de loopback.');
    return { production, host, port } as const;
  }
  const required = (name: string) => {
    const value = env[name];
    if (!value?.trim()) throw new Error('Falta configurar ' + name + '.');
    return value;
  };
  const secret = required('PLP_SESSION_SECRET');
  if (Buffer.byteLength(secret) < 32) throw new Error('PLP_SESSION_SECRET debe tener al menos 32 bytes.');
  let url: URL;
  try {
    url = new URL(required('PLP_PORTAL_URL'));
  } catch {
    throw new Error('PLP_PORTAL_URL debe ser el origen HTTPS del CRM.');
  }
  if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    throw new Error('PLP_PORTAL_URL debe ser el origen HTTPS del CRM.');
  }
  for (const name of ['PLP_DB_NAME', 'PLP_DB_USER', 'PLP_DB_PASSWORD']) required(name);
  const databaseHost = env.PLP_DB_HOST || '127.0.0.1';
  if (!['127.0.0.1', '::1', 'localhost'].includes(databaseHost)) required('PLP_DB_TLS_CA');
  const proxies = (env.PLP_TRUSTED_PROXIES ?? (loopback ? '127.0.0.1,::1' : '')).split(',').map((value) => value.trim());
  if (!proxies.every(validProxy)) throw new Error('PLP_TRUSTED_PROXIES debe listar IP o CIDR de los proxies autorizados.');
  return { production, host, port, secret, url, proxies } as const;
}
