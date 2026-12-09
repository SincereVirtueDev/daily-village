// SDK 0.15.6 decodes EXEC replies to primitives. Its mock represents EXPIRE
// as "OK"; numeric Redis-style expiry replies are also accepted. Unknown or
// command-error replies are uncertain outcomes, never success or rollback.
export const ok=value=>value==='OK';
export const count=value=>{
  if(typeof value==='string'&&/^(0|[1-9]\d{0,15})$/.test(value))value=Number(value);
  return Number.isSafeInteger(value)&&value>=0;
};
export const bit=value=>[0,1,'0','1',false,true].includes(value);
export const expiry=value=>['OK',1,'1',true].includes(value);
export function acknowledged(result,checks){
  if(result===null||Array.isArray(result)&&result.length===0)return false;
  if(Array.isArray(result)&&result.length===checks.length&&checks.every((check,i)=>check(result[i])))return true;
  throw Object.assign(Error('Unable to confirm saved data. Reload before trying again.'),{status:503});
}

// Only an incomplete primitive reply can be checked against durable state.
// An unexpected value or a command error is still an uncertain write.
export async function acknowledgeFinish(result,checks,stage,readback){
  try{return acknowledged(result,checks)}
  catch(error){
    const incomplete=Array.isArray(result)&&result.length<=checks.length&&
      (result.length<checks.length||result.includes(null))&&
      result.every(value=>value===null||ok(value)||bit(value)||count(value));
    if(incomplete&&await readback())return true;
    const types=Array.isArray(result)?result.map(value=>value===null?'null':typeof value):[typeof result];
    console.warn('Daily Village unconfirmed finish transaction',stage,types.join(','));
    throw error;
  }
}
