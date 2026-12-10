const compareAndSet = 'local current = redis.call("GET", KEYS[1])\n'
  + 'if not current or cjson.decode(current).revision ~= tonumber(ARGV[1]) then return 0 end\n'
  + 'redis.call("SET", KEYS[1], ARGV[2])\n'
  + 'return 1';

export function redisStore(env = process.env, send = fetch) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error('Connect an Upstash Redis database to this project.');

  function key(id) {
    return 'juniper:hotel:v2:' + (env.VERCEL_ENV || 'development') + ':' + id;
  }

  async function command(...args) {
    const response = await send(url, {
      method: 'POST',
      headers: {Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'},
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(8000),
      cache: 'no-store'
    });
    if (!response.ok) throw new Error('Hotel storage is unavailable.');
    const data = await response.json();
    if (data.error) throw new Error('Hotel storage rejected the operation.');
    return data.result;
  }

  return {
    async create(id, row) {
      return await command('SET', key(id), JSON.stringify(row), 'NX') === 'OK';
    },
    async get(id) {
      const value = await command('GET', key(id));
      return value === null ? null : JSON.parse(value);
    },
    async attempt(id) {
      const script='local n=redis.call("INCR", KEYS[1]); if n==1 then redis.call("EXPIRE",KEYS[1],600) end; return n';
      return await command('EVAL',script,1,key('login:'+id));
    },
    async save(id, revision, row) {
      return await command('EVAL', compareAndSet, 1, key(id), revision, JSON.stringify(row)) === 1;
    }
  };
}
