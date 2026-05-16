import Redis from "ioredis";

const globalForRedis = globalThis as unknown as { redis?: Redis };

export function getRedis() {
  if (!process.env.REDIS_URL) {
    throw new Error("REDIS_URL is required for workflow locks");
  }

  globalForRedis.redis ??= new Redis(process.env.REDIS_URL, {
    maxRetriesPerRequest: 2,
    lazyConnect: true
  });

  return globalForRedis.redis;
}

export async function withRedisLock<T>(key: string, ttlMs: number, task: () => Promise<T>): Promise<T> {
  const redis = getRedis();
  if (redis.status === "wait") {
    await redis.connect();
  }

  const token = `${process.pid}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
  const acquired = await redis.set(key, token, "PX", ttlMs, "NX");
  if (acquired !== "OK") {
    throw new Error(`Workflow lock is already held: ${key}`);
  }

  try {
    return await task();
  } finally {
    const current = await redis.get(key);
    if (current === token) {
      await redis.del(key);
    }
  }
}
