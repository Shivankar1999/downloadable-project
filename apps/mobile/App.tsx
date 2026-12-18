import 'react-native-url-polyfill/auto';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { httpBatchLink } from '@trpc/client';
import { createTRPCReact } from '@trpc/react-query';
import { createClient, type Session } from '@supabase/supabase-js';
import type { AppRouter } from '@rota/api';
import type { Member, Shift, Workspace } from '@rota/shared';
import { timeLabel } from '@rota/shared';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const apiUrl = process.env.EXPO_PUBLIC_API_URL;
const privacyUrl = 'https://rota-web-two.vercel.app/privacy';
const accountDeletionUrl = 'https://rota-web-two.vercel.app/account-deletion';
if (!supabaseUrl || !supabaseKey || !apiUrl) {
  throw new Error('Set EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY and EXPO_PUBLIC_API_URL.');
}

async function openLegalPage(url: string) {
  try {
    await Linking.openURL(url);
  } catch (error) {
    Alert.alert('Could not open page', error instanceof Error ? error.message : 'Please try again.');
  }
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
const trpc = createTRPCReact<AppRouter>();

function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  const [client] = useState(() => trpc.createClient({
    links: [httpBatchLink({
      url: `${apiUrl}/trpc`,
      async headers() {
        const { data: { session } } = await supabase.auth.getSession();
        return session ? { authorization: `Bearer ${session.access_token}` } : {};
      },
    })],
  }));
  return <trpc.Provider client={client} queryClient={queryClient}><QueryClientProvider client={queryClient}>{children}</QueryClientProvider></trpc.Provider>;
}

export default function App() {
  return <Providers><RotaApp /></Providers>;
}

