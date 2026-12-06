import { Link } from 'react-router-dom';
import '../styles/LandingPage.css';

const SIGNUP = '/login?mode=admin_signup';
const DEMO = 'mailto:hello@apraizal.com?subject=Apraizal%20demo';

const NAV = [
  ['#product', 'Product'], ['#how', 'How it works'], ['#everyone', 'For staff'], ['#ai', 'AI reports'], ['#pricing', 'Pricing'], ['#faq', 'FAQ'],
];

const STEPS = [
  ['Assign the work', 'Create tasks with an owner, priority and deadline, and link each one to an OKR.'],
  ['Submit for review', 'Staff move tasks from To do to In progress, submit finished work for review, and complete a self-review each cycle.'],
  ['Approve and verify', 'Managers approve completed tasks. Only verified work counts towards the record.'],
  ['Generate the appraisal', 'Create a report for a person, a team or the whole organisation for any review cycle.'],
];

const STAFF_POINTS = [
  'See your own tasks in My Tasks, and the work you help others with in Supporting.',
  'Know which company objective each task contributes to.',
  'Submit finished work for review and see when it is approved.',
  'Write your own self-review each cycle, with evidence attached to every objective.',
  'Build a record of your contribution through the year, so review time holds no surprises.',
];

const MANAGER_POINTS = [
  'Assign tasks, link them to OKRs and KPIs, and approve completed work.',
  'Spot pending and overdue work, and send alerts to follow up.',
  'Organise people into teams, each with a lead.',
  'Generate appraisal reports for a person, a team or the organisation.',
];

const OBJECTIVES = [
  { title: 'Cut invoice turnaround to 3 days', files: 3, due: 'Jun 2027', on: true },
  { title: 'Complete a project management course', files: 1, due: 'Feb 2027', on: true },
  { title: 'Launch the customer feedback survey', files: 0, due: 'May 2027', on: false },
];

const TASKS = [
  { title: 'Draft the Q1 onboarding checklist', okr: 'Faster onboarding', owner: 'Tolu Adeyemi', status: 'IN REVIEW', tone: 'wait', pri: 'HIGH', due: '12 Dec' },
  { title: 'Reconcile November vendor invoices', okr: 'Close books on time', owner: 'Chinedu Eze', status: 'COMPLETED', tone: 'ok', pri: 'HIGH', due: '5 Dec' },
  { title: 'Update the support FAQ', okr: 'General', owner: 'Amaka Bello', status: 'OVERDUE', tone: 'late', pri: 'LOW', due: '28 Nov' },
  { title: 'Plan the sales team offsite', okr: 'Grow new accounts', owner: 'Ifeoma Nwosu', status: 'TO DO', tone: 'plain', pri: 'HIGH', due: '18 Dec' },
];

const FEATURES = [
  ['OKRs and KPIs', 'Set objectives, assign key results or KPIs, record contributions, and link tasks to the outcomes they move.'],
  ['Teams and roles', 'Invite people one at a time or in bulk, give each a role, and add them to the teams they contribute to. Every team has a lead.'],
  ['A view for everyone', 'Admins see teams, appraisals and billing. Staff see their own tasks and the tasks they support, without the admin tools.'],
];

const TEAMS = [['Operations', 'Tolu Adeyemi', 6], ['Sales', 'Chinedu Eze', 4], ['Support', 'Amaka Bello', 3]] as const;

const AI_POINTS = [
  ['Built from verified data', 'Scores come from tasks completed, deadlines met and OKR impact in the review cycle you choose.'],
  ['Honest about gaps', 'If there’s no data for something, such as skills, the report says so instead of guessing.'],
  ['Human review required', 'Every report is decision support. A manager reviews it before any promotion or pay decision.'],
];

const USES = ['Performance reviews', 'Promotion readiness', 'Salary review support', 'Skills gap analysis', 'Team and organisation reports'];

const PLANS = [
  ['Up to 100 users', '₦10,000', '₦120,000'],
  ['Up to 250 users', '₦25,000', '₦300,000'],
  ['Up to 500 users', '₦55,000', '₦660,000'],
  ['Up to 1,000 users', '₦110,000', '₦1,320,000'],
];

