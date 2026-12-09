// Local test double only. It does not model persistence, expiration or network failures.
export function createMemoryRedis() {
  const hashes=new Map(), values=new Map(), versions=new Map(),expiries=new Map();
  const bump=key=>versions.set(key,(versions.get(key)||0)+1);
  const redis={
    async get(key){return values.get(key)},
    async hGet(key,field){return hashes.get(key)?.get(field)},
    async hLen(key){return hashes.get(key)?.size||0},
    async hGetAll(key){return Object.fromEntries(hashes.get(key)||[])},
    async expireTime(key){return hashes.has(key)||values.has(key)?expiries.has(key)?Math.floor(Date.now()/1000)+expiries.get(key):-1:-2},
    async expire(key,seconds){expiries.set(key,seconds);bump(key)},
    async set(key,value,options={}){
      if(options.nx&&values.has(key))return undefined;
      values.set(key,value);bump(key);return 'OK';
    },
    async watch(...keys){
      redis.lastGuard=keys[0];redis.lastGuards=keys;
      const captured=keys.map(key=>versions.get(key)||0), operations=[];
      return {
        async multi(){},
        async hSetNX(key,field,value){operations.push({type:'hSetNX',key,field,value})},
        async expire(key,seconds){
          if(redis.failQueue)throw Error('Simulated queue failure');
          redis.lastExpiry={key,seconds};operations.push({type:'expire',key,seconds});
        },
        async set(key,value,options){operations.push({type:'set',key,value,options})},
        async incrBy(key,value){operations.push({type:'incrBy',key,value})},
        async hSet(key,fields){operations.push({type:'hSet',key,fields})},
        async del(...keys){operations.push({type:'del',keys})},
        async hDel(key,fields){operations.push({type:'hDel',key,fields})},
        async exec(){
          if(redis.beforeCommit && operations.some(op=>op.type==='hSetNX'&&op.key.startsWith('dv:result:')))await redis.beforeCommit();
          if(redis.beforeVisibilityCommit && operations.some(op=>op.type==='hSet'))await redis.beforeVisibilityCommit();
          if(redis.beforeRateCommit&&operations.some(op=>op.type==='incrBy'))await redis.beforeRateCommit();
          if(redis.failCommit)throw Error('Simulated transaction failure');
          if(keys.some((key,i)=>(versions.get(key)||0)!==captured[i]))return [];
          return operations.map(op=>{
            if(op.type==='incrBy'){const value=Number(values.get(op.key)||0)+op.value;values.set(op.key,String(value));bump(op.key);return value}
            if(op.type==='set'){values.set(op.key,op.value);bump(op.key);return 'OK'}
            if(op.type==='del'){let removed=0;for(const key of op.keys){removed+=Number(values.delete(key)||hashes.delete(key));bump(key)}return removed}
            if(op.type==='hSet'){
              if(!hashes.has(op.key))hashes.set(op.key,new Map());
              for(const [field,value] of Object.entries(op.fields))hashes.get(op.key).set(field,value);
              bump(op.key);return Object.keys(op.fields).length;
            }
            if(op.type==='expire'){expiries.set(op.key,op.seconds);bump(op.key);return 1}
            if(op.type==='hSetNX'){
              if(!hashes.has(op.key))hashes.set(op.key,new Map());
              const hash=hashes.get(op.key);
              if(hash.has(op.field))return 0;
              hash.set(op.field,op.value);bump(op.key);return 1;
            }
            let removed=0;
            for(const field of op.fields)if(hashes.get(op.key)?.delete(field))removed++;
            if(removed)bump(op.key);
            return removed;
          });
        },
        async discard(){redis.discarded=true},async unwatch(){},
      };
    },
  };
  return {redis,hashes,values,expiries};
}
