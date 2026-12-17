import { z } from 'zod';
import type { Holiday, Member } from './rota';
const countrySchema=z.array(z.object({countryCode:z.string()}));
const holidaySchema=z.array(z.object({date:z.string(),name:z.string(),global:z.boolean().optional()}));
export async function fetchHolidays(month:string,members:Member[],manual:Holiday[],reviewed:boolean) {
  const countries=[...new Set(members.map(m=>m.country))];
  const response=await fetch('https://date.nager.at/api/v3/AvailableCountries',{signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new Error('The public-holiday service is unavailable. No rota has been saved. Try again later.');
  const supported=countrySchema.parse(await response.json()).map(c=>c.countryCode);
  const notes:string[]=[];const holidays:Holiday[]=[];
  await Promise.all(countries.map(async country=>{
    if(!supported.includes(country)){
      if(!reviewed)throw new Error(`Public holidays for ${country} need manual review before generating.`);
      holidays.push(...manual.filter(h=>h.country===country));notes.push(`${country}: lead-reviewed manual holiday dates; not covered by Nager.Date.`);return;
    }
    const res=await fetch(`https://date.nager.at/api/v3/PublicHolidays/${month.slice(0,4)}/${country}`,{signal:AbortSignal.timeout(10000)});
    if(!res.ok)throw new Error(`Could not check ${country} holidays. No rota has been saved.`);
    holidays.push(...holidaySchema.parse(await res.json()).map(h=>({date:h.date,name:h.name,country})));notes.push(`${country}: Nager.Date holidays checked (regional dates conservatively included).`);
  }));
  return {holidays,notes};
}
