import { initTRPC, TRPCError } from '@trpc/server';
import { z } from 'zod';
import {
  type Holiday,
  type Member,
  type Shift,
  type Workspace,
} from '@rota/shared';
import { createContext, requireUser, type Context } from './context';
import { fetchHolidays } from './holidays';
import { generateRota, previewSwap, sampleWorkspace } from './rota';

const t = initTRPC.context<Context>().create();
const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  requireUser(ctx);
  return next({ ctx });
});
const monthSchema = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
const generateInput = z.object({
  month: monthSchema,
  coverage: z.enum(['daytime', '24h']),
  teamId: z.string().uuid(),
  expectedVersion: z.number().int().nonnegative(),
  reviewed: z.boolean().default(false),
  manual: z.array(z.object({
    country: z.string().regex(/^[A-Z]{2}$/),
    date: z.string().regex(/^20\d{2}-\d{2}-\d{2}$/),
    name: z.string().min(1).max(120),
  })).max(100).default([]),
});

async function getOwnedTeam(context: Context, teamId: string) {
  const userId = requireUser(context);
  const { data, error } = await context.supabase.from('teams')
    .select('id,name,owner_id').eq('id', teamId).single();
  if (error || !data) throw new TRPCError({ code: 'NOT_FOUND', message: 'Team not found.' });
  if (data.owner_id !== userId) throw new TRPCError({ code: 'FORBIDDEN', message: 'Only the team lead can manage this team.' });
  return data;
}