const FAQ = [
  ['Who is Apraizal for?', 'Everyone on the team. Staff use it to track their own work and see how it contributes to company objectives. Managers, team leads, HR admins and founders use it to approve work and run reviews from a clear record.'],
  ['How is it different from a task app?', 'Apraizal connects daily work (tasks, deadlines, submissions and approved contributions) to the OKRs it supports, then uses that record to produce appraisal reports.'],
  ['Does it track OKRs or KPIs?', 'Both. Set objectives with key results, or assign KPIs, to individuals and teams.'],
  ['Can staff appraise themselves?', 'Yes. Each cycle, staff complete a self-review against their objectives and attach evidence for each one.'],
  ['Does the AI decide promotions or pay?', 'No. Reports support promotion, salary and performance reviews, and a manager must review each one before any decision.'],
];

const PRODUCT_LINKS = [
  ['/performance-appraisal-software.html', 'Performance appraisals'],
  ['/okr-tracking-software.html', 'OKR tracking'],
  ['/kpi-tracking-software.html', 'KPI tracking'],
  ['/task-tracking-for-teams.html', 'Task tracking'],
  ['/ai-performance-reviews.html', 'AI reviews'],
];

const Brand = ({ dark = false }: { dark?: boolean }) => (
  <span className={`lp-brand${dark ? ' is-dark' : ''}`}>
    <img src="/images/image-logo.png" alt="" width={32} height={32} />
    <span className="lp-serif">Apraizal</span>
  </span>
);

