/**
 * Database configuration and connection pool for MediAssist AI.
 * Uses the `pg` library with a connection pool.
 *
 * Exports:
 *  - pool        : raw pg.Pool instance
 *  - query       : parameterised query helper
 *  - getClient   : checkout a client for transactions
 *  - testConnection : verify DB reachability on startup
 */

import pg from 'pg';
const { Pool } = pg;

// ---------------------------------------------------------------------------
// Pool creation
// ---------------------------------------------------------------------------

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL environment variable is required but not set.');
}

const poolConfig = {
  connectionString: process.env.DATABASE_URL,
  max: 20,                      // maximum number of clients in the pool
  idleTimeoutMillis: 30_000,    // close idle clients after 30 s
  connectionTimeoutMillis: 2_000, // return error if connection not established within 2 s
  // SSL support: enabled when DATABASE_URL includes ?ssl=true or in production
  ssl:
    process.env.NODE_ENV === 'production'
      ? { rejectUnauthorized: false }
      : false,
};

export const pool = new Pool(poolConfig);

// ---------------------------------------------------------------------------
// Pool-level event listeners
// ---------------------------------------------------------------------------

pool.on('connect', (client) => {
  // Log new physical connections but never expose credentials/query parameters
  console.info('[DB] New client connected to PostgreSQL pool.');
  client.on('error', (err) => {
    console.error('[DB] Unexpected error on idle client:', err.message);
  });
});

pool.on('error', (err) => {
  console.error('[DB] Pool error (unexpected):', err.message);
  // Do NOT exit the process here — let the application decide.
});

pool.on('acquire', () => {
  // Uncomment for verbose debugging only:
  // console.debug('[DB] Client acquired from pool.');
});

pool.on('remove', () => {
  // console.debug('[DB] Client removed from pool.');
});

// ---------------------------------------------------------------------------
// query — simple, non-transactional query helper
// ---------------------------------------------------------------------------

/**
 * Execute a parameterised SQL query using a pool-managed client.
 *
 * @param {string} text   - SQL query string with $1, $2, … placeholders
 * @param {Array}  params - Positional parameter values (never logged)
 * @returns {Promise<pg.QueryResult>}
 */
export async function query(text, params) {
  const start = Date.now();
  try {
    const result = await pool.query(text, params);
    const duration = Date.now() - start;
    // Log the query text and duration, but NOT the params (may contain PII / secrets)
    console.debug(`[DB] query executed in ${duration}ms | rows: ${result.rowCount}`);
    return result;
  } catch (error) {
    console.error('[DB] Query error:', {
      message: error.message,
      code: error.code,
      // Intentionally omit: params, detail, hint (may contain sensitive data)
    });
    throw error;
  }
}

// ---------------------------------------------------------------------------
// getClient — transactional client checkout
// ---------------------------------------------------------------------------

/**
 * Checkout a dedicated client from the pool for use in a transaction.
 * The caller is responsible for calling client.release() in a finally block.
 *
 * Usage:
 *   const client = await getClient();
 *   try {
 *     await client.query('BEGIN');
 *     ...
 *     await client.query('COMMIT');
 *   } catch (err) {
 *     await client.query('ROLLBACK');
 *     throw err;
 *   } finally {
 *     client.release();
 *   }
 *
 * @returns {Promise<pg.PoolClient>}
 */
export async function getClient() {
  const client = await pool.connect();

  // Wrap release to log any long-lived clients
  const originalRelease = client.release.bind(client);
  const acquiredAt = Date.now();

  client.release = (err) => {
    const heldMs = Date.now() - acquiredAt;
    if (heldMs > 10_000) {
      console.warn(`[DB] Client held for ${heldMs}ms — potential transaction leak.`);
    }
    return originalRelease(err);
  };

  return client;
}

// ---------------------------------------------------------------------------
// testConnection — startup health check
// ---------------------------------------------------------------------------

/**
 * Verify that the database is reachable and the pool is functional.
 * Throws if the database cannot be reached.
 *
 * @returns {Promise<void>}
 */
export async function testConnection() {
  let client;
  try {
    client = await pool.connect();
    const result = await client.query('SELECT NOW() AS server_time, version() AS pg_version');
    const { server_time, pg_version } = result.rows[0];
    console.info('[DB] Connection successful.');
    console.info(`[DB] Server time : ${server_time}`);
    console.info(`[DB] PG version  : ${pg_version.split(' ').slice(0, 2).join(' ')}`);
  } catch (error) {
    console.error('[DB] Connection test FAILED:', error.message);
    throw error;
  } finally {
    if (client) client.release();
  }
}

// ---------------------------------------------------------------------------
// Graceful shutdown helper (call from process signal handlers)
// ---------------------------------------------------------------------------

/**
 * Drain the pool and close all connections cleanly.
 * @returns {Promise<void>}
 */
export async function closePool() {
  console.info('[DB] Draining connection pool…');
  await pool.end();
  console.info('[DB] Pool closed.');
}

export default pool;