export const appRouter = t.router({
  demo: t.router({
    workspace: t.procedure.input(z.object({ month: monthSchema })).query(({ input }) => sampleWorkspace(input.month)),
  }),
  workspace: t.router({
    get: protectedProcedure.input(z.object({ month: monthSchema })).query(async ({ ctx, input }): Promise<Workspace> => {
      const userId = requireUser(ctx);
      const { data: teams, error: teamError } = await ctx.supabase.from('teams')
        .select('id,name,owner_id').order('id').limit(10);
      if (teamError) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: teamError.message });
      const team = teams?.find((candidate) => candidate.owner_id === userId) ?? teams?.[0];
      if (!team) throw new TRPCError({ code: 'NOT_FOUND', message: 'No team found. Ask your lead to add you.' });

      const [membersResult, rotaResult, profileResult] = await Promise.all([
        ctx.supabase.from('members').select('*').eq('team_id', team.id).order('color'),
        ctx.supabase.from('rotas').select('*').eq('team_id', team.id).eq('month', input.month).maybeSingle(),
        ctx.supabase.from('profiles').select('name,timezone').eq('id', userId).maybeSingle(),
      ]);
      const failure = membersResult.error ?? rotaResult.error ?? profileResult.error;
      if (failure) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: failure.message });

      const rota = rotaResult.data ? {
        id: rotaResult.data.id,
        month: rotaResult.data.month,
        coverage: rotaResult.data.coverage,
        shifts: rotaResult.data.shifts as unknown as Shift[],
        holiday_notes: rotaResult.data.holiday_notes as unknown as string[],
        version: rotaResult.data.version,
      } : null;
      const swapsResult = rota
        ? await ctx.supabase.from('swaps').select('*').eq('rota_id', rota.id).order('created_at', { ascending: false }).limit(100)
        : { data: [], error: null };
      if (swapsResult.error) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: swapsResult.error.message });
      return {
        team,
        members: (membersResult.data ?? []) as Member[],
        rota,
        swaps: swapsResult.data ?? [],
        userId,
        profile: profileResult.data,
      };
    }),
  }),
  rota: t.router({
    generate: protectedProcedure.input(generateInput).mutation(async ({ ctx, input }) => {
      await getOwnedTeam(ctx, input.teamId);
      const { data: members, error } = await ctx.supabase.from('members')
        .select('*').eq('team_id', input.teamId).order('id');
      if (error) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: error.message });
      if (!members?.length) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Add at least one team member first.' });

      const { holidays, notes } = await fetchHolidays(input.month, members as Member[], input.manual as Holiday[], input.reviewed);
      const shifts = generateRota(input.month, input.coverage, members as Member[], holidays);
      if (input.expectedVersion === 0) {
        const result = await ctx.supabase.from('rotas').insert({
          team_id: input.teamId,
          month: input.month,
          coverage: input.coverage,
          shifts: JSON.parse(JSON.stringify(shifts)),
          holiday_notes: notes,
        });
        if (result.error) throw new TRPCError({ code: 'CONFLICT', message: 'A rota may already exist. Refresh and try again.' });
      } else {
        const result = await ctx.supabase.from('rotas')
          .update({
            coverage: input.coverage,
            shifts: JSON.parse(JSON.stringify(shifts)),
            holiday_notes: notes,
            version: input.expectedVersion + 1,
          })
          .eq('team_id', input.teamId)
          .eq('month', input.month)
          .eq('version', input.expectedVersion)
          .select('id');
        if (result.error) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: result.error.message });
        if (!result.data?.length) throw new TRPCError({ code: 'CONFLICT', message: 'The rota changed. Refresh before regenerating.' });
      }
      return { uncovered: shifts.filter((shift) => !shift.memberId).length };
    }),
  }),
  team: t.router({
    addMember: protectedProcedure.input(z.object({
      teamId: z.string().uuid(),
      name: z.string().trim().min(2).max(80),
      email: z.string().trim().email(),
      country: z.enum(['IN', 'AE', 'GB', 'DE', 'US']),
      timezone: z.string().min(1).max(80),
      city: z.string().max(80),
      color: z.number().int().min(0).max(5),
    })).mutation(async ({ ctx, input }) => {
      await getOwnedTeam(ctx, input.teamId);
      try {
        new Intl.DateTimeFormat('en', { timeZone: input.timezone });
      } catch {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Choose a valid timezone.' });
      }
      const result = await ctx.supabase.from('members').insert({
        team_id: input.teamId,
        name: input.name,
        email: input.email.toLowerCase(),
        country: input.country,
        timezone: input.timezone,
        city: input.city,
        color: input.color,
      });
      if (result.error) throw new TRPCError({ code: 'CONFLICT', message: 'Could not add member. Check the email is not already on your team.' });
      return { success: true };
    }),
  }),
  swap: t.router({
    preview: protectedProcedure.input(z.object({
      rotaId: z.string().uuid(),
      sourceId: z.string(),
      targetId: z.string(),
    })).query(async ({ ctx, input }) => {
      const { data: rota, error } = await ctx.supabase.from('rotas').select('*').eq('id', input.rotaId).single();
      if (error || !rota) throw new TRPCError({ code: 'NOT_FOUND', message: 'Rota not found.' });
      const { data: members, error: memberError } = await ctx.supabase.from('members').select('*').eq('team_id', rota.team_id);
      if (memberError) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: memberError.message });
      return previewSwap(rota.shifts as unknown as Shift[], input.sourceId, input.targetId, (members ?? []) as Member[]);
    }),
    request: protectedProcedure.input(z.object({
      rotaId: z.string().uuid(),
      sourceId: z.string(),
      targetId: z.string(),
    })).mutation(async ({ ctx, input }) => {
      const userId = requireUser(ctx);
      const { data: rota, error } = await ctx.supabase.from('rotas').select('*').eq('id', input.rotaId).single();
      if (error || !rota) throw new TRPCError({ code: 'NOT_FOUND', message: 'Rota not found.' });
      const { data: members, error: memberError } = await ctx.supabase.from('members').select('*').eq('team_id', rota.team_id);
      if (memberError) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: memberError.message });
      const shifts = rota.shifts as unknown as Shift[];
      const source = shifts.find((shift) => shift.id === input.sourceId);
      const target = shifts.find((shift) => shift.id === input.targetId);
      if (!source || !target || !members?.some((member) => member.id === source.memberId && member.user_id === userId)) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'You can only request a swap for your own shift.' });
      }
      const preview = previewSwap(shifts, input.sourceId, input.targetId, members as Member[]);
      if (!preview.allowed) throw new TRPCError({ code: 'BAD_REQUEST', message: preview.reason });
      const result = await ctx.supabase.from('swaps').insert({
        rota_id: rota.id,
        from_member_id: source.memberId,
        to_member_id: target.memberId,
        source_shift: source.id,
        target_shift: target.id,
      });
      if (result.error) throw new TRPCError({ code: 'CONFLICT', message: 'The request could not be sent. Refresh the rota and try again.' });
      return { success: true };
    }),
    respond: protectedProcedure.input(z.object({
      id: z.string().uuid(),
      accept: z.boolean(),
    })).mutation(async ({ ctx, input }) => {
      const result = await ctx.supabase.rpc('respond_swap', { swap_id: input.id, accept: input.accept });
      if (result.error) throw new TRPCError({ code: 'FORBIDDEN', message: 'Only the recipient can accept, and assignments must still be eligible.' });
      return { success: true };
    }),
  }),
});

export type AppRouter = typeof appRouter;
export { createContext };
