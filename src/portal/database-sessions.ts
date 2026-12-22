import type { SessionStore } from '@fastify/session';
import type { Session } from 'fastify';
import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { sessionLifetime } from '../runtime-config';

function sessionData(key: string, session: Session) {
  const metadata = (session as Session & { __fastifySessionMetadata?: { generation?: string } }).__fastifySessionMetadata;
  const now = Date.now();
  const cookieExpires = session.cookie.expires ? new Date(session.cookie.expires).getTime() : now + sessionLifetime;
  return {
    generation: metadata?.generation ?? key,
    payload: JSON.stringify(session),
    expiresAt: Number.isFinite(cookieExpires) ? Math.min(now + sessionLifetime, cookieExpires) : now + sessionLifetime,
  };
}

export class DatabaseSessions implements SessionStore {
  constructor(private readonly pool: Pool) {}

  set(key: string, session: Session, callback: (error?: unknown) => void) {
    const { generation, payload, expiresAt } = sessionData(key, session);
    void this.pool.execute(
      'INSERT INTO portal_sessions(session_id,generation,payload,expires_at) VALUES(?,?,?,?)',
      [key, generation, payload, expiresAt],
    ).then(() => callback(), callback);
  }

  get(key: string, callback: (error: unknown, session?: Session | null) => void) {
    void this.pool.execute<RowDataPacket[]>(
      'SELECT payload FROM portal_sessions WHERE session_id=? AND expires_at>?',
      [key, Date.now()],
    ).then(([[row]]) => row ? JSON.parse(String(row.payload)) as Session : null)
      .then((session) => callback(null, session), callback);
  }

  compareAndSet(key: string, expected: string, session: Session, callback: (error?: unknown) => void) {
    const { generation, payload, expiresAt } = sessionData(key, session);
    void this.pool.execute<ResultSetHeader>(
      'UPDATE portal_sessions SET generation=?,payload=?,expires_at=? WHERE session_id=? AND generation=? AND expires_at>?',
      [generation, payload, expiresAt, key, expected, Date.now()],
    ).then(([result]) => {
      if (result.affectedRows) callback();
      else callback(Object.assign(new Error('La sesión expiró o cambió.'), { code: 'ENOENT' }));
    }, callback);
  }

  destroy(key: string, callback: (error?: unknown) => void) {
    void this.pool.execute('DELETE FROM portal_sessions WHERE session_id=?', [key]).then(() => callback(), callback);
  }

  async prune() {
    await this.pool.execute('DELETE FROM portal_sessions WHERE expires_at<=? ORDER BY expires_at LIMIT 1000', [Date.now()]);
  }
}
