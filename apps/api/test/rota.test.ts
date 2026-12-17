import { describe, expect, it } from 'bun:test';
import type { Holiday, Member } from '@rota/shared';
import { generateRota, previewSwap } from '../src/rota';

const members: Member[] = [
  { id: 'in', name: 'India engineer', email: 'in@example.com', country: 'IN', timezone: 'Asia/Kolkata', city: 'Bengaluru', color: 0 },
  { id: 'ae', name: 'Gulf engineer', email: 'ae@example.com', country: 'AE', timezone: 'Asia/Dubai', city: 'Dubai', color: 1 },
  { id: 'gb', name: 'Europe engineer', email: 'gb@example.com', country: 'GB', timezone: 'Europe/London', city: 'London', color: 2 },
  { id: 'us', name: 'US engineer', email: 'us@example.com', country: 'US', timezone: 'America/New_York', city: 'New York', color: 3 },
];

describe('API rota generation', () => {
  it('creates every four-hour daytime slot and distributes work evenly', () => {
    const shifts = generateRota('2026-12', 'daytime', members, []);
    expect(shifts).toHaveLength(93);
    expect(shifts.every((shift) => Date.parse(shift.end) - Date.parse(shift.start) === 4 * 60 * 60 * 1000)).toBe(true);
    const counts = members.map((member) => shifts.filter((shift) => shift.memberId === member.id).length);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(2);
  });

  it('never assigns a shift that overlaps a member-local holiday or local night', () => {
    const holidays: Holiday[] = [{ country: 'IN', date: '2026-12-01', name: 'Test holiday' }];
    const shifts = generateRota('2026-12', '24h', members, holidays);
    for (const shift of shifts) {
      const member = members.find((candidate) => candidate.id === shift.memberId);
      if (!member) continue;
      for (let timestamp = Date.parse(shift.start); timestamp < Date.parse(shift.end); timestamp += 30 * 60 * 1000) {
        const instant = new Date(timestamp);
        const parts = new Intl.DateTimeFormat('en-CA', {
          timeZone: member.timezone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).formatToParts(instant);
        const localDate = `${parts.find((part) => part.type === 'year')?.value}-${parts.find((part) => part.type === 'month')?.value}-${parts.find((part) => part.type === 'day')?.value}`;
        if (member.country === 'IN') expect(localDate).not.toBe('2026-12-01');
        const localHour = Number(new Intl.DateTimeFormat('en-GB', {
          timeZone: member.timezone,
          hour: '2-digit',
          hourCycle: 'h23',
        }).format(instant));
        expect(localHour).toBeGreaterThanOrEqual(7);
        expect(localHour).toBeLessThan(23);
      }
    }
  });

  it('leaves 24-hour slots uncovered rather than violating local availability', () => {
    const shifts = generateRota('2026-12', '24h', [members[0]!], []);
    expect(shifts.some((shift) => shift.memberId === null)).toBe(true);
    expect(shifts.filter((shift) => shift.memberId !== null).every((shift) => shift.eligibleMemberIds.includes(members[0]!.id))).toBe(true);
  });

  it('rejects invalid months and coverage instead of silently generating a different rota', () => {
    expect(() => generateRota('2026-13', 'daytime', members, [])).toThrow('Choose a valid month.');
    expect(() => generateRota('2026-12', 'overnight', members, [])).toThrow('Choose valid coverage.');
  });

  it('previews valid swaps without mutating the saved assignments', () => {
    const shifts = generateRota('2026-12', 'daytime', members, []);
    const source = shifts[0]!;
    const target = shifts.find((shift) =>
      shift.memberId && shift.memberId !== source.memberId &&
      source.eligibleMemberIds.includes(shift.memberId) &&
      shift.eligibleMemberIds.includes(source.memberId!)
    )!;
    const original = JSON.stringify(shifts);
    const preview = previewSwap(shifts, source.id, target.id, members);
    expect(preview.allowed).toBe(true);
    expect(preview.shifts.find((shift) => shift.id === source.id)?.memberId).toBe(target.memberId);
    expect(JSON.stringify(shifts)).toBe(original);
  });
});
