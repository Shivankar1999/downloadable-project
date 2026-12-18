import Link from 'next/link';

export const metadata = {
  title: 'Request Account Deletion | Rota',
  description: 'Request deletion of your Rota account and associated personal data.',
};

export default function AccountDeletionPage() {
  return (
    <main className="legal-page">
      <article className="legal-card">
        <Link className="brand" href="/">rota<span>.</span></Link>
        <p className="eyebrow">YOUR ACCOUNT</p>
        <h1>Request account deletion</h1>
        <p className="muted">Rota reviews deletion requests manually to protect accounts and avoid disrupting a team&apos;s rota.</p>

        <ol>
          <li>Send a request from the email address registered to your Rota account.</li>
          <li>Include the subject <strong>Rota account deletion request</strong>. Do not send your password or authentication codes.</li>
          <li>We will verify the request. If you are a team lead, we will contact you to coordinate transferring or closing your workspace before processing deletion.</li>
          <li>After verification and workspace coordination, we will delete your account and associated personal data, except information we must retain for security or legal obligations.</li>
        </ol>

        <a className="button primary legal-action" href="mailto:sgaur2424@gmail.com?subject=Rota%20account%20deletion%20request">Email a deletion request</a>
        <p className="small muted">If your email app does not open, email <a href="mailto:sgaur2424@gmail.com">sgaur2424@gmail.com</a> with the subject above.</p>
        <p className="legal-back"><Link href="/privacy">Read the privacy policy</Link> · <Link href="/">Back to Rota</Link></p>
      </article>
    </main>
  );
}
