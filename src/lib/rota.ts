export type Member = { id: string; name: string; email: string; country: string; timezone: string; city: string; color: number; user_id?: string | null };
export type Shift = { id: string; start: string; end: string; memberId: string | null; eligibleMemberIds: string[]; reason: string; weekend: boolean };
export type Holiday = { date: string; name: string; country: string };
export type Rota = { id: string; month: string; coverage: string; shifts: Shift[]; holiday_notes: string[]; version: number };
export type Swap = { id: string; rota_id: string; from_member_id: string; to_member_id: string; source_shift: string; target_shift: string; status: string };
export type Workspace = { team: { id: string; name: string; owner_id: string }; members: Member[]; rota: Rota | null; swaps: Swap[]; userId: string; profile: { name: string; timezone: string } | null };
export const SAMPLE_MEMBERS: Member[] = [
  { id:'aarav', name:'Aarav Sharma',email:'aarav@example.com',country:'IN',timezone:'Asia/Kolkata',city:'Bengaluru',color:0 },
  { id:'priya', name:'Priya Patel',email:'priya@example.com',country:'IN',timezone:'Asia/Kolkata',city:'Mumbai',color:1 },
  { id:'omar', name:'Omar Hassan',email:'omar@example.com',country:'AE',timezone:'Asia/Dubai',city:'Dubai',color:2 },
  { id:'emma', name:'Emma Wilson',email:'emma@example.com',country:'GB',timezone:'Europe/London',city:'London',color:3 },
  { id:'lucas', name:'Lucas Weber',email:'lucas@example.com',country:'DE',timezone:'Europe/Berlin',city:'Berlin',color:4 },
  { id:'sofia', name:'Sofia Martinez',email:'sofia@example.com',country:'US',timezone:'America/New_York',city:'New York',color:5 },
];
export function localDate(iso: string, timezone: string) {
  const p = new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(iso));
  return `${p.find(x=>x.type==='year')?.value}-${p.find(x=>x.type==='month')?.value}-${p.find(x=>x.type==='day')?.value}`;
}
export function localHour(iso:string, timezone:string) { return Number(new Intl.DateTimeFormat('en-GB',{timeZone:timezone,hour:'2-digit',hourCycle:'h23'}).format(new Date(iso))); }
export function timeLabel(iso:string, timezone:string) { return new Intl.DateTimeFormat('en-GB',{timeZone:timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(iso)); }
export function isEligible(member:Member,start:string,end:string,holidays:Holiday[]) {
  for(let t=Date.parse(start);t<Date.parse(end);t+=30*60*1000) {
    const iso=new Date(t).toISOString(); const hour=localHour(iso,member.timezone);
    if(hour<7 || hour>=23 || holidays.some(h=>h.country===member.country && h.date===localDate(iso,member.timezone))) return false;
  }
  return true;
}
export function localWeekend(iso:string,timezone:string) { const d=new Intl.DateTimeFormat('en-US',{timeZone:timezone,weekday:'short'}).format(new Date(iso)); return d==='Sat'||d==='Sun'; }
export function generateRota(month:string,coverage:string,members:Member[],holidays:Holiday[]):Shift[] {
  const [year,mon]=month.split('-').map(Number); if(!year||!mon||mon<1||mon>12) throw new Error('Choose a valid month.');
  const days=new Date(Date.UTC(year,mon,0)).getUTCDate(); const hours=coverage==='24h'?[0,4,8,12,16,20]:[8,12,16];
  const shifts:Shift[]=[]; const counts=new Map(members.map(m=>[m.id,{total:0,weekends:0,last:-Infinity}]));
  for(let day=1;day<=days;day++) for(const hour of hours) {
    const start=new Date(Date.UTC(year,mon-1,day,hour)).toISOString();const end=new Date(Date.parse(start)+4*3600000).toISOString();
    const eligible=members.filter(m=>isEligible(m,start,end,holidays));
    const ranked=eligible.map(m=>{const c=counts.get(m.id)!;const weekend=localWeekend(start,m.timezone); return {m,weekend,score:c.total*10+(weekend?c.weekends*6:0)+(Date.parse(start)-c.last<8*3600000?12:0)};}).sort((a,b)=>a.score-b.score||a.m.id.localeCompare(b.m.id));
    const best=ranked[0]; const count=best?counts.get(best.m.id):undefined;
    shifts.push({id:`${month}-${String(day).padStart(2,'0')}-${hour}`,start,end,memberId:best?.m.id??null,eligibleMemberIds:eligible.map(m=>m.id),weekend:best?.weekend??localWeekend(start,'UTC'),reason:best?`Available during local daytime, with no public holiday. Lowest weighted load among ${eligible.length} eligible engineers (${count?.total??0} prior shifts${best.weekend?`, ${count?.weekends??0} weekend shifts`:''}).`:'No eligible engineer: holiday or local night-time. Add availability or change coverage.'});
    if(best&&count){count.total++;if(best.weekend)count.weekends++;count.last=Date.parse(end);}
  }
  return shifts;
}
export function workload(shifts:Shift[],members:Member[]) { return members.map(member=>{const own=shifts.filter(s=>s.memberId===member.id);return {...member,shifts:own.length,hours:own.length*4,weekends:own.filter(s=>localWeekend(s.start,member.timezone)).length};}); }
export function fairness(shifts:Shift[],members:Member[]) { const loads=workload(shifts,members).map(m=>m.hours);if(!loads.length||!loads.some(Boolean))return 100; const average=loads.reduce((a,b)=>a+b,0)/loads.length; const spread=Math.max(...loads)-Math.min(...loads);return Math.max(0,Math.round(100*(1-spread/(average*2)))); }
export function previewSwap(shifts:Shift[],sourceId:string,targetId:string,members:Member[]) {
  const a=shifts.find(s=>s.id===sourceId);const b=shifts.find(s=>s.id===targetId);
  if(!a||!b||!a.memberId||!b.memberId||a.memberId===b.memberId) return {allowed:false,reason:'Choose two shifts assigned to different engineers.',shifts, before:fairness(shifts,members),after:fairness(shifts,members)};
  if(!a.eligibleMemberIds.includes(b.memberId)||!b.eligibleMemberIds.includes(a.memberId)) return {allowed:false,reason:'This swap conflicts with a local holiday or daytime availability.',shifts,before:fairness(shifts,members),after:fairness(shifts,members)};
  const next=shifts.map(s=>s.id===a.id?{...s,memberId:b.memberId,reason:'Accepted shift swap'}:s.id===b.id?{...s,memberId:a.memberId,reason:'Accepted shift swap'}:s);
  return {allowed:true,reason:'Coverage is unchanged. Both engineers are available in their local time.',shifts:next,before:fairness(shifts,members),after:fairness(next,members)};
}
export function sampleWorkspace(month='2026-12',coverage='daytime'):Workspace {
  const holidays=[{date:`${month}-25`,country:'IN',name:'Sample holiday'},{date:`${month}-25`,country:'GB',name:'Sample holiday'},{date:`${month}-25`,country:'DE',name:'Sample holiday'},{date:`${month}-25`,country:'US',name:'Sample holiday'}];
  return {team:{id:'demo',name:'Support engineering',owner_id:'demo'},members:SAMPLE_MEMBERS,rota:{id:'demo',month,coverage,shifts:generateRota(month,coverage,SAMPLE_MEMBERS,holidays),holiday_notes:['Sample holiday data only. Sign in to check live public holidays.'],version:1},swaps:[],userId:'demo',profile:{name:'Alex Morgan',timezone:'Asia/Kolkata'}};
}
