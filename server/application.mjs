import {randomUUID} from 'node:crypto';
import {change, guestView, operationsView, seed} from './hotel.mjs';
import {access,hashPassword,publicEmployee,roles,verifyPassword} from './access.mjs';

const deskActions=new Set(['create','checkin','checkout','room','status','expense','guest-code']);
const adminActions=new Set(['employee','payroll','catalog','room-settings']);
const recordId='shared-workspace';
const json=(data,status=200,cookie)=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...(cookie?{'Set-Cookie':cookie}:{})}});
const invalid=message=>{throw new Error(message);};
const text=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
const emailPattern=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const methods=['Cash','Card','Bank transfer'];
const day=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());

async function getRecord(store,env) {
  const existing=await store.get(recordId);
  if(existing)return existing;
  const initial={state:seed(env.HOTEL_SAMPLE_DATA==='1'),revision:0};
  if(await store.create(recordId,initial))return initial;
  const created=await store.get(recordId);
  if(!created)throw new Error('Hotel workspace could not be created.');
  return created;
}

function staffView(state,account) {
  const role=account.role;
  const user={name:account.name,role};
  if(role==='admin') return {user,state:{employees:state.employees.map(publicEmployee),payroll:state.payroll,rooms:state.rooms,catalog:state.catalog}};
  if(role==='owner'||role==='manager') {
    return {user,state:{...operationsView(state),requests:state.requests.map(({id,room,department,status,created})=>({id,room,department,status,created}))}};
  }
  const bookings=state.bookings.map(({codeDigest,...stay})=>stay);
  return {user,state:{rooms:state.rooms,bookings,requests:state.requests,catalog:state.catalog}};
}
function editEmployee(state,action,auth,passwordHash) {
  const employee=state.employees.find(person=>person.id===action.id);
  const name=text(action.name,85),email=text(action.email,254).toLowerCase();
  const salary=Number(action.salary);
  if(!name||!emailPattern.test(email)||!roles.includes(action.role)||!Number.isSafeInteger(salary)||salary<0||salary>100000000)invalid('Enter a name, valid email, role, and monthly salary.');
  if(email===auth.bootstrap.email||state.employees.some(person=>person.email===email&&person.id!==employee?.id))invalid('This email is already in use.');
  if(action.id&&!employee)invalid('Employee not found.');
  if(!employee&&!passwordHash)invalid('A password is required for a new employee.');
  const fields={name,email,role:action.role,salary,active:action.active===true};
  if(employee){
    if(passwordHash||employee.role!==fields.role||employee.active!==fields.active||employee.email!==fields.email)employee.version++;
    Object.assign(employee,fields,passwordHash?{passwordHash}:{});
  }else{
    state.employees.push({id:randomUUID(),...fields,passwordHash,version:1});
  }
}
function recordPayroll(state,action) {
  const employee=state.employees.find(person=>person.id===action.id);
  const amount=Number(action.amount),period=text(action.period,7);
  if(!employee||!Number.isSafeInteger(amount)||amount<=0||amount>100000000||!methods.includes(action.method)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(period))invalid('Select an employee, pay period, amount, and payment method.');
  if(state.payroll.some(entry=>entry.employee===employee.id&&entry.period===period))invalid('A salary payment is already recorded for this employee and pay period.');
  state.payroll.unshift({id:randomUUID(),employee:employee.id,name:employee.name,amount,period,method:action.method,date:day()});
}
function authorize(req,state,auth,kind) {
  const session=auth.read(req,kind);
  if(kind==='guest')return session&&state.bookings.find(stay=>stay.id===session.id&&stay.status==='Checked in'&&stay.codeDigest===session.version);
  const account=session?.id==='bootstrap'?auth.bootstrap:state.employees.find(person=>person.id===session?.id);
  return account?.active&&account.version===session?.version?account:null;
}

export async function hotelApplication(req,store,env,client) {
  const auth=access(env);
  const url=new URL(req.url);
  const action=req.method==='POST'?await req.json().catch(()=>null):null;
  if(req.method==='POST'&&(!action||typeof action.type!=='string'))return json({error:'Invalid request.'},400);
  const kind=(action?.scope??url.searchParams.get('scope'))==='guest'?'guest':'staff';
  if(action?.type==='logout')return json({},200,auth.cookie(kind,null));
  if(action?.type==='login') {
    const attempt=await store.attempt(auth.attemptKey(kind,client));
    if(attempt>20)return json({error:'Too many sign-in attempts. Try again in 10 minutes.'},429);
    const {state}=await getRecord(store,env);
    if(kind==='guest') {
      const room=Number(action.room),code=text(action.code,60);
      const stay=state.bookings.find(item=>item.room===room&&item.status==='Checked in');
      if(!stay||!auth.codeMatches(stay.id,code,stay.codeDigest))return json({error:'Room or stay code is invalid. Ask reception for your current code.'},401);
      return json(guestView(state,stay),200,auth.cookie('guest',{id:stay.id,version:stay.codeDigest}));
    }
    const email=text(action.email,254).toLowerCase(),password=action.password;
    if(typeof password!=='string'||!password||password.length>256)return json({error:'Email or password is incorrect.'},401);
    const account=email===auth.bootstrap.email?auth.bootstrap:state.employees.find(employee=>employee.email===email);
    const match=account?.id==='bootstrap'?auth.bootstrapMatches(password):await verifyPassword(password,account?.passwordHash);
    if(!account?.active||!match)return json({error:'Email or password is incorrect.'},401);
    return json(staffView(state,account),200,auth.cookie('staff',{id:account.id,version:account.version}));
  }

  if(!auth.read(req,kind))return json({error:'Sign in to continue.'},401);
  let passwordHash;
  for(let attempt=0;attempt<5;attempt++){
    const record=await getRecord(store,env),state=record.state;
    const subject=authorize(req,state,auth,kind);
    if(!subject)return json({error:kind==='guest'?'Your stay access has ended. Contact reception.':'Your session has ended. Sign in again.'},401,auth.cookie(kind,null));
    const view=()=>kind==='guest'?guestView(state,subject):staffView(state,subject);
    if(req.method==='GET')return json(view());
    if(kind==='guest'&&action.type!=='request'||kind==='staff'&&!(subject.role==='admin'?adminActions:subject.role==='front-desk'?deskActions:new Set()).has(action.type)) {
      return json({error:'Your role cannot perform this action.'},403);
    }
    let issued;
    try {
      if(kind==='guest'){
        change(state,action,subject);
      }else if(action.type==='employee'){
        if(action.password){
          if(typeof action.password!=='string'||action.password.length<14||action.password.length>256)invalid('Use a password of 14–256 characters.');
          passwordHash??=await hashPassword(action.password);
        }
        editEmployee(state,action,auth,passwordHash);
      }else if(action.type==='payroll'){
        recordPayroll(state,action);
      }else{
        if(action.type!=='guest-code')change(state,action,null);
        const stay=action.type==='create'&&action.walkIn?state.bookings[0]:
          ['checkin','guest-code'].includes(action.type)?state.bookings.find(item=>item.id===action.id):null;
        if(action.type==='guest-code'&&stay?.status!=='Checked in')invalid('Only a checked-in guest can receive a stay code.');
        if(stay){
          const code=auth.freshCode();
          stay.codeDigest=auth.digestCode(stay.id,code);
          issued={id:stay.id,room:stay.room,code};
        }
      }
    }catch(error){return json({error:error.message},400);}
    if(await store.save(recordId,record.revision,{state,revision:record.revision+1})){
      return json(issued?{...view(),issued}:view());
    }
  }
  return json({error:'Another update is being saved. Please try again.'},409);
}
