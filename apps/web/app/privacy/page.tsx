import Link from 'next/link';

export const metadata = {
  title: 'Privacy Policy | Rota',
  description: 'How Rota handles account, team, rota, and swap information.',
};

export default function PrivacyPage() {
  return (
    <main className="legal-page">
      <article className="legal-card">
        <Link className="brand" href="/">rota<span>.</span></Link>
        <p className="eyebrow">PRIVACY</p>
        <h1>Privacy policy</h1>
        <p className="muted">Last updated: December 18, 2026</p>

        <p>Rota helps teams plan and manage on-call schedules. This policy explains what information is used to provide the Rota web and mobile apps and how to request its deletion.</p>

        <h2>Information used by Rota</h2>
        <ul>
          <li><strong>Account information:</strong> name and email address. Supabase Auth manages your password; Rota does not store or receive your plaintext password.</li>
          <li><strong>Team information:</strong> team membership and the name, email, country, city, and timezone used to manage on-call eligibility.</li>
          <li><strong>Scheduling information:</strong> rota months, shift assignments and reasons, holiday dates, and swap requests and decisions.</li>
          <li><strong>Support messages:</strong> information you choose to include when contacting Rota about your account or a deletion request.</li>
        </ul>

        <h2>How information is used and shared</h2>
        <p>Rota uses this information to authenticate users, show team schedules, determine eligible assignments, balance workloads, process swaps, and protect the service. Team members with access to a workspace can see that workspace&apos;s member and rota information.</p>
        <p>Rota uses service providers to operate the app: Supabase for authentication and database hosting, Render for the API, and Vercel for the web app. The API may request public-holiday information from Nager.Date using country and date information; it does not need to send your password. These providers process information to provide their services under their own policies.</p>
        <p>Rota does not sell personal information or use it for advertising.</p>

        <h2>Retention and deletion</h2>
        <p>Information is retained while it is needed to operate your account and team workspace. You may request account and associated personal-data deletion at any time using the <Link href="/account-deletion">account deletion page</Link>. Requests are reviewed manually so identity and team-workspace impact can be checked. For a team lead, Rota will contact you to coordinate the workspace before processing deletion. Limited information may be retained when required for security or legal obligations; any such retention will be explained.</p>

        <h2>Security</h2>
        <p>Rota uses authenticated API access and database access controls. No internet service can guarantee absolute security; contact us promptly if you believe your account has been used without permission.</p>

        <h2>Contact</h2>
        <p>For privacy questions or account requests, email <a href="mailto:sgaur2424@gmail.com">sgaur2424@gmail.com</a>.</p>
        <p className="legal-back"><Link href="/">Back to Rota</Link></p>
      </article>
    </main>
  );
}
