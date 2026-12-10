'use strict';
const app=document.querySelector('#app'), dialog=document.querySelector('#dialog');
const guestOnly=location.pathname==='/guest';
const rolePaths={admin:'/admin',owner:'/owner',manager:'/manager','front-desk':'/front-desk'};
const icons={
 home:'M3 10 12 3l9 7v10H3z M9 20v-7h6v7',
 bed:'M3 19V7m18 12v-7H3m3 0V8h5v4m2-3h5a3 3 0 0 1 3 3',
 calendar:'M4 6h16v15H4z M4 10h16m-12-7v5m8-5v5',
 bell:'M5 16h14l-2-3V9a5 5 0 0 0-10 0v4zm5 4h4',
 settings:'M4 6h16M4 12h16M4 18h16 M8 4v4m8 2v4m-7 2v4',
 plus:'M12 5v14M5 12h14',
 phone:'M7 2h10v20H7z M11 18h2',
 hotel:'M4 21V8h16v13M8 8V3h8v5m-4 6v7M2 21h20',
 key:'M14 4a5 5 0 1 1-3 9l-6 6H2v-3l6-6a5 5 0 0 1 6-6z M15 8h.01',
 chart:'M4 20h16M6 17v-5m6 5V8m6 9V4',
 cash:'M3 6h18v12H3z M8 12h.01m8 0h.01 M12 10v4',
 dining:'M5 3v7m3-7v7m3-7v7m-6 0q3 3 6 0m-3 2v9m10-18q-4 4-4 10h4m0-10v18',
 close:'m6 6 12 12M18 6 6 18',
 cart:'M3 4h2l2 11h11l3-8H6m3 13h.01m8 0h.01'
};
const icon=name=>`<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]??icons.bell}"/></svg>`;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=value=>'PKR '+Number(value).toLocaleString('en-PK');
const slug=value=>value.toLowerCase().replaceAll(' ','-');
const pill=value=>`<span class="pill ${slug(value)}">${esc(value)}</span>`;
const btn=(label,action,kind='',attrs='')=>`<button type="button" class="btn ${kind}" data-action="${action}" ${attrs}>${label}</button>`;
const option=(name,value=name,selected='')=>`<option value="${esc(value)}" ${String(value)===String(selected)?'selected':''}>${esc(name)}</option>`;
const today = offset => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+(offset??0)*86400000));
const dateLabel=date=>new Date(date+'T12:00:00Z').toLocaleDateString('en-GB',{month:'short',day:'numeric',timeZone:'Asia/Karachi'});
const currentDate=new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',timeZone:'Asia/Karachi'});
const fullName=(name)=>name.split(/\s+/).slice(0,2).map(n=>n[0]).join('');
const dataId=id=>`data-id="${esc(id)}"`;
const navItems=[['Overview','home'],['Room Board','bed'],['Reservations','calendar'],['Service Queue','bell']];
const categories=['Dining','Amenities','Housekeeping','Maintenance','Reception'];
const statusList=['Ready','Occupied','Cleaning','Out of service'];
let state, user, page='Overview', overviewTab='Arrivals', roomFilter='All rooms', dept='All departments', requestStatus='Open', query='', guestTab='Dining', guestState, toastTimer, submitting=false, loadingPoll=false;
let cart=[];
let adminState, adminPeriod='Today', adminTab='Employees', signedIn=false;
function note(message) {
 document.querySelector('#toast').textContent=message;
 clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>document.querySelector('#toast').textContent='',3300);
}
async function api(method='GET',action,guest=guestOnly) {
 const scope=guest?'guest':'staff';
 const response=await fetch('/api/hotel?scope='+scope,{
  method,headers:action?{'Content-Type':'application/json'}:{},
  ...(action?{body:JSON.stringify({...action,scope})}:{})
 });
 const data=await response.json().catch(()=>({error:'The hotel workspace is temporarily unavailable.'}));
 if(!response.ok)throw Object.assign(new Error(data.error),{status:response.status});
 return data;
}
function accept(data){
 if(guestOnly){guestState=data;}
 else{
  user=data.user;
  if(['owner','manager'].includes(user.role))adminState=data.state;
  else state=data.state;
  if(location.pathname!==rolePaths[user.role])history.replaceState(null,'',rolePaths[user.role]);
 }
 signedIn=true;
}
function brand(subtitle='Hotel operations') {
 return `<div class="brand"><div class="brandmark">${icon('hotel')}</div><div>Juniper House<small>${subtitle}</small></div></div>`;
}
const openRequests=()=>state.requests.filter(r=>['Received','In progress'].includes(r.status));
const arriving=()=>state.bookings.filter(b=>b.status==='Reserved'&&b.arrival<=today());
const departing=()=>state.bookings.filter(b=>b.status==='Checked in'&&b.departure<=today());
const activeStays=()=>state.bookings.filter(b=>b.status==='Checked in');
const metric=(label,value,sub,figure)=>`<article class="metric"><div class="metric-top">${label}<span class="tile-ico">${icon(figure)}</span></div><strong>${value}</strong><p>${sub}</p></article>`;
function segmented(values,active,action) {
 return `<div class="seg">${values.map(value=>`<button type="button" data-action="${action}" ${dataId(value)} aria-pressed="${value===active}">${esc(value)}</button>`).join('')}</div>`;
}
function bookingTable(bookings,compact=false) {
 if(!bookings.length)return '<p class="empty">No stays match this view.</p>';
 return `<div class="table-scroll"><table><thead><tr><th>Guest</th><th>Room</th><th>${compact?'Status':'Stay dates'}</th><th><span class="meta">Action</span></th></tr></thead><tbody>${bookings.map(b=>`<tr><td><div class="person"><span class="avatar" aria-hidden="true">${esc(fullName(b.name))}</span><div><strong>${esc(b.name)}</strong><span class="meta">#JH-${b.id} · ${b.guests} ${b.guests===1?"guest":"guests"}</span></div></div></td><td>${b.room?'Room '+b.room:esc(b.type)}</td><td>${compact?pill(b.status):`${dateLabel(b.arrival)} – ${dateLabel(b.departure)} <br>${pill(b.status)}`}</td><td>${btn(b.status==='Reserved'?'Check in':b.status==='Checked in'?'View stay':'Receipt','stay','small',dataId(b.id))}</td></tr>`).join('')}</tbody></table></div>`;
}
function overview() {
 const occupied=activeStays().length;
 const ready=state.rooms.filter(r=>r.status==='Ready').length;
 const counts=[metric('Occupied rooms',occupied,'of '+state.rooms.length+' total rooms','bed'),metric('Arrivals',arriving().length,'Guests awaiting check-in','key'),metric('Departures',departing().length,'Guests due to check out','calendar'),metric('Open requests',openRequests().length,'Waiting or in progress','bell')];
 const bookings={'Arrivals':arriving(),'Departures':departing(),'In-house':activeStays()}[overviewTab];
 return `<div class="hero"><div><div class="meta">${esc(currentDate)}</div><h2>${ready} ${ready===1?'room':'rooms'} ready for check-in</h2><p>View room availability and see which rooms are being cleaned.</p></div>${btn('Open room board','nav','',dataId('Room Board'))}</div>
 <section class="metrics" aria-label="Front desk counts">${counts.join('')}</section>
 <div class="dashboard"><section class="panel"><div class="panel-head"><div><h2>Guest movements</h2><p class="meta">Today at the front desk</p></div>${segmented(['Arrivals','Departures','In-house'],overviewTab,'overview-tab')}</div>${bookingTable(bookings,true)}</section>
 <section class="panel"><div class="panel-head"><div><h2>Service queue</h2><p class="meta">Open guest requests</p></div><button class="link" data-action="nav" data-id="Service Queue">View queue</button></div><div class="rows">${openRequests().slice(0,5).map(r=>`<div class="queue-row"><div><h3>${esc(r.items.map(i=>i.name).join(', '))}</h3><p class="meta">Room ${r.room} · ${esc(r.department)}</p></div>${pill(r.status)}</div>`).join('')||'<p class="empty">All requests are up to date.</p>'}</div></section></div>`;
}
function rooms() {
 return `<div class="filters">${segmented(['All rooms',...statusList],roomFilter,'room-filter')}</div>${[...new Set(state.rooms.map(r=>Math.floor(r.number/100)))].map(floor=>{
  const list=state.rooms.filter(r=>Math.floor(r.number/100)===floor&&(roomFilter==='All rooms'||r.status===roomFilter));
  return list.length?`<section class="floor"><h2>Floor ${floor}</h2><div class="room-grid">${list.map(r=>`<button class="room-card" data-action="room" ${dataId(r.number)}><strong>${r.number}</strong><span class="meta">${esc(r.type)} · ${money(r.rate)}</span>${pill(r.status)}</button>`).join('')}</div></section>`:'';
 }).join('')||'<p class="empty">No rooms match this status.</p>'}`;
}
function reservations() {
 return `<div class="filters"><input type="search" id="reservation-search" placeholder="Search guest, room, or booking ID" aria-label="Search reservations" value="${esc(query)}"></div><section class="panel" id="reservation-list">${filteredReservations()}</section>`;
}
function filteredReservations() {
 const needle=query.trim().toLowerCase();
 return bookingTable(state.bookings.filter(b=>[b.name,b.room,b.type,b.status,'#JH-'+b.id].join(' ').toLowerCase().includes(needle)));
}
const isActiveRequest=r=>['Received','In progress'].includes(r.status);
const requestTotal=r=>r.items.reduce((sum,i)=>sum+i.price*i.quantity,0);
function requestCard(r,guest=false) {
 return `<article class="card"><div class="cardtop"><div><h3>${guest?esc(r.department):'Room '+r.room+' · '+esc(r.department)}</h3><p class="meta">${new Date(r.created).toLocaleTimeString('en-PK',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Karachi'})}</p></div>${pill(r.status)}</div>
 <ul>${r.items.map(i=>`<li>${i.quantity} × ${esc(i.name)}${[...i.options,i.details].filter(Boolean).length?`<div class="meta">${esc([...i.options,i.details].filter(Boolean).join(' · '))}</div>`:''}</li>`).join('')}</ul>
 ${r.note?`<p>${esc(r.note)}</p>`:''}${r.reason?`<p>${esc(r.reason)}</p>`:''}<strong>${requestTotal(r)?money(requestTotal(r)):'Complimentary request'}</strong>
 ${!guest&&isActiveRequest(r)?`<div class="actions">${r.status==='Received'?btn('Start','request-start','small',dataId(r.id)):''}${btn('Complete','request-complete','small primary',dataId(r.id))}${btn('Decline','decline','small',dataId(r.id))}</div>`:''}</article>`;
}
function queue() {
 const list=state.requests.filter(r=>(dept==='All departments'||r.department===dept)&&(requestStatus==='All'||(requestStatus==='Open'?isActiveRequest(r):!isActiveRequest(r))));
 return `<div class="filters"><select aria-label="Department" id="department">${['All departments','Kitchen','Housekeeping','Maintenance','Reception'].map(d=>option(d,d,dept)).join('')}</select>${segmented(['Open','Closed','All'],requestStatus,'request-filter')}</div>${list.length?`<div class="request-grid">${list.map(r=>requestCard(r)).join('')}</div>`:'<section class="panel"><p class="empty">No requests match these filters.</p></section>'}`;
}
function settings() {
 return `<section class="panel"><div class="table-scroll"><table><thead><tr><th>Item</th><th>Department</th><th>Price</th><th>Service hours</th><th>Guest availability</th><th></th></tr></thead><tbody>${state.catalog.map(i=>`<tr><td><strong>${esc(i.name)}</strong></td><td>${esc(i.department)}</td><td>${i.price?money(i.price):'Complimentary'}</td><td>${esc(i.hours||'Any time')}</td><td>${i.available?'Available':'Unavailable'}</td><td>${btn('Edit','edit-item','small',dataId(i.id))}</td></tr>`).join('')}</tbody></table></div></section>`;
}
const pageIntro={
 'Overview':['Front Desk','Track arrivals, room availability, and guest requests.'],
 'Room Board':['Room Board','Manage room status and open an occupied room’s stay.'],
 'Reservations':['Reservations','Find bookings, register walk-ins, and check guests in or out.'],
 'Service Queue':['Service Queue','Manage requests from guest rooms across hotel departments.'],
 'Service Settings':['Service Settings','Manage the menu, prices, and availability guests see.']
};
function renderStaff() {
 const [title,intro]=pageIntro[page];
 const content={'Overview':overview,'Room Board':rooms,'Reservations':reservations,'Service Queue':queue,'Service Settings':settings}[page]();
 app.innerHTML=`<div class="shell"><aside class="sidebar">${brand()}<nav class="nav" aria-label="Hotel workspace">${navItems.map(([label,symbol])=>`<button data-action="nav" ${dataId(label)} ${label===page?'aria-current="page"':''}>${icon(symbol)}${label}${label==='Service Queue'&&openRequests().length?`<span class="counter">${openRequests().length}</span>`:''}</button>`).join('')}</nav><div class="sidebar-bottom property"><span>Peshawar, Pakistan</span></div></aside>
 <main><header class="top"><div class="crumb">Operations / <strong>${esc(page)}</strong></div><div class="top-right">${btn('Sign out','logout','small')}<div class="avatar" title="${esc(user.name)}">${esc(fullName(user.name))}</div></div></header>
 <div class="wrap"><div class="lead"><div><h1>${title}</h1><p>${intro}</p></div>${['Overview','Reservations'].includes(page)?`<div class="actions">${page==='Overview'?btn(icon('cash')+' Record expense','expense-form'):''}${btn('New reservation','new-booking')}${btn(icon('plus')+' New walk-in','new-walkin','primary')}</div>`:''}</div>${content}</div></main></div>`;
}
function renderGuest() {
 if(!guestState)return;
 const {booking,catalog,requests}=guestState;
 const items=catalog.filter(i=>i.category===guestTab);
 const quantity=cart.reduce((sum,i)=>sum+i.quantity,0);
 const amount=cart.reduce((sum,i)=>sum+i.price*i.quantity,0);
 app.innerHTML=`<div class="guest-layout"><header class="guest-header"><div class="guest-bar">${brand('Guest services')}${btn('Sign out','logout','small')}</div></header><main class="guest-wrap">
 <div class="hero"><div><div class="meta">Room ${booking.room}</div><h2>Welcome, ${esc(booking.name)}</h2><p>Order something to eat or request help from your room.</p></div></div>
 ${segmented([...categories,'My requests'],guestTab,'guest-tab')}
 ${guestTab==='My requests'?`<h2>Your requests</h2><div class="item-grid">${requests.map(r=>requestCard(r,true)).join('')||'<p class="muted">Your requests will appear here.</p>'}</div>`:`<h2>${guestTab==='Dining'?'In-room dining':esc(guestTab)}</h2><div class="item-grid">${items.map(i=>`<article class="card"><div class="cardtop"><h3>${esc(i.name)}</h3><strong class="nowrap">${i.price?money(i.price):'Complimentary'}</strong></div><p>${esc(i.description)}</p>${i.hours?`<p class="meta">${esc(i.hours)}</p>`:''}${btn(i.available?'Select':'Unavailable','choose-item','small',dataId(i.id)+(i.available?'':' disabled'))}</article>`).join('')}</div>`}
 ${quantity?`<div class="order-summary"><div><strong>${quantity} ${quantity===1?'item':'items'}</strong><div class="meta">${amount?money(amount):'Complimentary'}</div></div>${btn(icon('cart')+' Review request','basket','primary')}</div>`:''}</main></div>`;
}
function moneyCard(label,value,caption,symbol){
 return `<div class="admin-money"><div class="metric-top">${esc(label)}<span class="tile-ico">${icon(symbol)}</span></div><strong>${money(value)}</strong><p class="meta">${esc(caption)}</p></div>`;
}
function adminRoomList(rooms,stays) {
 const floors=[...new Set(rooms.map(room=>Math.floor(room.number/100)))];
 return floors.map(floor=>`<div class="admin-floor"><h3>Floor ${floor}</h3><div class="admin-rooms">${rooms.filter(room=>Math.floor(room.number/100)===floor).map(room=>{
  const stay=stays.find(stay=>stay.room===room.number&&stay.status==='Checked in');
  return `<article class="admin-room"><div><strong>${room.number}</strong> ${pill(room.status)}</div><p>${esc(stay?.name??room.type)}</p><span class="meta">${money(room.rate)} per night</span></article>`;
 }).join('')}</div></div>`).join('');
}
function movementSection(title,stays,empty){
 return `<section class="admin-movements"><h3>${title} <span>${stays.length}</span></h3>${stays.length?`<ul>${stays.map(stay=>`<li><strong>${esc(stay.name)}</strong><span class="meta">${stay.room?'Room '+stay.room:esc(stay.type)}</span></li>`).join('')}</ul>`:`<p class="meta">${empty}</p>`}</section>`;
}
function renderAdmin(){
 const title=user.role==='owner'?'Owner Dashboard':'Main Manager Dashboard';
 document.title='Juniper House | '+title;
 const {rooms,stays,ledger,outstanding,openRequests}=adminState;
 const day=today();
 const inHouse=stays.filter(stay=>stay.status==='Checked in');
 const arrived=stays.filter(stay=>['Checked in','Checked out'].includes(stay.status)&&(stay.checkedInOn??stay.arrival)===day);
 const checkedOut=stays.filter(stay=>stay.status==='Checked out'&&(stay.checkedOutOn??stay.departure)===day);
 const arrivals=stays.filter(stay=>stay.status==='Reserved'&&stay.arrival<=day);
 const departures=inHouse.filter(stay=>stay.departure<=day);
 const entries=ledger.filter(entry=>adminPeriod==='All activity'||(adminPeriod==='Today'?entry.date===day:entry.date>=today(-6)&&entry.date<=day));
 const inAmount=entries.filter(entry=>entry.direction==='in').reduce((sum,entry)=>sum+entry.amount,0);
 const outAmount=entries.filter(entry=>entry.direction==='out').reduce((sum,entry)=>sum+entry.amount,0);
 const finance=`<section class="panel admin-panel"><div class="panel-head"><div><h2>Money in and out</h2><p class="meta">Recorded payments and expenses</p></div>${segmented(['Today','Last 7 days','All activity'],adminPeriod,'admin-period')}</div>
 <div class="admin-finance">${moneyCard('Money in',inAmount,'Payments recorded at checkout','cash')}${moneyCard('Money out',outAmount,'Expenses recorded by front desk','cash')}${moneyCard('Net movement',inAmount-outAmount,'Payments minus expenses','chart')}${moneyCard('Open room bills',outstanding,'Current unpaid stay charges','calendar')}</div>
 <div class="admin-ledger"><h3>Transactions</h3>${entries.length?`<ul>${entries.map(entry=>`<li><div><strong>${esc(entry.description)}</strong><small>${dateLabel(entry.date)} · ${esc(entry.method)}</small></div><span class="${entry.direction==='in'?'money-in':'money-out'}">${entry.direction==='in'?'+':'−'}${money(entry.amount)}</span></li>`).join('')}</ul>`:'<p class="meta">No recorded transactions in this period.</p>'}</div></section>`;
 const operations=`<section class="panel admin-panel"><div class="panel-head"><div><h2>Today’s guest movements</h2><p class="meta">Check-ins, checkouts, and stays still due</p></div></div>
 <div class="admin-activity">${movementSection('Checked in',arrived,'No check-ins recorded today.')}${movementSection('Checked out',checkedOut,'No checkouts recorded today.')}${movementSection('Expected arrivals',arrivals,'No arrivals waiting.')}${movementSection('Due to check out',departures,'No departures due.')}</div></section>
 <section class="panel admin-panel"><div class="panel-head"><div><h2>Room service activity</h2><p class="meta">Recent requests by room and department</p></div></div>
 <div class="admin-ledger">${adminState.requests.length?`<ul>${adminState.requests.slice(0,15).map(item=>`<li><div><strong>Room ${item.room} · ${esc(item.department)}</strong></div>${pill(item.status)}</li>`).join('')}</ul>`:'<p class="meta">No requests recorded.</p>'}</div></section>`;
 app.innerHTML=`<div class="admin-layout"><header class="guest-header"><div class="guest-bar admin-bar">${brand(roleLabels[user.role])}${btn('Sign out','logout','small')}</div></header>
 <main class="admin-wrap"><div class="lead"><div><h1>${title}</h1><p>${esc(currentDate)} · ${rooms.length} rooms · ${openRequests} open service ${openRequests===1?'request':'requests'}</p></div></div>
 <section class="metrics admin-counts" aria-label="Current room status">
 ${metric('Available',rooms.filter(room=>room.status==='Ready').length,'Ready for check-in','key')}${metric('Occupied',inHouse.length,'Guests in-house','bed')}${metric('Awaiting cleaning',rooms.filter(room=>room.status==='Cleaning').length,'Housekeeping needed','bell')}${metric('Out of service',rooms.filter(room=>room.status==='Out of service').length,'Unavailable rooms','settings')}</section>
 ${user.role==='owner'?finance+operations:operations+finance}
 <section class="panel admin-panel"><div class="panel-head"><div><h2>All rooms</h2><p class="meta">Current room status, guest, and nightly rate</p></div></div><div class="admin-roomboard">${adminRoomList(rooms,stays)}</div></section>
 </main></div>`;
}
const roleLabels={admin:'Admin', owner:'Owner', manager:'Main Manager','front-desk':'Front Desk'};
function renderLogin(message=''){
 document.title=guestOnly?'Juniper House | Guest Sign-in':'Juniper House | Staff Sign-in';
 const room=Number(new URLSearchParams(location.search).get('room'));
 const roomValid=Number.isSafeInteger(room)&&room>0&&room<=99999;
 const fields=guestOnly
  ? (roomValid?input('room',`type="hidden" value="${room}"`)+field('Stay code',input('code','required maxlength="60" autocomplete="one-time-code" autocapitalize="none"')):'<p>Scan the QR code in your room to open its sign-in page.</p>')
  : field('Work email',input('email','type="email" required maxlength="254" autocomplete="username"'))+
    field('Password',input('password','type="password" required maxlength="256" autocomplete="current-password"'));
 app.innerHTML=`<header class="guest-header"><div class="guest-bar">${brand(guestOnly?'Guest services':'Staff access')}</div></header>
 <main class="auth-wrap"><section class="panel auth-panel"><h1>${guestOnly&&roomValid?'Room '+room:guestOnly?'Guest sign-in':'Staff sign-in'}</h1>
 <p class="muted">${guestOnly?'Use the stay code given to you at check-in.':'Your account opens the workspace for your role.'}</p>
 <form class="form" data-form="login">${fields}<p class="error" role="alert">${esc(message)}</p>
 ${!guestOnly||roomValid?'<button type="submit" class="btn primary">Sign in</button>':''}</form></section></main>`;
}
function renderHR(){
 document.title='Juniper House | Admin';
 const tabs=['Employees','Payroll','Room Settings','Service Settings'];
 let content='';
 if(adminTab==='Employees'){
  content=`<div class="lead"><div><h1>Employees</h1><p>Manage staff accounts, access, and monthly salaries.</p></div>${btn(icon('plus')+' Add employee','employee-form','primary')}</div>
  ${state.employees.length?`<div class="request-grid">${state.employees.map(person=>`<article class="card"><div class="cardtop"><h3>${esc(person.name)}</h3><span class="pill ${person.active?'ready':'out-of-service'}">${person.active?'Active':'Inactive'}</span></div>
  <p>${esc(roleLabels[person.role])} · ${esc(person.email)}</p><strong>${money(person.salary)} / month</strong><div class="actions">${btn('Edit employee','employee-form','small',dataId(person.id))}${btn('Record salary','payroll-form','small',dataId(person.id))}</div></article>`).join('')}</div>`:'<section class="panel"><p class="empty">Add your first employee account.</p></section>'}`;
 }else if(adminTab==='Payroll'){
  content=`<div class="lead"><div><h1>Payroll</h1><p>Review recorded salary payments.</p></div></div><section class="panel">
  ${state.payroll.length?`<div class="table-scroll"><table><thead><tr><th>Employee</th><th>Pay period</th><th>Recorded</th><th>Method</th><th>Amount</th></tr></thead><tbody>${state.payroll.map(entry=>`<tr><td>${esc(entry.name)}</td><td>${esc(entry.period)}</td><td>${dateLabel(entry.date)}</td><td>${esc(entry.method)}</td><td>${money(entry.amount)}</td></tr>`).join('')}</tbody></table></div>`:'<p class="empty">No salaries have been recorded. Open an employee to record a payment.</p>'}</section>`;
 }else if(adminTab==='Room Settings'){
  content=`<div class="lead"><div><h1>Room Settings</h1><p>Manage room numbers, room types, and nightly rates.</p></div>${btn(icon('plus')+' Add room','room-settings-form','primary')}</div>
  <div class="room-grid">${state.rooms.map(room=>`<button class="room-card" data-action="room-settings-form" ${dataId(room.number)}><strong>${room.number}</strong><span>${esc(room.type)} · ${money(room.rate)}</span></button>`).join('')}</div>`;
 }else{
  content=`<div class="lead"><div><h1>Service Settings</h1><p>Set what guests can request and how much it costs.</p></div></div>${settings()}`;
 }
 app.innerHTML=`<header class="guest-header"><div class="guest-bar admin-bar">${brand('Administration')}${btn('Sign out','logout','small')}</div></header><main class="admin-wrap">${segmented(tabs,adminTab,'admin-tab')}${content}</main>`;
}
function employeeModal(id){
 const employee=state.employees.find(person=>person.id===id);
 const isNew=!employee;
 modal(isNew?'Add employee':'Edit '+employee.name,form('employee',id,
 field('Full name',input('name',`required maxlength="85" value="${esc(employee?.name)}"`))+
 field('Work email',input('email',`type="email" required maxlength="254" value="${esc(employee?.email)}"`))+
 field('Access role',select('role',Object.entries(roleLabels).map(([value,label])=>option(label,value,employee?.role||'front-desk')).join(''),true))+
 field('Monthly salary in PKR',input('salary',`type="number" min="0" max="100000000" required value="${employee?.salary??0}"`))+
 field(isNew?'Initial password (14+ characters)':'New password (leave blank to keep current)',input('password',`type="password" minlength="14" maxlength="256" autocomplete="new-password" ${isNew?'required':''}`))+
 `<label class="field mid"><input type="checkbox" name="active" ${isNew||employee.active?'checked':''}>Sign-in enabled</label>`,
 isNew?'Add employee':'Save changes'));
}
function payrollModal(id){
 const employee=state.employees.find(person=>person.id===id);
 if(!employee)return;
 modal('Record salary · '+employee.name,form('payroll',id,
 field('Pay period',input('period',`type="month" required value="${today().slice(0,7)}"`))+
 field('Amount paid in PKR',input('amount',`type="number" min="1" max="100000000" required value="${employee.salary||''}"`))+
 field('Payment method',select('method',['Cash','Card','Bank transfer'].map(method=>option(method)).join(''),true)),
 'Record payment'));
}
function roomSettingsModal(id){
 const room=state.rooms.find(item=>item.number===Number(id));
 modal(room?'Edit room '+room.number:'Add room',form('room-settings',null,
 field('Room number',input('room',`type="number" required min="1" max="99999" value="${room?.number??''}" ${room?'readonly':''}`))+
 field('Room type',input('roomType',`required maxlength="40" value="${esc(room?.type)}"`))+
 field('Nightly rate in PKR',input('rate',`type="number" min="1" max="1000000" required value="${room?.rate??''}"`)),
 room?'Save room':'Add room'));
 if(room)dialog.querySelector('.dialog-end').insertAdjacentHTML('afterbegin',btn('Open room QR','room-qr','small',dataId(room.number)));
}