function RotaApp() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [signUp, setSignUp] = useState(false);
  const [authPending, setAuthPending] = useState(false);
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [sourceShift, setSourceShift] = useState('');
  const [targetShift, setTargetShift] = useState('');
  const [showTeam, setShowTeam] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => data.subscription.unsubscribe();
  }, []);

  const workspaceQuery = trpc.workspace.get.useQuery({ month }, { enabled: Boolean(session), retry: false });
  const workspace = workspaceQuery.data as Workspace | undefined;
  const shifts = workspace?.rota?.shifts ?? [];
  const members = workspace?.members ?? [];
  const me = members.find((member) => member.user_id === workspace?.userId);
  const myShifts = shifts.filter((shift) => shift.memberId === me?.id && Date.parse(shift.end) >= Date.now());
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const preview = trpc.swap.preview.useQuery({
    rotaId: workspace?.rota?.id ?? '',
    sourceId: sourceShift,
    targetId: targetShift,
  }, { enabled: Boolean(workspace?.rota && sourceShift && targetShift) });
  const request = trpc.swap.request.useMutation({
    onSuccess: async () => {
      await workspaceQuery.refetch();
      setSourceShift('');
      setTargetShift('');
      Alert.alert('Request sent', 'The rota will only change if the recipient accepts.');
    },
    onError: (error) => Alert.alert('Could not request swap', error.message),
  });
  const respond = trpc.swap.respond.useMutation({
    onSuccess: () => workspaceQuery.refetch(),
    onError: (error) => Alert.alert('Could not respond', error.message),
  });

  const pendingForMe = useMemo(() => (workspace?.swaps ?? []).filter((swap) =>
    swap.status === 'pending' && members.find((member) => member.id === swap.to_member_id)?.user_id === workspace?.userId
  ), [members, workspace]);

  async function submitAuth() {
    setAuthPending(true);
    try {
      if (signUp) {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { name } } });
        if (error) throw error;
        if (!data.session) Alert.alert('Confirm your email', 'Check your inbox, then sign in.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (error) {
      Alert.alert('Sign-in failed', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setAuthPending(false);
    }
  }

  async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) Alert.alert('Could not sign out', error.message);
  }

  function shiftLabel(shift: Shift, member?: Member) {
    const localDate = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: timezone }).format(new Date(shift.start));
    return `${localDate} · ${timeLabel(shift.start, timezone)}${member ? ` · ${member.name}` : ''}`;
  }

  if (!authReady) return <SafeAreaView style={styles.center}><ActivityIndicator color="#286144" /></SafeAreaView>;

  if (!session) return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <View style={styles.authWrap}>
        <Text style={styles.brand}>rota<Text style={styles.brandDot}>.</Text></Text>
        <Text style={styles.eyebrow}>ON CALL. IN BALANCE.</Text>
        <Text style={styles.title}>{signUp ? 'Create your account' : 'Welcome back'}</Text>
        <Text style={styles.muted}>Your team rota, in your local time.</Text>
        {signUp && <TextInput style={styles.input} placeholder="Name" value={name} onChangeText={setName} autoComplete="name" />}
        <TextInput style={styles.input} placeholder="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
        <TextInput style={styles.input} placeholder="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete={signUp ? 'new-password' : 'current-password'} />
        <Pressable style={styles.primaryButton} onPress={submitAuth} disabled={authPending}>
          <Text style={styles.primaryText}>{authPending ? 'Please wait…' : signUp ? 'Create account' : 'Sign in'}</Text>
        </Pressable>
        <Pressable onPress={() => setSignUp(!signUp)}><Text style={styles.linkText}>{signUp ? 'Already registered? Sign in' : 'New here? Create an account'}</Text></Pressable>
        <View style={styles.legalLinks}>
          <Pressable onPress={() => openLegalPage(privacyUrl)}><Text style={styles.legalLinkText}>Privacy policy</Text></Pressable>
          <Pressable onPress={() => openLegalPage(accountDeletionUrl)}><Text style={styles.legalLinkText}>Request account deletion</Text></Pressable>
        </View>
      </View>
    </SafeAreaView>
  );

  if (workspaceQuery.isLoading) return <SafeAreaView style={styles.center}><ActivityIndicator color="#286144" /><Text style={styles.muted}>Loading your rota…</Text></SafeAreaView>;
  if (workspaceQuery.error || !workspace) return <SafeAreaView style={styles.center}><Text style={styles.errorText}>{workspaceQuery.error?.message ?? 'Could not load your team.'}</Text><Pressable onPress={() => workspaceQuery.refetch()}><Text style={styles.linkText}>Try again</Text></Pressable><Pressable onPress={signOut}><Text style={styles.linkText}>Sign out</Text></Pressable></SafeAreaView>;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View><Text style={styles.brand}>rota<Text style={styles.brandDot}>.</Text></Text><Text style={styles.muted}>{workspace.team.name}</Text></View>
          <Pressable onPress={signOut}><Text style={styles.linkText}>Sign out</Text></Pressable>
        </View>
        <View style={styles.monthLine}>
          <Text style={styles.title}>My on-call</Text>
          <View style={styles.monthButtons}>
            <Pressable style={styles.smallButton} onPress={() => setMonth(addMonth(month, -1))}><Text>‹</Text></Pressable>
            <Text style={styles.monthText}>{month}</Text>
            <Pressable style={styles.smallButton} onPress={() => setMonth(addMonth(month, 1))}><Text>›</Text></Pressable>
          </View>
        </View>
        <Text style={styles.sectionTitle}>Upcoming shifts · {timezone}</Text>
        {!myShifts.length && <Text style={styles.empty}>No upcoming shifts assigned to your account.</Text>}
        {myShifts.map((shift) => <View style={styles.shiftCard} key={shift.id}>
          <Text style={styles.shiftDate}>{shiftLabel(shift)}</Text>
          <Text style={styles.shiftMeta}>{timeLabel(shift.start, timezone)}–{timeLabel(shift.end, timezone)} local</Text>
          <Text style={styles.reason}>{shift.reason}</Text>
          <Pressable style={styles.lightButton} onPress={() => setSourceShift(shift.id)}><Text style={styles.lightButtonText}>{sourceShift === shift.id ? 'Selected for swap' : 'Choose for swap'}</Text></Pressable>
        </View>)}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Team rota</Text>
          <Pressable style={styles.lightButton} onPress={() => setShowTeam(!showTeam)}><Text style={styles.lightButtonText}>{showTeam ? 'My shifts' : 'Show team shifts'}</Text></Pressable>
        </View>
        {showTeam && shifts.map((shift) => {
          const member = members.find((item) => item.id === shift.memberId);
          const target = targetShift === shift.id;
          return <Pressable style={[styles.teamShift, target && styles.selected]} key={shift.id} onPress={() => { if (shift.memberId && shift.memberId !== me?.id) setTargetShift(shift.id); }}>
            <Text style={styles.shiftDate}>{shiftLabel(shift, member)}</Text>
            <Text style={styles.shiftMeta}>{member?.timezone ?? 'Uncovered'}</Text>
          </Pressable>;
        })}
        {sourceShift && targetShift && <View style={styles.previewCard}>
          <Text style={styles.sectionTitle}>Swap preview</Text>
          {preview.isLoading ? <ActivityIndicator color="#286144" /> : <><Text style={preview.data?.allowed ? styles.okText : styles.errorText}>{preview.data?.reason ?? preview.error?.message}</Text>{preview.data?.allowed && <Text style={styles.muted}>Fairness: {preview.data.before} → {preview.data.after}</Text>}
            <Pressable style={styles.primaryButton} disabled={!preview.data?.allowed || request.isPending} onPress={() => request.mutate({ rotaId: workspace.rota!.id, sourceId: sourceShift, targetId: targetShift })}><Text style={styles.primaryText}>{request.isPending ? 'Sending…' : 'Send request'}</Text></Pressable></>}
        </View>}

        {pendingForMe.length > 0 && <View style={styles.sectionBlock}>
          <Text style={styles.sectionTitle}>Swap requests for you</Text>
          {pendingForMe.map((swap) => <View style={styles.requestCard} key={swap.id}>
            <Text style={styles.shiftDate}>{members.find((member) => member.id === swap.from_member_id)?.name} asks to exchange shifts</Text>
            <Text style={styles.shiftMeta}>{swap.source_shift} ↔ {swap.target_shift}</Text>
            <View style={styles.row}>
              <Pressable style={styles.lightButton} onPress={() => respond.mutate({ id: swap.id, accept: false })}><Text style={styles.lightButtonText}>Decline</Text></Pressable>
              <Pressable style={styles.primaryButton} onPress={() => respond.mutate({ id: swap.id, accept: true })}><Text style={styles.primaryText}>Accept</Text></Pressable>
            </View>
          </View>)}
        </View>}
        <View style={styles.legalLinks}>
          <Pressable onPress={() => openLegalPage(privacyUrl)}><Text style={styles.legalLinkText}>Privacy policy</Text></Pressable>
          <Pressable onPress={() => openLegalPage(accountDeletionUrl)}><Text style={styles.legalLinkText}>Request account deletion</Text></Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function addMonth(month: string, delta: number) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + delta);
  return date.toISOString().slice(0, 7);
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f7f7f3' },
  center: { flex: 1, backgroundColor: '#f7f7f3', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  content: { padding: 20, paddingBottom: 38 },
  authWrap: { flex: 1, justifyContent: 'center', padding: 26 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 },
  brand: { fontSize: 28, fontWeight: '700', color: '#29352f', letterSpacing: -1 },
  brandDot: { color: '#789a77' },
  eyebrow: { color: '#718277', fontSize: 10, letterSpacing: 1.4, fontWeight: '700', marginTop: 16 },
  title: { color: '#29352f', fontSize: 23, fontWeight: '600', marginTop: 12, marginBottom: 8 },
  muted: { color: '#758078', fontSize: 12, lineHeight: 18, marginBottom: 10 },
  input: { borderWidth: 1, borderColor: '#e4e8e2', backgroundColor: '#fff', borderRadius: 8, padding: 13, marginTop: 12, color: '#29352f' },
  primaryButton: { backgroundColor: '#286144', paddingVertical: 12, paddingHorizontal: 15, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  primaryText: { color: '#fff', fontWeight: '600', fontSize: 12 },
  linkText: { color: '#286144', fontWeight: '600', fontSize: 12, paddingVertical: 12 },
  monthLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  monthButtons: { flexDirection: 'row', gap: 9, alignItems: 'center' },
  monthText: { fontSize: 12, color: '#4b5a50' },
  smallButton: { borderWidth: 1, borderColor: '#e4e8e2', backgroundColor: '#fff', borderRadius: 7, width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { fontSize: 15, fontWeight: '600', color: '#29352f', marginBottom: 10 },
  shiftCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e4e8e2', borderRadius: 10, padding: 14, marginBottom: 10 },
  shiftDate: { fontSize: 12, fontWeight: '600', color: '#29352f' },
  shiftMeta: { fontSize: 10, color: '#758078', marginTop: 5 },
  reason: { fontSize: 11, color: '#758078', lineHeight: 16, marginTop: 10 },
  lightButton: { paddingVertical: 8, paddingHorizontal: 10, borderWidth: 1, borderColor: '#e4e8e2', borderRadius: 7, alignSelf: 'flex-start', marginTop: 10, backgroundColor: '#fff' },
  lightButtonText: { color: '#286144', fontSize: 11, fontWeight: '600' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18 },
  teamShift: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e4e8e2', borderRadius: 8, padding: 12, marginBottom: 7 },
  selected: { borderColor: '#286144', backgroundColor: '#edf4ee' },
  previewCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e4e8e2', borderRadius: 10, padding: 14, marginTop: 16 },
  okText: { color: '#286144', fontSize: 12, lineHeight: 18 },
  errorText: { color: '#a13d36', fontSize: 12, lineHeight: 18 },
  requestCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e4e8e2', borderRadius: 10, padding: 13, marginBottom: 9 },
  row: { flexDirection: 'row', gap: 9, alignItems: 'center' },
  sectionBlock: { marginTop: 18 },
  empty: { color: '#758078', fontSize: 12, paddingVertical: 18 },
  legalLinks: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 16, marginTop: 20 },
  legalLinkText: { color: '#286144', fontSize: 11, fontWeight: '600', paddingVertical: 6 },
});
