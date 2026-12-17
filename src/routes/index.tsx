import { createFileRoute } from '@tanstack/react-router';
import { queryOptions,useSuspenseQuery } from '@tanstack/react-query';
import { Dashboard } from '@/components/rota/dashboard';
import { getDemo } from '@/lib/rota.functions';
import { z } from 'zod';
export const searchSchema=z.object({month:z.string().optional(),view:z.string().optional(),person:z.string().optional(),timezone:z.string().optional()});
export const demoOptions=(month:string)=>queryOptions({queryKey:['demo',month],queryFn:()=>getDemo({data:{month}}),staleTime:60000});
export const Route=createFileRoute('/')({validateSearch:searchSchema,loaderDeps:({search})=>({month:/^20\d{2}-(0[1-9]|1[0-2])$/.test(search.month??'')?search.month!:'2026-12'}),loader:({context,deps})=>context.queryClient.ensureQueryData(demoOptions(deps.month)),head:()=>({meta:[{title:'Rota — Thoughtful on-call schedules'},{name:'description',content:'Fair on-call planning with local time, public holidays and transparent shift swaps.'},{property:'og:title',content:'Rota — Thoughtful on-call schedules'},{property:'og:description',content:'Clear coverage. Balanced shifts. One connected team.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Home,pendingComponent:()=> <div className="empty-calendar">Planning the sample month…</div>,errorComponent:({error})=><div className="empty-calendar">Could not load the sample rota. {error.message}</div>,notFoundComponent:()=> <div>Rota not found.</div>});
function Home(){const state=Route.useSearch();const {month}=Route.useLoaderDeps();const {data}=useSuspenseQuery(demoOptions(month));const navigate=Route.useNavigate();return <Dashboard workspace={data} demo state={{...state,month}} onState={s=>{navigate({to:'.',search:s});}}/>;}
