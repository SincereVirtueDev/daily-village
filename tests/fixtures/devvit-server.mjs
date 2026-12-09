// In-memory platform double for local API tests. It is not a Redis emulator.
export const context = globalThis.__dailyVillageTest.context;
export const redis = globalThis.__dailyVillageTest.redis;
export const reddit = {
  getUserById: async id=>({id,username:'simulated_moderator'}),
  getModerators: ()=>({all:async()=>globalThis.__dailyVillageTest.nonModerator?[]:[{id:context.userId}]}),
  submitCustomPost: async options => { globalThis.__dailyVillageTest.postOptions=options; if (globalThis.__dailyVillageTest.postFails) throw Error('Simulated failure'); return globalThis.__dailyVillageTest.postWithoutId ? {} : {id:'t3_abc123',url:'https://example.invalid/content'}; } };
export const getServerPort = () => 0;
export function createServer(handler) {
  globalThis.__dailyVillageTest.handler = handler;
  return { listen() {} };
}
