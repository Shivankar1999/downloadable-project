import { z } from 'zod';
import type { Holiday, Member } from '@rota/shared';

const availableCountriesSchema = z.array(z.object({ countryCode: z.string() }));
const holidayResponseSchema = z.array(z.object({
  date: z.string(),
  name: z.string(),
  global: z.boolean().optional(),
}));

export async function fetchHolidays(
  month: string,
  members: Member[],
  manual: Holiday[],
  reviewed: boolean,
) {
  const countries = [...new Set(members.map((member) => member.country))];
  const availableResponse = await fetch('https://date.nager.at/api/v3/AvailableCountries', {
    signal: AbortSignal.timeout(10_000),
  });
  if (!availableResponse.ok) {
    throw new Error('The public-holiday service is unavailable. No rota has been saved. Try again later.');
  }
  const supported = availableCountriesSchema.parse(await availableResponse.json()).map((item) => item.countryCode);
  const holidays: Holiday[] = [];
  const notes: string[] = [];

  await Promise.all(countries.map(async (country) => {
    if (!supported.includes(country)) {
      if (!reviewed) throw new Error(`Public holidays for ${country} need manual review before generating.`);
      holidays.push(...manual.filter((holiday) => holiday.country === country));
      notes.push(`${country}: lead-reviewed manual holiday dates; not covered by Nager.Date.`);
      return;
    }
    const response = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${month.slice(0, 4)}/${country}`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Could not check ${country} holidays. No rota has been saved.`);
    const data = holidayResponseSchema.parse(await response.json());
    holidays.push(...data.map((holiday) => ({ date: holiday.date, name: holiday.name, country })));
    notes.push(`${country}: Nager.Date holidays checked (regional dates conservatively included).`);
  }));
  return { holidays, notes };
}
