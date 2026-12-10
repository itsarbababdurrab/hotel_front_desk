const catalog = [
  ['chai','Masala chai','Dining',280,'Freshly brewed black tea with aromatic spices.',['Extra milk','Sugar on the side']],
  ['club','Chicken club sandwich','Dining',950,'Grilled chicken, egg and vegetables with fries.',['Extra fries','No mayonnaise']],
  ['karahi','Chicken karahi','Dining',1850,'Tomato, fresh ginger and green chilli. Served with naan.',['Mild spice','Extra naan']],
  ['coffee','Cappuccino','Dining',520,'Espresso topped with steamed milk.',['Extra milk','No sugar']],
  ['breakfast','Breakfast platter','Dining',1250,'Eggs, toast, potatoes and seasonal fruit.',['Scrambled eggs','Fried eggs']],
  ['juice','Fresh orange juice','Dining',490,'Freshly squeezed orange juice.',['No ice']],
  ['water','Bottled water','Amenities',0,'A complimentary bottle of drinking water.',[]],
  ['towels','Extra towels','Amenities',0,'Fresh bath towels delivered to your room.',[]],
  ['toiletries','Toiletries','Amenities',0,'Soap, shampoo, dental kit or shaving kit.',['Dental kit','Shaving kit','Shampoo','Soap']],
  ['bedding','Extra bedding','Amenities',0,'Choose a pillow, blanket or bedsheet.',['Pillow','Blanket','Bedsheet']],
  ['clean','Room cleaning','Housekeeping',0,'Request housekeeping for your room.',[]],
  ['linen','Linen change','Housekeeping',0,'Fresh sheets and pillowcases.',[]],
  ['laundry','Laundry service','Housekeeping',380,'Standard wash and press, priced per garment.',[]],
  ['repair','Maintenance','Maintenance',0,'Ask for help with a room fixture or appliance.',['AC','Wi-Fi','TV','Plumbing','Lighting']],
  ['late','Late checkout','Reception',0,'Ask reception to confirm availability and any charge.',['1 PM','2 PM','3 PM']],
  ['wake','Wake-up call','Reception',0,'Enter the time you would like staff to call.',[]],
  ['luggage','Luggage assistance','Reception',0,'Ask for help collecting or moving bags.',[]],
  ['other','Other request','Reception',0,'Describe what you need and reception will review it.',[]]
].map(([id,name,category,price,description,options])=>({id,name,category,price,description,options,available:true,hours:'',department:category==='Dining'?'Kitchen':category==='Amenities'?'Housekeeping':category}));
const token = () => crypto.randomUUID().replaceAll('-','');
const roomStatus = ['Ready','Occupied','Cleaning','Out of service'];
const required = (value,message) => { if(!value) throw new Error(message); };
const clean = (value,max=160) => typeof value==='string'?value.trim().slice(0,max):'';
function dateKey(date=new Date()) {
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
}
export function seed(sample) {
  const today=dateKey(), tomorrow=dateKey(new Date(Date.now()+86400000)), yesterday=dateKey(new Date(Date.now()-86400000));
  return {
    rooms:[[101,'Standard',6200,0],[102,'Standard',6200,1],[103,'Standard',6200,2],[104,'Standard',6200,0],[201,'Deluxe',8500,1],[202,'Deluxe',8500,0],[203,'Deluxe',8500,1],[204,'Deluxe',8500,0],[301,'Suite',14000,1],[302,'Suite',14000,0],[303,'Suite',14000,2],[304,'Suite',14000,3]].map(([number,type,rate,status])=>({number,type,rate,status:sample?roomStatus[status]:"Ready"})),
    bookings:!sample?[]:[
      ['1001','Ayesha Rahman','Deluxe',null,'Reserved',today,tomorrow,2],
      ['1002','Hamza Khan','Suite',null,'Reserved',today,tomorrow,2],
      ['1003','Sara Ahmed','Standard',null,'Reserved',today,tomorrow,1],
      ['1004','Bilal Shah','Standard',102,'Checked in',yesterday,today,1],
      ['1005','Mariam Ali','Deluxe',201,'Checked in',yesterday,today,2],
      ['1006','Omar Siddiqui','Deluxe',203,'Checked in',yesterday,tomorrow,2],
      ['1007','Zain Malik','Suite',301,'Checked in',yesterday,tomorrow,3]
    ].map(([id,name,type,room,status,arrival,departure,guests])=>({id,name,type,room,status,arrival,departure,guests})),
    requests:!sample?[]:[
      {id:token(),booking:'1006',room:203,department:'Housekeeping',items:[{name:'Extra towels',quantity:2,price:0,options:[]}],note:'Please leave them at the door.',status:'Received',created:Date.now()-300000},
      {id:token(),booking:'1007',room:301,department:'Kitchen',items:[{name:'Masala chai',quantity:2,price:280,options:['Sugar on the side']}],note:'',status:'In progress',created:Date.now()-600000}
    ],
    expenses:[],
    employees:[],
    payroll:[],
    catalog:structuredClone(catalog)
  };
}
export function guestView(state,booking) {
  return {booking:{name:booking.name.split(' ')[0],room:booking.room,status:booking.status},catalog:state.catalog,requests:state.requests.filter(r=>r.booking===booking.id)};
}
function total(request) {
  return request.items.reduce((sum,item)=>sum+item.price*item.quantity,0);
}
function folioTotal(state, stay) {
  const room = state.rooms.find(room => room.number === stay.room);
  const nights = Math.max(1, Math.round((Date.parse(stay.departure) - Date.parse(stay.arrival)) / 86400000));
  const services = state.requests.filter(request => request.booking === stay.id && request.status === 'Completed');
  return (stay.nightlyRate ?? room.rate) * nights + services.reduce((sum, request) => sum + total(request), 0);
}
export function operationsView(state) {
  const stays = state.bookings.map(stay => ({
    id:stay.id, name:stay.name, room:stay.room, type:stay.type, status:stay.status,
    arrival:stay.arrival, departure:stay.departure, checkedInOn:stay.checkedInOn,
    checkedOutOn:stay.checkedOutOn
  }));
  const payments = state.bookings.filter(stay => stay.status === 'Checked out' && stay.payment).map(stay => ({
    id:'payment-'+stay.id, description:'Room '+stay.room+' · '+stay.name,
    date:stay.checkedOutOn ?? stay.departure, time:stay.checkedOutAt ?? 0,
    method:stay.payment, amount:stay.paidAmount ?? folioTotal(state,stay), direction:'in'
  }));
  const ledger = [...payments, ...(state.expenses ?? [])].sort((a,b) => b.date.localeCompare(a.date) || b.time-a.time);
  const outstanding = state.bookings.filter(stay=>stay.status==='Checked in').reduce((sum,stay)=>sum+folioTotal(state,stay),0);
  return {
    rooms:state.rooms, stays, ledger, outstanding,
    openRequests:state.requests.filter(request=>['Received','In progress'].includes(request.status)).length
  };
}
export function change(state,action,booking) {
  const {type}=action;
  if(booking) {
    required(type==='request','This action requires the front desk.');
    required(Array.isArray(action.items)&&action.items.length>0&&action.items.length<=20,'Choose at least one item.');
    const note=clean(action.note,500);
    const groups=new Map();
    for(const line of action.items) {
      const item=state.catalog.find(i=>i.id===line.id);
      required(item?.available,'An item is unavailable. Please update your selection.');
      required(Number.isInteger(line.quantity)&&line.quantity>=1&&line.quantity<=20,'Enter a quantity from 1 to 20.');
      const options=Array.isArray(line.options)?[...new Set(line.options.filter(option=>item.options.includes(option)))]:[];
      const details=clean(line.details,200);
      required(!['other','wake'].includes(item.id)||details||note,'Enter details for your request.');
      const items=groups.get(item.department)??[];
      items.push({name:item.name,price:item.price,quantity:line.quantity,options,details});
      groups.set(item.department,items);
    }
    for(const [department,items] of groups) state.requests.unshift({id:token(),booking:booking.id,room:booking.room,department,items,note,status:'Received',created:Date.now()});
    return;
  }
  const stay=state.bookings.find(b=>b.id===action.id);
  const room=state.rooms.find(r=>r.number===Number(action.room));
  switch(type) {
    case 'expense': {
      const description=clean(action.description,100);
      const amount=Number(action.amount);
      const method=clean(action.method,25);
      const date=clean(action.date,10), parsed=Date.parse(date);
      required(description && Number.isSafeInteger(amount) && amount>0 && amount<=10000000,'Enter a description and an amount from PKR 1 to 10,000,000.');
      required(['Cash','Card','Bank transfer'].includes(method),'Choose a payment method.');
      required(/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0,10)===date && date<=dateKey(),'Enter a valid expense date up to today.');
      state.expenses ??= [];
      state.expenses.unshift({id:token(),description,amount,method,date,time:Date.now(),direction:'out'});
      return;
    }
    case 'create': {
      const name=clean(action.name,85), arrival=clean(action.arrival,10), departure=clean(action.departure,10), guests=Number(action.guests);
      required(name&&state.rooms.some(r=>r.type===action.roomType),'Enter a guest name and room type.');
      required(/^\d{4}-\d{2}-\d{2}$/.test(arrival)&&/^\d{4}-\d{2}-\d{2}$/.test(departure)&&Number.isFinite(Date.parse(arrival))&&Date.parse(departure)>Date.parse(arrival),'Choose valid stay dates.');
      required(Number.isInteger(guests)&&guests>=1&&guests<=8,'Enter a guest count from 1 to 8.');
      if(action.walkIn) required(room?.status==='Ready'&&room.type===action.roomType,'Choose a ready room of the requested type.');
      const id=String(1+Math.max(1000,...state.bookings.map(b=>Number(b.id))));
      state.bookings.unshift({id,name,type:action.roomType,arrival,departure,guests,nightlyRate:action.walkIn?room.rate:undefined,room:action.walkIn?room.number:null,status:action.walkIn?'Checked in':'Reserved',checkedInOn:action.walkIn?dateKey():undefined});
      if(action.walkIn) room.status='Occupied';
      return;
    }
    case 'checkin':
      required(stay?.status==='Reserved'&&room?.status==='Ready'&&room.type===stay.type,'Choose a ready room of the requested type.');
      Object.assign(stay,{room:room.number,nightlyRate:room.rate,status:'Checked in',checkedInOn:dateKey()});
      room.status='Occupied';
      return;
    case 'checkout': {
      required(stay?.status==='Checked in','This stay has already ended.');
      const pending=state.requests.filter(r=>r.booking===stay.id&&['Received','In progress'].includes(r.status));
      required(!pending.length,'Resolve outstanding room requests before checkout.');
      const payment=clean(action.payment,25);
      required(['Cash','Card','Bank transfer'].includes(payment),'Choose a payment method.');
      stay.paidAmount=folioTotal(state,stay);
      stay.status='Checked out';
      delete stay.codeDigest;
      stay.payment=payment;
      stay.checkedOutOn=dateKey();
      stay.checkedOutAt=Date.now();
      state.rooms.find(r=>r.number===stay.room).status='Cleaning';
      return;
    }
    case 'room':
      required(room&&room.status!=='Occupied'&&['Ready','Cleaning','Out of service'].includes(action.status),'This room status is unavailable.');
      room.status=action.status;
      return;
    case 'status': {
      const request=state.requests.find(r=>r.id===action.id);
      const transitions={'Received':['In progress','Completed','Declined'],'In progress':['Completed','Declined']};
      required(request&&transitions[request.status]?.includes(action.status),'This request has already changed.');
      const reason=clean(action.reason,160);
      required(action.status!=='Declined'||reason,'Enter a reason for the guest.');
      Object.assign(request,{status:action.status,reason});
      return;
    }
    case 'room-settings': {
      const number=Number(action.room), rate=Number(action.rate), roomType=clean(action.roomType,40);
      required(Number.isSafeInteger(number)&&number>=1&&number<=99999&&roomType&&Number.isSafeInteger(rate)&&rate>0&&rate<=1000000,'Enter a room number, room type, and nightly rate.');
      if(room){
        required(room.type===roomType||!state.bookings.some(booking=>booking.room===number&&booking.status==='Checked in'),'A checked-in room cannot change type.');
        Object.assign(room,{type:roomType,rate});
      }else{
        state.rooms.push({number,type:roomType,rate,status:'Ready'});
        state.rooms.sort((left,right)=>left.number-right.number);
      }
      return;
    }
    case 'catalog': {
      const item=state.catalog.find(i=>i.id===action.id);
      const price=Number(action.price);
      required(item&&Number.isInteger(price)&&price>=0&&price<=100000,'Enter a valid price in PKR.');
      Object.assign(item,{price,available:action.available===true,hours:clean(action.hours,50)});
      return;
    }
    default: throw new Error('Unknown action.');
  }
}
