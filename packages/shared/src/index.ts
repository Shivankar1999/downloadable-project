export type Member = {
  id: string;
  name: string;
  email: string;
  country: string;
  timezone: string;
  city: string;
  color: number;
  user_id?: string | null;
};

export type Shift = {
  id: string;
  start: string;
  end: string;
  memberId: string | null;
  eligibleMemberIds: string[];
  reason: string;
  weekend: boolean;
};

export type Holiday = { date: string; name: string; country: string };
export type Rota = {
  id: string;
  month: string;
  coverage: string;
  shifts: Shift[];
  holiday_notes: string[];
  version: number;
};
export type Swap = {
  id: string;
  rota_id: string;
  from_member_id: string;
  to_member_id: string;
  source_shift: string;
  target_shift: string;
  status: string;
};
export type Workspace = {
  team: { id: string; name: string; owner_id: string };
  members: Member[];
  rota: Rota | null;
  swaps: Swap[];
  userId: string;
  profile: { name: string; timezone: string } | null;
};

export function timeLabel(iso: string, timezone: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}
