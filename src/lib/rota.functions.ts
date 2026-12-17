import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { sampleWorkspace, generateRota, previewSwap, type Member, type Rota, type Swap, type Shift, type Workspace } from './rota';
const month=z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
const input=z.object({month,coverage:z.enum(['daytime','24h']),reviewed:z.boolean(),manual:z.array(z.object({country:z.string().regex(/^[A-Z]{2}$/),date:z.string().regex(/^20\d{2}-\d{2}-\d{2}$/),name:z.string()})).max(100)});
export const getDemo=createServerFn({method:'GET'}).inputValidator(z.object({month})).handler(({data})=>sampleWorkspace(data.month));
export const generateDemo=createServerFn({method:'POST'}).inputValidator(input).handler(async({data})=>{
  const demo=sampleWorkspace(data.month,data.coverage);const {fetchHolidays}=await import('./holidays.server');
  const {holidays,notes}=await fetchHolidays(data.month,demo.members,data.manual,data.reviewed);
  return {...demo,rota:{...demo.rota!,shifts:generateRota(data.month,data.coverage,demo.members,holidays),holiday_notes:notes}};
});
export const getWorkspace=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator(z.object({month})).handler(async({data,context}):Promise<Workspace>=>{
  const {data:teams,error}=await context.supabase.from('teams').select('id,name,owner_id').order('id').limit(10);if(error)throw error;
  const team=teams?.find(t=>t.owner_id===context.userId)??teams?.[0];if(!team)throw new Error('No team found. Please contact your team lead.');
  const [m,r,p]=await Promise.all([context.supabase.from('members').select('*').eq('team_id',team.id).order('color'),context.supabase.from('rotas').select('*').eq('team_id',team.id).eq('month',data.month).maybeSingle(),context.supabase.from('profiles').select('name,timezone').eq('id',context.userId).maybeSingle()]);
  if(m.error||r.error||p.error)throw m.error??r.error??p.error;
  const rota=r.data?{id:r.data.id,month:r.data.month,coverage:r.data.coverage,shifts:r.data.shifts as unknown as Shift[],holiday_notes:r.data.holiday_notes as unknown as string[],version:r.data.version}:null;
  const sw=rota?await context.supabase.from('swaps').select('*').eq('rota_id',rota.id).order('created_at',{ascending:false}).limit(100):{data:[],error:null};if(sw.error)throw sw.error;
  return {team,members:m.data??[],rota,swaps:sw.data??[],userId:context.userId,profile:p.data};
});
export const saveRota=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(input.extend({teamId:z.string().uuid(),expectedVersion:z.number().int().nonnegative()})).handler(async({data,context})=>{
  const {data:team}=await context.supabase.from('teams').select('owner_id').eq('id',data.teamId).single();if(team?.owner_id!==context.userId)throw new Error('Only the team lead can generate a rota.');
  const {data:members,error}=await context.supabase.from('members').select('*').eq('team_id',data.teamId).order('id');if(error)throw error;if(!members?.length)throw new Error('Add at least one team member first.');
  const {fetchHolidays}=await import('./holidays.server');const {holidays,notes}=await fetchHolidays(data.month,members,data.manual,data.reviewed);
  const shifts=generateRota(data.month,data.coverage,members,holidays);
  if(data.expectedVersion===0){const res=await context.supabase.from('rotas').insert({team_id:data.teamId,month:data.month,coverage:data.coverage,shifts:JSON.parse(JSON.stringify(shifts)),holiday_notes:notes});if(res.error)throw new Error('A rota may already exist. Refresh and try again.');}
  else {const res=await context.supabase.from('rotas').update({coverage:data.coverage,shifts:JSON.parse(JSON.stringify(shifts)),holiday_notes:notes,version:data.expectedVersion+1}).eq('team_id',data.teamId).eq('month',data.month).eq('version',data.expectedVersion).select('id');if(res.error)throw res.error;if(!res.data?.length)throw new Error('The rota changed. Refresh before regenerating.');}
  return {uncovered:shifts.filter(s=>!s.memberId).length};
});
const memberSchema=z.object({teamId:z.string().uuid(),name:z.string().trim().min(2).max(80),email:z.string().trim().email(),country:z.enum(['IN','AE','GB','DE','US']),timezone:z.string().max(80),city:z.string().max(80),color:z.number().int().min(0).max(5)});
export const addMember=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(memberSchema).handler(async({data,context})=>{
  new Intl.DateTimeFormat('en',{timeZone:data.timezone});const res=await context.supabase.from('members').insert({team_id:data.teamId,name:data.name,email:data.email.toLowerCase(),country:data.country,timezone:data.timezone,city:data.city,color:data.color});if(res.error)throw new Error('Could not add member. Check the email is not already on your team.');return true;
});
export const requestSwap=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({rotaId:z.string().uuid(),sourceId:z.string(),targetId:z.string()})).handler(async({data,context})=>{
  const {data:r,error}=await context.supabase.from('rotas').select('*').eq('id',data.rotaId).single();if(error||!r)throw new Error('Rota not found.');const {data:members}=await context.supabase.from('members').select('*').eq('team_id',r.team_id);const shifts=r.shifts as unknown as Shift[];
  const a=shifts.find(s=>s.id===data.sourceId);const b=shifts.find(s=>s.id===data.targetId);if(!a||!b||!members?.some(m=>m.id===a.memberId&&m.user_id===context.userId))throw new Error('You can only swap your own shift.');
  const result=previewSwap(shifts,data.sourceId,data.targetId,members);if(!result.allowed)throw new Error(result.reason);
  const res=await context.supabase.from('swaps').insert({rota_id:r.id,from_member_id:a.memberId!,to_member_id:b.memberId!,source_shift:a.id,target_shift:b.id});if(res.error)throw new Error('The request could not be sent. Refresh the rota and try again.');return true;
});
export const respondSwap=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({id:z.string().uuid(),accept:z.boolean()})).handler(async({data,context})=>{const res=await context.supabase.rpc('respond_swap',{swap_id:data.id,accept:data.accept});if(res.error)throw new Error('Cannot respond: only the recipient can accept, and assignments must still be eligible.');return true;});
