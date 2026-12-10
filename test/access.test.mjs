import assert from 'node:assert/strict';
import {test} from 'node:test';
import {hotelApplication} from '../server/application.mjs';

function setup() {
  const rows=new Map();
  const counts=new Map();
  const env={
    HOTEL_SESSION_SECRET:'test-session-secret-do-not-use-in-production',
    HOTEL_ADMIN_EMAIL:'admin@example.test',
    HOTEL_ADMIN_PASSWORD:'Test-admin-pass-01!',
    HOTEL_SAMPLE_DATA:'1',
    VERCEL:'1'
  };
  const store={
    async create(id,record) {
      if(rows.has(id))return false;
      rows.set(id,structuredClone(record));
      return true;
    },
    async get(id){return rows.has(id)?structuredClone(rows.get(id)):null;},
    async save(id,revision,row){
      if(rows.get(id)?.revision!==revision)return false;
      rows.set(id,structuredClone(row));
      return true;
    },
    async attempt(id){const count=(counts.get(id)??0)+1;counts.set(id,count);return count;}
  };
  const call=async ({type,cookie,scope='staff',client='test-client',...fields}={})=>{
    const req=new Request('https://hotel.test/api/hotel?scope='+scope,{
      method:type?'POST':'GET',headers:cookie?{cookie}:undefined,
      ...(type?{body:JSON.stringify({...fields,type,scope})}:{})
    });
    const res=await hotelApplication(req,store,env,client);
    const header=res.headers.get('set-cookie');
    return {status:res.status,body:await res.json(),cookie:header?.split(';')[0],header};
  };
  const adminLogin=()=>call({type:'login',email:env.HOTEL_ADMIN_EMAIL,password:env.HOTEL_ADMIN_PASSWORD});
  const add=async (admin,role)=>{
    const email=role+'@example.test',password='Test-password-strong-'+role;
    const result=await call({type:'employee',cookie:admin,name:'Test '+role,email,role,password,active:true,salary:65000});
    assert.equal(result.status,200);
    const account=result.body.state.employees.find(employee=>employee.email===email);
    const login=await call({type:'login',email,password});
    assert.equal(login.status,200);
    return {account,login};
  };
  return {call,adminLogin,add,rows};
}

test('the same room QR works for the next guest but both the old code and old session fail',async()=>{
  const {call,adminLogin,add,rows}=setup();
  const admin=await adminLogin();
  assert.match(admin.header,/HttpOnly; SameSite=Strict;.*Secure/);
  const staff=(await add(admin.cookie,'front-desk')).login.cookie;
  let front=await call({type:'checkin',cookie:staff,id:'1001',room:204});
  assert.equal(front.status,200);
  const first=front.body.issued;
  assert.equal(first.room,204);
  assert.equal(JSON.stringify([...rows.values()]).includes(first.code),false);
  assert.equal(JSON.stringify(front.body.state).includes('codeDigest'),false);
  const login=await call({type:'login',scope:'guest',room:204,code:first.code});
  assert.equal(login.body.booking.room,204);
  assert.equal(login.body.rooms,undefined);
  assert.equal((await call({cookie:login.cookie})).status,401);
  const order=await call({type:'request',scope:'guest',cookie:login.cookie,items:[{id:'chai',quantity:1,options:[]}]});
  assert.equal(order.status,200);
  assert.equal((await call({type:'checkout',cookie:staff,id:'1001',payment:'Cash'})).status,400);
  assert.equal((await call({type:'status',cookie:staff,id:order.body.requests[0].id,status:'Completed'})).status,200);
  assert.equal((await call({type:'checkout',cookie:staff,id:'1001',payment:'Cash'})).status,200);
  assert.equal((await call({scope:'guest',cookie:login.cookie})).status,401);
  assert.equal((await call({type:'login',scope:'guest',room:204,code:first.code})).status,401);
  assert.equal((await call({type:'room',cookie:staff,room:204,status:'Ready'})).status,200);
  front=await call({type:'create',cookie:staff,walkIn:true,
    name:'Next guest',roomType:'Deluxe',room:204,guests:1,arrival:'2027-01-01',departure:'2027-01-02'});
  assert.equal(front.status,200);
  const next=front.body.issued;
  assert.equal(next.room,first.room);
  assert.notEqual(next.code,first.code);
  assert.equal((await call({type:'login',scope:'guest',room:204,code:first.code})).status,401);
  assert.equal((await call({type:'request',scope:'guest',cookie:login.cookie,items:[{id:'water',quantity:1}]})).status,401);
  const nextLogin=await call({type:'login',scope:'guest',room:204,code:next.code});
  assert.equal(nextLogin.body.requests.length,0);
  const newer=await call({type:'guest-code',cookie:staff,id:next.id});
  assert.equal((await call({scope:'guest',cookie:nextLogin.cookie})).status,401);
  assert.equal((await call({type:'login',scope:'guest',room:204,code:newer.body.issued.code})).status,200);
});

test('employee and salary data stay admin-only and account changes revoke existing access',async()=>{
  const {call,adminLogin,add}=setup();
  const admin=await adminLogin();
  const owner=await add(admin.cookie,'owner');
  const manager=await add(admin.cookie,'manager');
  const desk=await add(admin.cookie,'front-desk');
  const payment={type:'payroll',id:desk.account.id,period:'2026-12',amount:65000,method:'Bank transfer'};
  assert.equal((await call({...payment,cookie:admin.cookie})).status,200);
  assert.equal((await call({...payment,cookie:admin.cookie})).status,400);
  const hr=await call({cookie:admin.cookie});
  assert.equal(hr.body.state.payroll[0].amount,65000);
  assert.equal(JSON.stringify(hr.body).includes('passwordHash'),false);
  for(const account of [owner,manager,desk]){
    const view=await call({cookie:account.login.cookie});
    assert.equal(view.status,200);
    assert.equal(view.body.state.employees,undefined);
    assert.equal(view.body.state.payroll,undefined);
    assert.equal((await call({...payment,cookie:account.login.cookie})).status,403);
    assert.equal((await call({type:'employee',cookie:account.login.cookie})).status,403);
  }
  assert.equal((await call({type:'checkin',cookie:owner.login.cookie,id:'1001',room:204})).status,403);
  assert.equal((await call({type:'checkin',cookie:manager.login.cookie,id:'1001',room:204})).status,403);
  assert.equal((await call({type:'employee',cookie:admin.cookie,...manager.account,active:false})).status,200);
  assert.equal((await call({cookie:manager.login.cookie})).status,401);
});

test('login fails closed and repeated bad attempts are throttled',async()=>{
  const {call}=setup();
  assert.equal((await call()).status,401);
  for(let attempt=0;attempt<20;attempt++) {
    assert.equal((await call({type:'login',email:'admin@example.test',password:'wrong'})).status,401);
  }
  assert.equal((await call({type:'login',email:'admin@example.test',password:'wrong'})).status,429);
});
