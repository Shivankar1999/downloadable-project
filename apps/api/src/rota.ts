import type { Holiday, Member, Shift, Workspace } from '@rota/shared';

function localDate(iso: string, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(iso));
  return `${parts.find((part) => part.type === 'year')?.value}-${parts.find((part) => part.type === 'month')?.value}-${parts.find((part) => part.type === 'day')?.value}`;
}

function localHour(iso: string, timezone: string) {
  return Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso)));
}

function localWeekend(iso: string, timezone: string) {
  const day = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short' }).format(new Date(iso));
  return day === 'Sat' || day === 'Sun';
}

function isEligible(member: Member, start: string, end: string, holidays: Holiday[]) {
  for (let timestamp = Date.parse(start); timestamp < Date.parse(end); timestamp += 30 * 60 * 1000) {
    const instant = new Date(timestamp).toISOString();
    const hour = localHour(instant, member.timezone);
    if (hour < 7 || hour >= 23 || holidays.some((holiday) =>
      holiday.country === member.country && holiday.date === localDate(instant, member.timezone)
    )) return false;
  }
  return true;
}

export function generateRota(month: string, coverage: string, members: Member[], holidays: Holiday[]): Shift[] {
  const [year, monthNumber] = month.split('-').map(Number);
  if (!year || !monthNumber || monthNumber < 1 || monthNumber > 12) throw new Error('Choose a valid month.');
  if (coverage !== 'daytime' && coverage !== '24h') throw new Error('Choose valid coverage.');

  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const hours = coverage === '24h' ? [0, 4, 8, 12, 16, 20] : [8, 12, 16];
  const shifts: Shift[] = [];
  const counts = new Map(members.map((member) => [member.id, { total: 0, weekends: 0, last: -Infinity }]));

  for (let day = 1; day <= days; day++) {
    for (const hour of hours) {
      const start = new Date(Date.UTC(year, monthNumber - 1, day, hour)).toISOString();
      const end = new Date(Date.parse(start) + 4 * 60 * 60 * 1000).toISOString();
      const eligible = members.filter((member) => isEligible(member, start, end, holidays));
      const ranked = eligible.map((member) => {
        const count = counts.get(member.id)!;
        const weekend = localWeekend(start, member.timezone);
        const score = count.total * 10 + (weekend ? count.weekends * 6 : 0) +
          (Date.parse(start) - count.last < 8 * 60 * 60 * 1000 ? 12 : 0);
        return { member, weekend, score };
      }).sort((a, b) => a.score - b.score || a.member.id.localeCompare(b.member.id));
      const best = ranked[0];
      const count = best ? counts.get(best.member.id) : undefined;

      shifts.push({
        id: `${month}-${String(day).padStart(2, '0')}-${hour}`,
        start,
        end,
        memberId: best?.member.id ?? null,
        eligibleMemberIds: eligible.map((member) => member.id),
        weekend: best?.weekend ?? localWeekend(start, 'UTC'),
        reason: best
          ? `Available in local daytime with no public holiday. Lowest weighted load among ${eligible.length} eligible engineers (${count?.total ?? 0} prior shifts${best.weekend ? `, ${count?.weekends ?? 0} weekend shifts` : ''}).`
          : 'No eligible engineer: holiday or local night-time. Add availability or change coverage.',
      });

      if (best && count) {
        count.total++;
        if (best.weekend) count.weekends++;
        count.last = Date.parse(end);
      }
    }
  }
  return shifts;
}

function fairness(shifts: Shift[], members: Member[]) {
  const loads = members.map((member) => shifts.filter((shift) => shift.memberId === member.id).length * 4);
  if (!loads.length || !loads.some(Boolean)) return 100;
  const average = loads.reduce((sum, load) => sum + load, 0) / loads.length;
  const spread = Math.max(...loads) - Math.min(...loads);
  return Math.max(0, Math.round(100 * (1 - spread / (average * 2))));
}

export function previewSwap(shifts: Shift[], sourceId: string, targetId: string, members: Member[]) {
  const source = shifts.find((shift) => shift.id === sourceId);
  const target = shifts.find((shift) => shift.id === targetId);
  const before = fairness(shifts, members);
  if (!source || !target || !source.memberId || !target.memberId || source.memberId === target.memberId) {
    return { allowed: false, reason: 'Choose two shifts assigned to different engineers.', shifts, before, after: before };
  }
  if (!source.eligibleMemberIds.includes(target.memberId) || !target.eligibleMemberIds.includes(source.memberId)) {
    return { allowed: false, reason: 'This swap conflicts with a local holiday or daytime availability.', shifts, before, after: before };
  }
  const next = shifts.map((shift) => shift.id === source.id
    ? { ...shift, memberId: target.memberId, reason: 'Accepted shift swap' }
    : shift.id === target.id
      ? { ...shift, memberId: source.memberId, reason: 'Accepted shift swap' }
      : shift);
  return {
    allowed: true,
    reason: 'Coverage is unchanged. Both engineers are available in their local time.',
    shifts: next,
    before,
    after: fairness(next, members),
  };
}

const sampleMembers: Member[] = [
  { id: 'aarav', name: 'Aarav Sharma', email: 'aarav@example.com', country: 'IN', timezone: 'Asia/Kolkata', city: 'Bengaluru', color: 0 },
  { id: 'priya', name: 'Priya Patel', email: 'priya@example.com', country: 'IN', timezone: 'Asia/Kolkata', city: 'Mumbai', color: 1 },
  { id: 'omar', name: 'Omar Hassan', email: 'omar@example.com', country: 'AE', timezone: 'Asia/Dubai', city: 'Dubai', color: 2 },
  { id: 'emma', name: 'Emma Wilson', email: 'emma@example.com', country: 'GB', timezone: 'Europe/London', city: 'London', color: 3 },
  { id: 'lucas', name: 'Lucas Weber', email: 'lucas@example.com', country: 'DE', timezone: 'Europe/Berlin', city: 'Berlin', color: 4 },
  { id: 'sofia', name: 'Sofia Martinez', email: 'sofia@example.com', country: 'US', timezone: 'America/New_York', city: 'New York', color: 5 },
];

export function sampleWorkspace(month: string, coverage = 'daytime'): Workspace {
  const holidays = ['IN', 'GB', 'DE', 'US'].map((country) => ({
    date: `${month}-25`,
    country,
    name: 'Sample holiday',
  }));
  return {
    team: { id: 'demo', name: 'Support engineering', owner_id: 'demo' },
    members: sampleMembers,
    rota: {
      id: 'demo',
      month,
      coverage,
      shifts: generateRota(month, coverage, sampleMembers, holidays),
      holiday_notes: ['Sample holiday data only. Sign in to check live public holidays.'],
      version: 1,
    },
    swaps: [],
    userId: 'demo',
    profile: { name: 'Alex Morgan', timezone: 'Asia/Kolkata' },
  };
}
