import { Pool } from 'pg';
import { createClient } from 'redis';
import { env } from './env';

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
});

export const redisClient = createClient({
  url: env.REDIS_URL,
});

redisClient.on('error', (err) => {
  console.error('Redis client error:', err);
});

export async function connectDatabase(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('SELECT 1');
    console.log('PostgreSQL connected');
  } finally {
    client.release();
  }
}

export async function connectRedis(): Promise<void> {
  if (!redisClient.isOpen) {
    await redisClient.connect();
    console.log('Redis connected');
  }
}

export async function disconnectAll(): Promise<void> {
  if (redisClient.isOpen) {
    await redisClient.quit();
  }
  await pool.end();
}
