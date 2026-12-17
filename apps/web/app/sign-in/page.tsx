'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../src/lib/supabase';

export default function SignInPage() {
  const router = useRouter();
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const [canResend, setCanResend] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    setPending(true);
    try {
      if (isSignUp) {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { name }, emailRedirectTo: `${window.location.origin}/dashboard` },
        });
        if (signUpError) throw signUpError;
        if (data.session) router.replace('/dashboard');
        else {
          setCanResend(true);
          setNotice('Supabase accepted the signup. Check your inbox and spam folder for the confirmation link.');
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
        if (signInError) throw signInError;
        router.replace('/dashboard');
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Sign-in failed.';
      setError(message);
      if (!isSignUp && /email not confirmed/i.test(message)) setCanResend(true);
    } finally {
      setPending(false);
    }
  }

  async function resendConfirmation() {
    setError('');
    setNotice('');
    setPending(true);
    try {
      const { error: resendError } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: { emailRedirectTo: `${window.location.origin}/dashboard` },
      });
      if (resendError) throw resendError;
      setNotice('If this address has an unconfirmed account, Supabase sent another confirmation link. Check your inbox and spam folder.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not resend the confirmation email.');
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <Link href="/" className="brand">rota<span>.</span></Link>
        <p className="eyebrow">ON CALL. IN BALANCE.</p>
        <h1>{isSignUp ? 'Create your workspace.' : 'Welcome back.'}</h1>
        <p className="muted">{isSignUp ? 'Invited engineers should use the email added by their team lead.' : 'Sign in to see your team’s schedule and upcoming shifts.'}</p>
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p className="success" role="status">{notice}</p>}
        {(canResend || (!isSignUp && Boolean(email.trim()))) && <button className="text-button" type="button" disabled={pending || !email.trim()} onClick={resendConfirmation}>Resend confirmation email</button>}
        <form className="form" onSubmit={submit}>
          {isSignUp && <label>Name<input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required minLength={2} /></label>}
          <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required /></label>
          <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={isSignUp ? 'new-password' : 'current-password'} minLength={8} required /></label>
          <button className="button primary" disabled={pending}>{pending ? 'Please wait…' : isSignUp ? 'Create account' : 'Sign in'}</button>
        </form>
        <button className="text-button" onClick={() => { setIsSignUp(!isSignUp); setError(''); setNotice(''); }}>
          {isSignUp ? 'Already have an account? Sign in' : 'New to Rota? Create an account'}
        </button>
      </section>
    </main>
  );
}
