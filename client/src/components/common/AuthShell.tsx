import type { ReactNode } from "react";
import { Link } from "react-router-dom";

/**
 * The sign-in, sign-up, verify and invitation pages: a Deep Lagoon panel on the left
 * ("Work, on the record.") and the form on Mist to the right. On a phone the panel
 * gives way to the logo at the top of the form.
 */
export default function AuthShell({ children, lede }: { children: ReactNode; lede?: string }) {
  return (
    <div className="login-page">
      <aside className="auth-aside">
        <Link to="/" className="auth-aside-brand" aria-label="Apraizal home">
          <img src="/images/image-logo.png" alt="" width={30} height={30} />
          <span>Apraizal</span>
        </Link>
        <div className="auth-aside-copy">
          <p className="auth-aside-title">Work, on the record.</p>
          <p className="auth-aside-lede">
            {lede ?? "Pick up where your team left off: tasks to log, work to approve and key results moving."}
          </p>
        </div>
        <p className="auth-aside-foot">hello@apraizal.net · apraizal.net</p>
      </aside>
      <main className="auth-main">
        <div className="login-card">{children}</div>
      </main>
    </div>
  );
}