function render(){
 if(guestOnly)renderGuest();
 else if(user.role==='admin')renderHR();
 else if(user.role==='owner'||user.role==='manager')renderAdmin();
 else renderStaff();
}

function modal(title,body){
 dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2>${btn(icon('close'),'close','small','aria-label="Close dialog"')}</div><div class="dialog-body">${body}</div>`;
 if(!dialog.open)dialog.showModal();
}
const form=(type,id,fields,submit)=>`<form class="form" data-form="${type}" ${id?dataId(id):''}>${fields}<p class="error" role="alert"></p><div class="dialog-end">${btn('Cancel','close')}<button type="submit" class="btn primary">${submit}</button></div></form>`;
const field=(label,input)=>`<label class="field">${label}${input}</label>`;
const select=(name,options,required=false)=>`<select name="${name}" ${required?'required':''}>${options}</select>`;
const input=(name,attrs='')=>`<input name="${name}" ${attrs}>`;
const roomsOf=(type)=>state.rooms.filter(r=>r.type===type&&r.status==='Ready');
const roomOptions=type=>option('Select a room','')+roomsOf(type).map(r=>option('Room '+r.number+' · '+money(r.rate),r.number)).join('');
function bookingModal(walkIn) {
 const types=[...new Set(state.rooms.map(r=>r.type))];
 modal(walkIn?'New walk-in':'New reservation',form('create',null,
 field('Guest name',input('name','required maxlength="85" autocomplete="off"'))+
 `<div class="form-grid">${field('Room type',select('roomType',types.map(t=>option(t)).join(''),true))}${field('Guests',input('guests','type="number" min="1" max="8" value="1" required'))}
 ${field('Arrival',input('arrival',`type="date" value="${today()}" required`))}${field('Departure',input('departure',`type="date" value="${today(1)}" required`))}</div>`+
 (walkIn?field('Ready room',select('room',roomOptions(types[0]),true))+input('walkIn','type="hidden" value="true"'):''),
 walkIn?'Check in guest':'Save reservation'));
}
function showGuestLink(stay,issued){
 const url=new URL('/guest',location.origin);
 url.searchParams.set('room',stay.room);
 modal('Room '+stay.room+' guest access',`<div class="form"><p>Print this room QR once. Give the stay code to this guest separately.</p><div id="guest-qr" class="qr" role="img" aria-label="Permanent QR for this room"></div>
 ${field('Permanent room link',`<input readonly value="${esc(url.href)}">`)}
 ${issued?field('Stay code · Share only with this guest',`<input id="issued-code" readonly value="${esc(issued.code)}">`):stay.id?'<p class="meta">Issuing a new code signs the guest out of their existing sessions.</p>':''}
 <div class="dialog-end">${btn('Print room QR','print-room-qr','small')}${!issued&&stay.id?btn('Issue new stay code','new-guest-code','primary',dataId(stay.id)):btn('Close','close','primary')}</div></div>`);
 if(window.makeGuestQr)document.querySelector('#guest-qr').innerHTML=window.makeGuestQr(url.href);
}
function folio(stay) {
 const room=state.rooms.find(r=>r.number===stay.room);
 const nights=Math.max(1,Math.round((Date.parse(stay.departure)-Date.parse(stay.arrival))/86400000));
 const paid=state.requests.filter(r=>r.booking===stay.id&&r.status==='Completed'&&requestTotal(r)>0);
 const open=state.requests.filter(r=>r.booking===stay.id&&isActiveRequest(r)).length;
 const rate=stay.nightlyRate??room.rate;
 const total=stay.paidAmount??(rate*nights+paid.reduce((sum,r)=>sum+requestTotal(r),0));
 const line=(label,value)=>`<div class="bill-row"><span>${esc(label)}</span><strong>${money(value)}</strong></div>`;
 const receipt=stay.status==='Checked out';
 modal(receipt?'Checkout receipt':'Room '+stay.room+' · Guest stay',`<div class="form"><div><h3>${esc(stay.name)}</h3><p class="meta">#JH-${stay.id} · Room ${stay.room} · ${dateLabel(stay.arrival)} – ${dateLabel(stay.departure)}</p></div>
 <div class="bill">${line('Room · '+nights+' '+(nights===1?'night':'nights'),rate*nights)}${paid.flatMap(r=>r.items.filter(i=>i.price>0).map(i=>line(i.quantity+' × '+i.name,i.quantity*i.price))).join('')}${line('Total',total)}</div>
 ${receipt?`<p>Payment recorded: ${esc(stay.payment)}</p><div class="dialog-end">${btn('Print receipt','print','primary')}</div>`:`${open?'<p class="warning">Complete or decline open requests for this room before checkout.</p>':''}<div class="dialog-end">${btn(icon('phone')+' Guest portal','show-link','',dataId(stay.id))}${btn('Checkout','checkout-form','primary',dataId(stay.id)+(open?' disabled':''))}</div>`}</div>`);
}
function showStay(stay) {
 if(stay.status!=='Reserved') return folio(stay);
 modal('Check in '+stay.name,form('checkin',stay.id,
 `<p class="muted">#JH-${stay.id} · ${esc(stay.type)} · ${dateLabel(stay.arrival)} – ${dateLabel(stay.departure)}</p>`+
 field('Assign ready room',select('room',roomOptions(stay.type),true))+
 (!roomsOf(stay.type).length?'<p class="warning">There are no ready rooms of this type.</p>':''),'Confirm check-in'));
}
function showRoom(number) {
 const room=state.rooms.find(r=>r.number===Number(number));
 const stay=activeStays().find(b=>b.room===room.number);
 if(stay)return folio(stay);
 modal('Room '+room.number,form('room',null,`<p>${esc(room.type)} · ${money(room.rate)} per night</p>${input('room',`type="hidden" value="${room.number}"`)}${field('Room status',select('status',statusList.filter(s=>s!=='Occupied').map(s=>option(s,s,room.status)).join(''),true))}${btn('Open room QR','room-qr','small',dataId(room.number))}`,'Save status'));
}
function choose(item) {
 modal(item.name,form('add-item',item.id,`<p>${esc(item.description)}</p><strong>${item.price?money(item.price)+' each':'Complimentary'}</strong>
 ${field('Quantity',input('quantity','class="qty" type="number" min="1" max="20" value="1" required'))}
 ${item.options.map(o=>`<label class="field mid"><input type="checkbox" name="options" value="${esc(o)}">${esc(o)}</label>`).join('')}
 ${field(item.id==='wake'?'Wake-up time':'Instructions',item.id==='wake'?input('details','type="time" required'):`<textarea name="details" rows="2" maxlength="200" ${item.id==='other'?'required':''}></textarea>`)}`,'Add to request'));
}
function basket(){
 if(!cart.length){dialog.close();return;}
 const lines=cart.map((i,index)=>`<div class="basket-line"><div><strong>${i.quantity} × ${esc(i.name)}</strong><p class="meta">${esc([...i.options,i.details].filter(Boolean).join(' · '))} </p></div>${btn('Remove','remove','small',dataId(index))}</div>`).join('');
 const amount=cart.reduce((sum,i)=>sum+i.price*i.quantity,0);
 modal('Review your request',form('place',null,lines+`<strong>${amount?money(amount):'Complimentary'}${amount?' · Added to your room bill after completion':''}</strong>`+field('Additional instructions', '<textarea rows="2" name="note" maxlength="500"></textarea>'),'Send request'));
}
async function mutate(action,message) {
 const result=await api('POST',action,guestOnly);
 accept(result);
 dialog.close();
 render();
 if(message)note(message);
 return result;
}
const stayBy=id=>state.bookings.find(b=>b.id===id);
const actions={
 nav:id=>{page=id;render();window.scrollTo(0,0);},
 'overview-tab':id=>{overviewTab=id;render();},
 'room-filter':id=>{roomFilter=id;render();},
 'request-filter':id=>{requestStatus=id;render();},
 'guest-tab':id=>{guestTab=id;render();},
 'new-booking':()=>bookingModal(false),
 'new-walkin':()=>bookingModal(true),
 stay:id=>showStay(stayBy(id)),
 room:showRoom,
 'show-link':id=>showGuestLink(stayBy(id)),
 'room-qr':id=>showGuestLink({room:Number(id)}),
 'print-room-qr':()=>{dialog.classList.add('print-qr');window.print();dialog.classList.remove('print-qr');},
 'new-guest-code':async id=>{const result=await mutate({type:'guest-code',id});showGuestLink(stayBy(id),result.issued);},
 'checkout-form':id=>modal('Confirm checkout',form('checkout',id,field('Record sample payment',select('payment',option('Cash')+option('Card')+option('Bank transfer'),true)),'Finish checkout')),
 'request-start':id=>mutate({type:'status',id,status:'In progress'},'Request in progress.'),
 'request-complete':id=>mutate({type:'status',id,status:'Completed'},'Request completed.'),
 decline:id=>modal('Decline request',form('decline',id,field('Reason shown to guest','<textarea name="reason" required maxlength="160"></textarea>'),'Decline request')),
 'edit-item':id=>{const i=state.catalog.find(item=>item.id===id);modal(i.name,form('catalog',id,
 field('Price in PKR',input('price',`type="number" min="0" max="100000" value="${i.price}" required`))+
 field('Service hours',input('hours',`placeholder="For example, 7 AM – 11 PM" value="${esc(i.hours)}" maxlength="50"`))+
 `<label class="field mid"><input type="checkbox" name="available" ${i.available?'checked':''}>Available in the guest portal</label>`,'Save changes'));},
 'choose-item':id=>choose(guestState.catalog.find(i=>i.id===id)),
 basket,
 remove:id=>{cart.splice(Number(id),1);render();basket();},
 print:()=>window.print(),
 close:()=>dialog.close(),
 'admin-tab':id=>{adminTab=id;renderHR();},
 'employee-form':employeeModal,
 'payroll-form':payrollModal,
 'room-settings-form':roomSettingsModal,
 logout:async()=>{await api('POST',{type:'logout'});signedIn=false;cart=[];if(!guestOnly)history.replaceState(null,'','/');renderLogin();},
 'admin-period':id=>{adminPeriod=id;renderAdmin();},
 'expense-form':()=>modal('Record an expense',form('expense',null,
  field('Description',input('description','required maxlength="100" placeholder="For example, linen supplies"'))+
  field('Amount in PKR',input('amount','type="number" min="1" max="10000000" required'))+
  field('Date paid',input('date',`type="date" value="${today()}" max="${today()}" required`))+
  field('Payment method',select('method',option('Cash')+option('Card')+option('Bank transfer'),true)),
  'Record expense'))
};
document.addEventListener('click',async event=>{
 const button=event.target.closest('button[data-action]');
 if(!button||button.disabled||submitting)return;
 const action=actions[button.dataset.action];
 if(!action)return;
 const asynchronous=['request-start','request-complete','new-guest-code','logout'].includes(button.dataset.action);
 if(asynchronous){submitting=true;button.disabled=true;}
 try{await action(button.dataset.id);}catch(error){note(error.message);}
 finally{if(asynchronous){submitting=false;button.disabled=false;}}
});
document.addEventListener('input',event=>{
 if(event.target.id==='reservation-search'){query=event.target.value;document.querySelector('#reservation-list').innerHTML=filteredReservations();}
});
document.addEventListener('change',event=>{
 const target=event.target;
 if(target.id==='department'){dept=target.value;render();}
 if(target.name==='roomType'&&target.form?.elements.walkIn)target.form.elements.room.innerHTML=roomOptions(target.value);
});
document.addEventListener('submit',async event=>{
 const element=event.target;
 if(!element.matches('form[data-form]'))return;
 event.preventDefault();
 if(submitting)return;
 submitting=true;
 const submit=element.querySelector('[type=submit]');
 submit.disabled=true;
 const formData=new FormData(element);
 const data=Object.fromEntries(formData);
 const {form:type,id}=element.dataset;
 try{
  if(type==='login'){
   accept(await api('POST',{type:'login',...data}));render();
  }else if(type==='employee'){
   await mutate({type,id,...data,active:formData.has('active')},'Employee saved.');
  }else if(type==='payroll'){
   await mutate({type,id,...data},'Salary payment recorded.');
   adminTab='Payroll';renderHR();
  }else if(type==='room-settings'){
   await mutate({type,...data},'Room settings saved.');
  }else if(type==='add-item'){
   const item=guestState.catalog.find(i=>i.id===id);
   cart.push({id,name:item.name,price:item.price,quantity:Number(data.quantity),options:formData.getAll('options'),details:data.details??''});
   dialog.close();render();note('Added to your request.');
  }else if(type==='place'){
   guestState=await api('POST',{type:'request',items:cart,note:data.note},true);
   cart=[];guestTab='My requests';dialog.close();render();note('Request sent to hotel staff.');
  }else if(type==='decline'){
   await mutate({type:'status',id,status:'Declined',reason:data.reason},'Request declined.');
  }else if(type==='catalog'){
   await mutate({type,id,...data,available:formData.has('available')},'Service settings saved.');
  }else{
   const messages={create:data.walkIn?'Walk-in checked in.':'Reservation saved.',room:'Room status saved.',checkin:'Guest checked in.',checkout:'Checkout complete.',expense:'Expense recorded.'};
   const result=await mutate({type,id,...data,walkIn:data.walkIn==='true'},messages[type]);
   if(result.issued)showGuestLink(stayBy(result.issued.id),result.issued);
   if(type==='checkout')folio(stayBy(id));
  }
 }catch(error){element.querySelector('.error').textContent=error.message;}
 finally{submitting=false;submit.disabled=false;}
});
async function init(){
 try{accept(await api());render();}
 catch(error){renderLogin(error.status===401?'':error.message);}
 setInterval(async()=>{
  if(!signedIn||dialog.open||submitting||loadingPoll||document.hidden||document.activeElement?.matches('input,textarea,select'))return;
  loadingPoll=true;
  try{
   const prior=guestOnly?guestState:user.role==='owner'||user.role==='manager'?adminState:state;
   const next=await api();
   if(!signedIn||submitting||dialog.open)return;
   const revised=guestOnly?next:next.state;
   if(JSON.stringify(prior)!==JSON.stringify(revised)||(!guestOnly&&JSON.stringify(user)!==JSON.stringify(next.user))){accept(next);render();}
  }catch(error){
   if(error.status===401){signedIn=false;cart=[];renderLogin(error.message);}
  }finally{loadingPoll=false;}
 },5000);
}
init();
