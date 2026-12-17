'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { timeLabel } from '@rota/shared';
import type { Member, Shift, Workspace } from '@rota/shared';
import { supabase } from '../../src/lib/supabase';
import { trpc } from '../trpc-provider';

const timezoneByCountry: Record<string, string> = {
  IN: 'Asia/Kolkata',
  AE: 'Asia/Dubai',
  GB: 'Europe/London',
  DE: 'Europe/Berlin',
  US: 'America/New_York',
};
const countryName: Record<string, string> = {
  IN: 'India',
  AE: 'United Arab Emirates',
  GB: 'United Kingdom',
  DE: 'Germany',
  US: 'United States',
};
type Section = 'overview' | 'team' | 'workload' | 'swaps';
const EMPTY_SHIFTS: Shift[] = [];

function initials(name: string) {
  return name.split(' ').map((part) => part[0]).slice(0, 2).join('');
}

function MemberBadge({ member }: { member: Member }) {
  return <span className={`avatar color-${member.color}`}>{initials(member.name)}</span>;
}

export default function DashboardPage() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [section, setSection] = useState<Section>('overview');
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [coverage, setCoverage] = useState<'daytime' | '24h'>('daytime');
  const [memberForm, setMemberForm] = useState({ name: '', email: '', country: 'IN', city: '' });
  const [sourceShift, setSourceShift] = useState('');
  const [targetShift, setTargetShift] = useState('');
  const [manualText, setManualText] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSignedIn(Boolean(data.session));
      setSessionReady(true);
      if (!data.session) router.replace('/sign-in');
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setSignedIn(Boolean(session));
      if (!session) router.replace('/sign-in');
    });
    return () => data.subscription.unsubscribe();
  }, [router]);

  const workspaceQuery = trpc.workspace.get.useQuery({ month }, {
    enabled: sessionReady && signedIn,
    retry: false,
  });
  const workspace = workspaceQuery.data as Workspace | undefined;
  const rota = workspace?.rota;
  const shifts = rota?.shifts ?? EMPTY_SHIFTS;
  const members = workspace?.members ?? [];
  const sessionMember = members.find((member) => member.user_id === workspace?.userId);
  const assigned = useMemo(() => shifts.filter((shift) => shift.memberId === sessionMember?.id), [shifts, sessionMember?.id]);

  const generate = trpc.rota.generate.useMutation({
    onSuccess: async (result) => {
      await workspaceQuery.refetch();
      setNotice(result.uncovered ? `Rota saved; ${result.uncovered} shifts are uncovered.` : 'Rota generated and saved.');
    },
  });
  const addMember = trpc.team.addMember.useMutation({
    onSuccess: async () => {
      await workspaceQuery.refetch();
      setMemberForm({ name: '', email: '', country: 'IN', city: '' });
      setNotice('Team member added.');
    },
  });
  const swapPreview = trpc.swap.preview.useQuery({
    rotaId: rota?.id ?? '',
    sourceId: sourceShift,
    targetId: targetShift,
  }, { enabled: Boolean(rota && sourceShift && targetShift) });
  const requestSwap = trpc.swap.request.useMutation({
    onSuccess: async () => {
      await workspaceQuery.refetch();
      setSourceShift('');
      setTargetShift('');
      setNotice('Swap request sent. Assignments stay unchanged until the recipient accepts.');
    },
  });
  const respondSwap = trpc.swap.respond.useMutation({
    onSuccess: async () => {
      await workspaceQuery.refetch();
      setNotice('Swap response saved.');
    },
  });

  if (!sessionReady || !signedIn) return <main className="loading">Opening your workspace…</main>;
  if (workspaceQuery.isLoading) return <main className="loading">Loading your rota…</main>;
  if (workspaceQuery.error || !workspace) {
    return <main className="loading"><p className="error">{workspaceQuery.error?.message ?? 'Could not load your workspace.'}</p><button className="button" onClick={() => workspaceQuery.refetch()}>Try again</button></main>;
  }

  const teamId = workspace.team.id;
  const loads = members.map((member) => ({
    member,
    shifts: shifts.filter((shift) => shift.memberId === member.id).length,
    weekends: shifts.filter((shift) => shift.memberId === member.id && isWeekend(shift.start, member.timezone)).length,
  }));
  const covered = shifts.filter((shift) => shift.memberId).length;
  const pendingSwaps = workspace.swaps.filter((swap) => swap.status === 'pending');
  const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const upcoming = assigned.filter((shift) => Date.parse(shift.end) >= Date.now()).slice(0, 8);

  async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) setNotice(error.message);
    else router.replace('/sign-in');
  }

  function submitMember(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    addMember.mutate({
      teamId,
      ...memberForm,
      country: memberForm.country as 'IN' | 'AE' | 'GB' | 'DE' | 'US',
      timezone: timezoneByCountry[memberForm.country] ?? 'UTC',
      color: members.length % 6,
    });
  }

  function submitRota(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const manual = manualText.split('\n').filter(Boolean).map((line) => {
      const [country, date] = line.split(':').map((part) => part.trim());
      return { country: country ?? '', date: date ?? '', name: 'Lead-reviewed public holiday' };
    });
    generate.mutate({
      month,
      coverage,
      teamId,
      expectedVersion: rota?.version ?? 0,
      reviewed,
      manual,
    });
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/dashboard">rota<span>.</span></a>
        <div className="workspace-label"><span className="workspace-icon">S</span><span>{workspace.team.name}<small>Team workspace</small></span></div>
        <p className="nav-heading">WORKSPACE</p>
        <nav className="nav-list" aria-label="Workspace">
          {([
            ['overview', 'Overview'],
            ['team', 'Team members'],
            ['workload', 'Workload'],
            ['swaps', `Swap requests${pendingSwaps.length ? ` · ${pendingSwaps.length}` : ''}`],
          ] as [Section, string][]).map(([id, label]) => (
            <button key={id} className={section === id ? 'nav-button active' : 'nav-button'} onClick={() => setSection(id)}>{label}</button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note"><strong>Fair coverage, with context.</strong><p>Local time and holidays come first. Every assignment includes a reason.</p></div>
          <div className="signed-in"><span className="avatar">{initials(workspace.profile?.name ?? 'R')}</span><span>{workspace.profile?.name ?? 'Team member'}<small>{workspace.team.owner_id === workspace.userId ? 'Team lead' : 'Engineer'}</small></span><button aria-label="Sign out" onClick={signOut}>↗</button></div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar"><span>{workspace.team.name} <i>/</i> {section[0]?.toUpperCase()}{section.slice(1)}</span><span className="connected"><i /> Connected</span></header>
        <section className="page-content">
          <div className="page-heading">
            <div><p className="eyebrow">TEAM OPERATIONS, WITHOUT THE SPREADSHEET</p><h1>{section === 'overview' ? 'On-call overview' : section === 'team' ? 'Your team' : section === 'workload' ? 'Team workload' : 'Shift swaps'}</h1><p className="muted">{section === 'overview' ? 'Clear coverage. Balanced shifts. One less thing to worry about.' : 'A considered schedule for a team across time zones.'}</p></div>
            <span className="month-pill">{new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T12:00:00Z`))}</span>
          </div>

          {notice && <div className="notice" role="status">{notice}<button onClick={() => setNotice('')}>Dismiss</button></div>}
          {(generate.error || addMember.error || requestSwap.error || respondSwap.error) && <div className="error" role="alert">{generate.error?.message ?? addMember.error?.message ?? requestSwap.error?.message ?? respondSwap.error?.message}</div>}

          <div className="stats">
            <article><span>Coverage</span><strong>{shifts.length ? Math.round(covered / shifts.length * 100) : 0}<small>%</small></strong><p>{shifts.length - covered} shifts need attention</p></article>
            <article><span>Team members</span><strong>{members.length}</strong><p>Across {new Set(members.map((member) => member.country)).size} countries</p></article>
            <article><span>Pending swaps</span><strong>{pendingSwaps.length}</strong><p>Only recipients can accept</p></article>
            <article><span>Your timezone</span><strong className="timezone-stat">{userTimezone}</strong><p>Shift list uses local time</p></article>
          </div>

          {section === 'overview' && <div className="content-grid">
            <section className="panel">
              <div className="panel-heading"><div><h2>Monthly rota</h2><p>Shift assignments and engineer-local time.</p></div><div className="month-controls"><input aria-label="Choose month" type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></div></div>
              <div className="shift-list">
                {!shifts.length && <div className="empty"><h3>No rota for this month yet.</h3><p>A team lead can generate a rota after checking local public holidays.</p></div>}
                {shifts.map((shift) => <ShiftRow key={shift.id} shift={shift} members={members} timezone={userTimezone} onSelect={(id) => { setTargetShift(id); setSection('swaps'); }} />)}
              </div>
            </section>
            <aside className="panel panel-aside">
              <div className="panel-heading"><div><h2>Workload balance</h2><p>Monthly shifts by engineer.</p></div></div>
              {loads.map(({ member, shifts: count, weekends }) => <div className="load-row" key={member.id}><MemberBadge member={member} /><div className="load-info"><strong>{member.name}</strong><small>{member.city}, {countryName[member.country] ?? member.country}</small><div className="load-bar"><i style={{ width: `${loads.length ? Math.max(4, count / Math.max(1, ...loads.map((item) => item.shifts)) * 100) : 0}%` }} /></div></div><span className="load-count">{count}<small>{weekends} wknd</small></span></div>)}
            </aside>
          </div>}

          {section === 'team' && <div className="content-grid">
            <section className="panel">
              <div className="panel-heading"><div><h2>Team members</h2><p>Location and local-time settings determine eligibility.</p></div></div>
              <div className="member-list">{members.map((member) => <div className="member-row" key={member.id}><MemberBadge member={member} /><div><strong>{member.name}</strong><small>{member.email}</small></div><span>{member.city}<small>{member.timezone}</small></span></div>)}</div>
            </section>
            {workspace.team.owner_id === workspace.userId && <section className="panel form-panel">
              <h2>Add a team member</h2><p className="muted">They can register with this email address.</p>
              <form className="form" onSubmit={submitMember}>
                <label>Name<input required minLength={2} value={memberForm.name} onChange={(event) => setMemberForm({ ...memberForm, name: event.target.value })} /></label>
                <label>Email<input type="email" required value={memberForm.email} onChange={(event) => setMemberForm({ ...memberForm, email: event.target.value })} /></label>
                <label>Country<select value={memberForm.country} onChange={(event) => setMemberForm({ ...memberForm, country: event.target.value })}><option value="IN">India</option><option value="AE">United Arab Emirates</option><option value="GB">United Kingdom</option><option value="DE">Germany</option><option value="US">United States</option></select></label>
                <label>City<input required value={memberForm.city} onChange={(event) => setMemberForm({ ...memberForm, city: event.target.value })} /></label>
                <button className="button primary" disabled={addMember.isPending}>Add member</button>
              </form>
            </section>}
          </div>}

          {section === 'workload' && <section className="panel">
            <div className="panel-heading"><div><h2>Workload detail</h2><p>{month} · Daytime availability and local holidays take priority over perfect equality.</p></div></div>
            <div className="table-scroll"><table><thead><tr><th>Engineer</th><th>Timezone</th><th>Shifts</th><th>Hours</th><th>Weekend shifts</th></tr></thead><tbody>{loads.map(({ member, shifts: count, weekends }) => <tr key={member.id}><td><MemberBadge member={member} /> {member.name}</td><td>{member.timezone}</td><td>{count}</td><td>{count * 4} h</td><td>{weekends}</td></tr>)}</tbody></table></div>
          </section>}

          {section === 'swaps' && <div className="content-grid">
            <section className="panel">
              <div className="panel-heading"><div><h2>Request a swap</h2><p>Preview fairness and eligibility before sending. The recipient must accept.</p></div></div>
              {!sessionMember && <p className="empty">Your account is not linked to a team member yet. Ask your lead to add your sign-in email.</p>}
              {sessionMember && rota && <div className="swap-form">
                <label>Your shift<select value={sourceShift} onChange={(event) => setSourceShift(event.target.value)}><option value="">Select one of your shifts</option>{assigned.map((shift) => <option key={shift.id} value={shift.id}>{new Date(shift.start).toLocaleDateString()} · {timeLabel(shift.start, userTimezone)}</option>)}</select></label>
                <label>Shift to exchange<select value={targetShift} onChange={(event) => setTargetShift(event.target.value)}><option value="">Select a teammate’s shift</option>{shifts.filter((shift) => shift.memberId !== sessionMember.id).map((shift) => { const member = members.find((item) => item.id === shift.memberId); return <option key={shift.id} value={shift.id}>{member?.name ?? 'Uncovered'} · {new Date(shift.start).toLocaleDateString()} · {timeLabel(shift.start, userTimezone)}</option>; })}</select></label>
                {swapPreview.data && <div className={swapPreview.data.allowed ? 'preview good' : 'preview bad'}><strong>{swapPreview.data.allowed ? 'Eligible swap' : 'Swap unavailable'}</strong><p>{swapPreview.data.reason}</p><p>Fairness score: {swapPreview.data.before} → {swapPreview.data.after}</p></div>}
                {swapPreview.error && <p className="error">{swapPreview.error.message}</p>}
                <button className="button primary" disabled={!swapPreview.data?.allowed || requestSwap.isPending} onClick={() => requestSwap.mutate({ rotaId: rota.id, sourceId: sourceShift, targetId: targetShift })}>Send swap request</button>
              </div>}
              {workspace.swaps.map((swap) => {
                const recipient = members.find((member) => member.id === swap.to_member_id);
                const source = shifts.find((shift) => shift.id === swap.source_shift);
                const target = shifts.find((shift) => shift.id === swap.target_shift);
                return <div className="swap-row" key={swap.id}><div><strong>{members.find((member) => member.id === swap.from_member_id)?.name} → {recipient?.name}</strong><small>{source?.start.slice(0, 10)} ↔ {target?.start.slice(0, 10)}</small></div><span className="status-tag">{swap.status}</span>{swap.status === 'pending' && recipient?.user_id === workspace.userId && <div className="actions"><button className="button" onClick={() => respondSwap.mutate({ id: swap.id, accept: false })}>Decline</button><button className="button primary" onClick={() => respondSwap.mutate({ id: swap.id, accept: true })}>Accept</button></div>}</div>;
              })}
            </section>
          </div>}

          {section === 'overview' && workspace.team.owner_id === workspace.userId && <section className="panel generate-panel">
            <div><h2>Plan a month</h2><p>Fetch local public holidays and generate assignments in the API.</p></div>
            <form className="generate-form" onSubmit={submitRota}>
              <label>Month<input type="month" value={month} onChange={(event) => setMonth(event.target.value)} required /></label>
              <label>Coverage<select value={coverage} onChange={(event) => setCoverage(event.target.value as 'daytime' | '24h')}><option value="daytime">Daytime · 08:00–20:00 UTC</option><option value="24h">24-hour · 4-hour shifts</option></select></label>
              <label className="manual-field">Manual holidays if Nager.Date does not cover a country (COUNTRY:YYYY-MM-DD, one per line)<textarea value={manualText} onChange={(event) => setManualText(event.target.value)} placeholder="IN:2026-12-25" /></label>
              <label className="check-label"><input type="checkbox" checked={reviewed} onChange={(event) => setReviewed(event.target.checked)} /> I reviewed the manual holiday dates for unsupported countries</label>
              <button className="button primary" disabled={generate.isPending || !members.length}>{generate.isPending ? 'Checking holidays…' : rota ? 'Regenerate rota' : 'Generate rota'}</button>
            </form>
          </section>}
          {section === 'overview' && <section className="panel upcoming-panel"><div className="panel-heading"><div><h2>Your upcoming shifts</h2><p>Times shown in {userTimezone}.</p></div></div>{upcoming.length ? upcoming.map((shift) => <ShiftRow key={shift.id} shift={shift} members={members} timezone={userTimezone} />) : <p className="empty">No upcoming shifts assigned to your account.</p>}</section>}
          <footer className="footer">Rota · Thoughtful schedules for sustainable teams</footer>
        </section>
      </main>
    </div>
  );
}

function ShiftRow({ shift, members, timezone, onSelect }: { shift: Shift; members: Member[]; timezone: string; onSelect?: (id: string) => void }) {
  const member = members.find((item) => item.id === shift.memberId);
  return <article className="shift-row">
    <time dateTime={shift.start}><strong>{new Date(shift.start).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: timezone })}</strong><small>{timeLabel(shift.start, timezone)}–{timeLabel(shift.end, timezone)} local</small></time>
    <div className="shift-owner">{member ? <><MemberBadge member={member} /><span><strong>{member.name}</strong><small>{member.timezone} · {timeLabel(shift.start, member.timezone)}</small></span></> : <span className="error">Uncovered</span>}</div>
    <details><summary>Why?</summary><p>{shift.reason}</p></details>
    {onSelect && member && <button className="text-button" onClick={() => onSelect(shift.id)}>Swap</button>}
  </article>;
}

function isWeekend(iso: string, timezone: string) {
  const day = new Intl.DateTimeFormat('en', { timeZone: timezone, weekday: 'short' }).format(new Date(iso));
  return day === 'Sat' || day === 'Sun';
}
