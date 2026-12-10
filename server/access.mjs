import {createHmac, randomBytes, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';

const derive=promisify(scrypt);
export const roles=['admin','owner','manager','front-desk'];
export const publicEmployee=({passwordHash,version,...employee})=>employee;
const time=()=>Math.floor(Date.now()/1000);
const cookieName=kind=>kind==='guest'?'juniper_guest':'juniper_staff';
const equal=(left,right)=>{
  const a=Buffer.from(left),b=Buffer.from(right);
  return a.length===b.length&&timingSafeEqual(a,b);
};

export async function hashPassword(password) {
  const salt=randomBytes(16).toString('hex');
  const hash=await derive(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024});
  return salt+':'+hash.toString('hex');
}

export async function verifyPassword(password,stored) {
  if(!stored) return false;
  const [salt,hash]=stored.split(':');
  const value=await derive(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024});
  return equal(hash,value.toString('hex'));
}

export function access(env) {
  const secret=env.HOTEL_SESSION_SECRET;
  const email=env.HOTEL_ADMIN_EMAIL?.trim().toLowerCase();
  const password=env.HOTEL_ADMIN_PASSWORD;
  if(!secret||Buffer.byteLength(secret)<32||!email||!password||password.length<14||password.length>256) {
    throw new Error('Set HOTEL_SESSION_SECRET (32+ characters), HOTEL_ADMIN_EMAIL, and HOTEL_ADMIN_PASSWORD (14–256 characters).');
  }
  const seal=(scope,value)=>createHmac('sha256',secret).update(scope+'|'+value).digest('base64url');
  const secure=env.VERCEL||env.NODE_ENV==='production';
  const bootstrap={id:'bootstrap',name:'Hotel Admin',email,role:'admin',active:true,version:seal('bootstrap',email+'\n'+password)};
  return {
    bootstrap,
    bootstrapMatches:value=>equal(seal('password',value),seal('password',password)),
    digestCode:(id,code)=>seal('guest:'+id,code),
    codeMatches:(id,code,digest)=>Boolean(digest)&&equal(seal('guest:'+id,code),digest),
    attemptKey:(kind,client)=>seal('attempt:'+kind,client),
    freshCode:()=>randomBytes(9).toString('base64url'),
    read(req,kind) {
      const key=cookieName(kind)+'=';
      const value=(req.headers.get('cookie')??'').split(';').map(part=>part.trim()).find(part=>part.startsWith(key))?.slice(key.length)??'';
      if(value.length>1000)return null;
      const [payload,signature,extra]=value.split('.');
      if(!payload||!signature||extra||!equal(seal('session:'+kind,payload),signature))return null;
      try {
        const claims=JSON.parse(Buffer.from(payload,'base64url').toString());
        return claims.exp>time()?claims:null;
      } catch { return null; }
    },
    cookie(kind,claim) {
      const age=claim ? (kind==='guest'?12:8)*3600 : 0;
      const payload=claim?Buffer.from(JSON.stringify({...claim,exp:time()+age})).toString('base64url'):'';
      const value=claim?payload+'.'+seal('session:'+kind,payload):'';
      return cookieName(kind)+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+(secure?'; Secure':'');
    }
  };
}