const Stat = ({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) => (
  <div className="lp-stat">
    <div className="lp-stat-label">{label}</div>
    <div className={`lp-mono lp-stat-value${tone ? ` is-${tone}` : ''}`}>{value}</div>
    {sub && <div className="lp-stat-sub">{sub}</div>}
  </div>
);

/** The public home page: what Apraizal does, how it works, who it's for, pricing and questions. Mock data throughout. */
export default function LandingPage() {
  return (
    <div className="lp">
      <header className="lp-header">
        <div className="lp-wrap lp-header-row">
          <Link to="/" className="lp-brand-link" aria-label="Apraizal home"><Brand /></Link>
          <nav aria-label="Main" className="lp-nav">
            {NAV.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
          </nav>
          <div className="lp-header-actions">
            <Link to="/login" className="lp-login">Log in</Link>
            <Link to={SIGNUP} className="lp-btn is-accent">Get started free</Link>
          </div>
        </div>
      </header>

      <main>
        <section className="lp-rule">
          <div className="lp-wrap lp-hero">
            <div className="lp-hero-text">
              <p className="lp-eyebrow is-muted">PERFORMANCE MANAGEMENT FOR GROWING TEAMS</p>
              <h1 className="lp-serif lp-h1">Appraisals built from the work your team already does.</h1>
              <p className="lp-lead">
                Apraizal tracks tasks, OKRs and KPIs and records which work was approved. Staff can see how their work moves the
                company’s goals, and managers get a verified record to review from, not memory.
              </p>
              <div className="lp-actions">
                <Link to={SIGNUP} className="lp-btn is-accent is-lg">Get started free</Link>
                <a href={DEMO} className="lp-btn is-outline is-lg">Talk to us about a demo</a>
              </div>
              <p className="lp-small">Free for teams of up to 10. For everyone on the team: staff, team leads, managers, HR admins and founders.</p>
            </div>

            <div className="lp-hero-visual">
              <div className="lp-card lp-report">
                <div className="lp-report-head">
                  <span className="lp-serif lp-report-name">Tolu Adeyemi</span>
                  <span className="lp-serif lp-stamp">OFFICIAL RECORD</span>
                  <span className="lp-mono lp-tag">OPERATIONS</span>
                </div>
                <p className="lp-muted" style={{ margin: '6px 0 0', fontSize: 14 }}>Cycle: <span className="lp-mono">2026-04-01 to 2026-09-30</span></p>
                <p className="lp-serif lp-score">Score: <span className="lp-mono">82</span> out of 100. Score and narrative are consistent.</p>
                <div className="lp-metrics">
                  {[['91%', 'TASKS COMPLETED'], ['84%', 'DEADLINES MET'], ['72%', 'OKR IMPACT']].map(([v, l]) => (
                    <div key={l}><div className="lp-mono lp-metric-value">{v}</div><div className="lp-metric-label">{l}</div></div>
                  ))}
                </div>
                <div className="lp-notes">
                  <div><p className="lp-serif lp-note-title">STRENGTHS</p><p>Completed 21 of 23 assigned tasks; 16 were approved on first review.</p></div>
                  <div><p className="lp-serif lp-note-title">RECOMMENDATIONS</p><p>Review the three late tasks with Tolu to find blockers before the next cycle.</p></div>
                </div>
                <p className="lp-muted" style={{ margin: '14px 0 0', fontSize: 12 }}>Requires manager review before any promotion decision.</p>
              </div>
              <p className="lp-mono lp-caption">Sample report · mock data</p>
            </div>
          </div>
        </section>

        <section id="how" className="lp-dark">
          <div className="lp-wrap lp-pad-72">
            <p className="lp-eyebrow is-soft">HOW IT WORKS</p>
            <h2 className="lp-serif lp-h2" style={{ maxWidth: 720 }}>From a task on the board to a line in the appraisal.</h2>
            <div className="lp-steps">
              {STEPS.map(([title, text], i) => (
                <div key={title} className="lp-step">
                  <p className="lp-mono lp-step-num">{String(i + 1).padStart(2, '0')}</p>
                  <h3 className="lp-serif">{title}</h3>
                  <p>{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="everyone" className="lp-rule">
          <div className="lp-wrap lp-pad-80">
            <p className="lp-eyebrow">FOR EVERYONE ON THE TEAM</p>
            <h2 className="lp-serif lp-h2" style={{ maxWidth: 760 }}>Not just for managers. Built for the people doing the work.</h2>
            <div className="lp-split">
              <div className="lp-card lp-audience">
                <p className="lp-mono lp-kicker">FOR STAFF</p>
                <h3 className="lp-serif">Keep track of your work and see where it counts.</h3>
                <ul>{STAFF_POINTS.map((p) => <li key={p}>{p}</li>)}</ul>
                <div className="lp-mini-tabs">
                  <span>All Tasks</span><span className="is-on">My Tasks</span><span>Supporting</span><span>In Review</span><span>Completed</span>
                </div>
                <p className="lp-mono lp-caption is-left">Staff view</p>
              </div>
              <div className="lp-audience is-dark">
                <p className="lp-mono lp-kicker">FOR MANAGERS, HR AND FOUNDERS</p>
                <h3 className="lp-serif">Run fair reviews from verified work.</h3>
                <ul>{MANAGER_POINTS.map((p) => <li key={p}>{p}</li>)}</ul>
              </div>
            </div>

            <div className="lp-feature-row" style={{ marginTop: 64 }}>
              <div className="lp-feature-text">
                <p className="lp-eyebrow">SELF-REVIEW</p>
                <h3 className="lp-serif lp-h3">Have your say before your manager does.</h3>
                <p className="lp-body">
                  Each review cycle, staff see their objectives, the evidence they’ve attached, and how each one is going. They complete a
                  self-review by the due date, and can look back at their last rating.
                </p>
              </div>
              <div className="lp-feature-visual is-wide">
                <div className="lp-card lp-mock">
                  <div className="lp-stats">
                    <div className="lp-stat"><div className="lp-stat-label">MY REVIEW</div><div className="lp-serif lp-stat-word">Self-review</div><div className="lp-stat-sub">Due <span className="lp-mono">31 Mar</span></div></div>
                    <Stat label="OBJECTIVES" value="3" sub="2 on track, 1 not started" />
                    <div className="lp-stat"><div className="lp-stat-label">LAST RATING</div><div className="lp-serif lp-stat-word is-ok">Strong</div><div className="lp-stat-sub">2025 year-end</div></div>
                  </div>
                  <div className="lp-mock-head">
                    <span className="lp-serif" style={{ fontSize: 20, fontWeight: 700 }}>My objectives</span>
                    <span className="lp-fake-btn is-accent">Start self-review</span>
                  </div>
                  <div className="lp-table-box">
                    <table className="lp-table" style={{ minWidth: 520 }}>
                      <thead><tr><th>OBJECTIVE</th><th>EVIDENCE</th><th>DUE</th><th>STATUS</th></tr></thead>
                      <tbody>
                        {OBJECTIVES.map((o) => (
                          <tr key={o.title}>
                            <td className="is-strong">{o.title}</td>
                            <td className={o.files ? '' : 'lp-muted'}>{o.files ? <><span className="lp-mono">{o.files}</span> {o.files === 1 ? 'file' : 'files'}</> : 'No files yet'}</td>
                            <td className="lp-mono">{o.due}</td>
                            <td><span className={`lp-chip${o.on ? ' is-ok' : ''}`}>{o.on ? 'On track' : 'Not started'}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                <p className="lp-mono lp-caption">Staff view · mock data</p>
              </div>
            </div>
          </div>
        </section>

        <section id="product" className="lp-rule">
          <div className="lp-wrap lp-pad-80">
            <div className="lp-intro-row">
              <div style={{ flex: '1 1 420px', minWidth: 0 }}>
                <p className="lp-eyebrow">TASK TRACKER</p>
                <h2 className="lp-serif lp-h2">See what’s pending, overdue and done, at a glance.</h2>
              </div>
              <p className="lp-body" style={{ flex: '1 1 360px', margin: 0 }}>
                Filter by status, priority or owner. Use Send Alert to nudge people on overdue work, and track tasks waiting for your
                approval in their own tab.
              </p>
            </div>

            <div className="lp-card lp-mock" style={{ marginTop: 40 }}>
              <div className="lp-stats">
                <Stat label="TOTAL TASKS" value="48" />
                <Stat label="IN PROGRESS" value="14" tone="accent" />
                <Stat label="VERIFIED COMPLETED" value="29" tone="ok" />
                <Stat label="OVERDUE ITEMS" value="5" tone="accent" />
              </div>
              <div className="lp-mock-head" style={{ marginTop: 24 }}>
                <span className="lp-serif" style={{ fontSize: 22, fontWeight: 700 }}>Task Tracker</span>
                <div style={{ display: 'flex', gap: 10 }}>
                  <span className="lp-fake-btn">Send Alert</span>
                  <span className="lp-fake-btn is-accent">+ New Task</span>
                </div>
              </div>
              <div className="lp-mock-tabs">
                <span className="is-on">All Tasks</span><span>Pending</span><span>In Progress</span><span>In Review</span><span>Completed</span><span>Pending Approval</span><span>Overdue</span>
              </div>
              <div className="lp-table-box">
                <table className="lp-table" style={{ minWidth: 760 }}>
                  <thead><tr><th>TASK NAME</th><th>OKR</th><th>OWNER</th><th>STATUS</th><th>PRIORITY</th><th>TIMELINE</th></tr></thead>
                  <tbody>
                    {TASKS.map((t) => (
                      <tr key={t.title}>
                        <td className="is-strong">{t.title}</td>
                        <td style={{ fontSize: 13 }}>{t.okr}</td>
                        <td>{t.owner}</td>
                        <td><span className={`lp-mono lp-status is-${t.tone}`}>{t.status}</span></td>
                        <td><span className={t.pri === 'HIGH' ? 'lp-dot-high' : 'lp-dot-low'} aria-hidden>●</span> {t.pri}</td>
                        <td className="lp-mono">{t.due}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="lp-mono lp-caption" style={{ marginTop: 12 }}>Admin view · mock data</p>
            </div>

            <div className="lp-cards" style={{ marginTop: 48 }}>
              {FEATURES.map(([title, text]) => (
                <div key={title} className="lp-card lp-feature-card">
                  <h3 className="lp-serif">{title}</h3>
                  <p>{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-rule lp-soft">
          <div className="lp-wrap lp-pad-80 lp-feature-row is-centered">
            <div className="lp-feature-text">
              <p className="lp-eyebrow">TEAM</p>
              <h2 className="lp-serif lp-h2" style={{ marginBottom: 16 }}>Set up your organisation in minutes.</h2>
              <p className="lp-body">
                Add members with a name and email, choose their role and the teams they contribute to, and send the invite. Pending
                invites stay visible until they’re accepted.
              </p>
            </div>
            <div className="lp-feature-visual">
              <div className="lp-card lp-mock">
                <div className="lp-mock-head">
                  <span className="lp-serif" style={{ fontSize: 20, fontWeight: 700 }}>Teams</span>
                  <span className="lp-fake-btn is-dark">+ Create Team</span>
                </div>
                <div className="lp-stats" style={{ marginTop: 18 }}>
                  {TEAMS.map(([name, lead, n]) => (
                    <div key={name} className="lp-stat lp-team">
                      <div className="lp-serif" style={{ fontSize: 17, fontWeight: 700 }}>{name}</div>
                      <div className="lp-stat-sub" style={{ marginTop: 6 }}>Lead: {lead}</div>
                      <div style={{ fontSize: 13, fontWeight: 600, marginTop: 6 }}><span className="lp-mono">{n}</span> members</div>
                    </div>
                  ))}
                </div>
                <p className="lp-mono lp-caption" style={{ marginTop: 12 }}>Admin view · mock data</p>
              </div>
            </div>
          </div>
        </section>

        <section id="ai" className="lp-rule">
          <div className="lp-wrap lp-pad-80">
            <p className="lp-eyebrow">AI-ASSISTED APPRAISALS</p>
            <h2 className="lp-serif lp-h2" style={{ maxWidth: 760 }}>The report drafts the review. A manager makes the call.</h2>
            <div className="lp-ai-points">
              {AI_POINTS.map(([title, text]) => (
                <div key={title}>
                  <h3 className="lp-serif">{title}</h3>
                  <p>{text}</p>
                </div>
              ))}
            </div>
            <div className="lp-uses">{USES.map((u) => <span key={u}>{u}</span>)}</div>
          </div>
        </section>

        <section id="pricing" className="lp-rule lp-white">
          <div className="lp-wrap lp-pad-80">
            <p className="lp-eyebrow">PRICING</p>
            <h2 className="lp-serif lp-h2" style={{ marginBottom: 8 }}>Priced by team size.</h2>
            <p className="lp-body" style={{ margin: 0 }}>Prices in Nigerian naira (NGN). Start free and move up as your team grows.</p>
            <div className="lp-plans">
              <div className="lp-plan is-free">
                <p className="lp-plan-name">Up to 10 users</p>
                <p className="lp-mono lp-plan-price">Free</p>
                <p className="lp-plan-sub" style={{ marginBottom: 24 }}>No card needed</p>
                <Link to={SIGNUP} className="lp-btn is-accent is-block">Get started free</Link>
              </div>
              {PLANS.map(([name, month, year]) => (
                <div key={name} className="lp-plan">
                  <p className="lp-plan-name">{name}</p>
                  <p className="lp-mono lp-plan-price">{month}</p>
                  <p className="lp-plan-sub">per month · {year} a year</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="faq" className="lp-rule">
          <div className="lp-wrap lp-pad-80" style={{ maxWidth: 880 }}>
            <h2 className="lp-serif lp-h2" style={{ margin: '0 0 32px' }}>Questions</h2>
            <div className="lp-faq">
              {FAQ.map(([q, a]) => (
                <div key={q}>
                  <h3>{q}</h3>
                  <p>{a}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-dark">
          <div className="lp-wrap lp-pad-72 lp-cta">
            <h2 className="lp-serif">Start your team’s performance record today.</h2>
            <div className="lp-actions" style={{ marginTop: 0 }}>
              <Link to={SIGNUP} className="lp-btn is-accent is-lg">Get started free</Link>
              <a href={DEMO} className="lp-btn is-ghost is-lg">Talk to us</a>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-wrap lp-footer-row">
          <div style={{ flex: '1 1 260px' }}>
            <Brand dark />
            <p style={{ margin: '10px 0 0', lineHeight: 1.6 }}>Apraizal is a Volint product.</p>
            <p style={{ margin: '6px 0 0' }}><a href="mailto:hello@apraizal.com" className="is-light">hello@apraizal.com</a></p>
          </div>
          <div className="lp-footer-col">
            <p>Product</p>
            {PRODUCT_LINKS.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
          </div>
          <div className="lp-footer-col">
            <p>Company</p>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
            <Link to="/login">Log in</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
