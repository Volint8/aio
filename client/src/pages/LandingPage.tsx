import { Link } from 'react-router-dom';
import '../styles/LandingPage.css';

const SIGNUP = '/login?mode=admin_signup';
const EMAIL = 'mailto:hello@apraizal.net';
const WALKTHROUGH = 'mailto:hello@apraizal.net?subject=Apraizal%20walkthrough';

const NAV = [['#how', 'How it works'], ['#scoring', 'Impact scoring'], ['#roles', 'For your team'], ['#pricing', 'Pricing']];

const BREAKDOWN = [['Outcome', 40, 82], ['Contribution', 30, 76], ['Delivery', 15, 80], ['Quality', 15, 70]] as const;

const PROBLEMS = [
  ['Subjective', 'They rest on one manager’s view, so two people doing the same work can get very different reviews.'],
  ['Rushed', 'They are squeezed into the last weeks of a cycle, when everyone is busy with other deadlines.'],
  ['Written from memory', 'Recent, visible work wins, and steady work from earlier in the year is forgotten.'],
];

const PARTS = [
  ['Outcome', '40%', 'Did the key results this person works on move?'],
  ['Contribution', '30%', 'How much of that movement came from them?'],
  ['Delivery', '15%', 'Is work finished by its due date?'],
  ['Quality', '15%', 'Is work right the first time, as rated by the lead?'],
];

const PURPOSES = ['Annual review', 'Salary review', 'Promotion', 'Confirmation after probation', 'Bonus or recognition', 'Performance improvement'];

const ROLES = [
  ['Admin', 'HR lead, founder or MD', 'Sets up teams and OKRs, sees progress and key results at risk across the organisation, and generates appraisals.'],
  ['Team lead', 'Runs one or more teams', 'Works through an approval queue on their phone, gives quality ratings and comments, and sees which tasks are overdue.'],
  ['Staff', 'Every team member', 'Logs tasks in seconds, sees how their work moves the key results, and gets notified when work is approved or returned.'],
];

const TRUST = [
  ['A human signs off', 'Apraizal never makes or recommends a pay, promotion or exit decision. The summary is a draft until a person reviews it.'],
  ['A full audit trail', 'Every OKR edit, approval, return and appraisal change is logged with who, what and when. Logs cannot be edited.'],
  ['Your data stays yours', <>Each organisation’s data is kept separate, handled under the Nigeria Data Protection Act <span className="lp-mono">2023</span>.</>],
  ['Works on a slow connection', 'Installs as an app on Android, iOS and desktop. Logging and approving work well on a mid-range phone.'],
] as const;

const PRODUCT_LINKS = [
  ['/performance-appraisal-software.html', 'Performance appraisals'],
  ['/okr-tracking-software.html', 'OKR tracking'],
  ['/kpi-tracking-software.html', 'KPI tracking'],
  ['/task-tracking-for-teams.html', 'Task tracking'],
  ['/ai-performance-reviews.html', 'AI reviews'],
  ['/faq.html', 'FAQ'],
];

const Brand = ({ small = false }: { small?: boolean }) => (
  <span className={`lp-brand${small ? ' is-small' : ''}`}>
    <img src="/images/image-logo.png" alt="" width={small ? 22 : 28} height={small ? 22 : 28} />
    <span className="lp-disp">Apraizal</span>
  </span>
);

const Check = () => (
  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" className="lp-check">
    <path d="M4 12l5 5L20 6" />
  </svg>
);

/** The public home page, as in the Apraizal design: the problem, how it works, impact scoring, roles, trust and pricing. */
export default function LandingPage() {
  return (
    <div className="lp">
      <header className="lp-header">
        <div className="lp-wrap lp-header-row">
          <Link to="/" className="lp-home" aria-label="Apraizal home"><Brand /></Link>
          <nav aria-label="Main" className="lp-nav">
            {NAV.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
          </nav>
          <div className="lp-header-actions">
            <Link to="/login" className="lp-btn is-outline">Sign in</Link>
            <Link to={SIGNUP} className="lp-btn is-primary">Start free</Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section id="top" className="lp-wrap lp-hero">
          <div className="lp-hero-text">
            <h1 className="lp-disp lp-h1">Measure the impact of your staff.</h1>
            <p className="lp-disp lp-hero-sub">Appraise in one click, any time.</p>
            <p className="lp-lead">
              Staff log their work against your OKRs and team leads approve it as it happens. So whenever you need an appraisal,
              for one person, a team or the whole organisation, the evidence is already there.
            </p>
            <div className="lp-actions">
              <Link to={SIGNUP} className="lp-btn is-primary is-lg">Start free</Link>
              <a href="#scoring" className="lp-btn is-outline is-lg">See how scoring works</a>
            </div>
            <p className="lp-small">
              Free for organisations with fewer than <span className="lp-mono">10</span> staff · Installs as an app on Android, iOS and desktop
            </p>
          </div>

          <div className="lp-slab">
            <div className="lp-report">
              <div className="lp-report-head">
                <div>
                  <p className="lp-lbl">Appraisal · Annual review</p>
                  <p className="lp-disp lp-report-name">Bisi Adeyemi</p>
                  <p className="lp-meta">Learning team · <span className="lp-mono">1 Jan – 31 Dec 2026</span></p>
                </div>
                <div className="lp-stamp"><span className="lp-mono">VERIFIED</span></div>
              </div>
              <div className="lp-report-score">
                <div className="lp-score">
                  <p className="lp-lbl">Impact score</p>
                  <p className="lp-mono lp-score-value">78</p>
                  <p className="lp-mono lp-meta">of 100</p>
                </div>
                <div className="lp-bars">
                  {BREAKDOWN.map(([part, weight, value]) => (
                    <div key={part} className="lp-bar-row">
                      <span>{part} <span className="lp-mono lp-muted">{weight}%</span></span>
                      <span className="lp-bar" aria-hidden="true"><span style={{ width: `${value}%` }} /></span>
                      <span className="lp-mono lp-right">{value}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="lp-report-foot">
                <div className="lp-between"><span>Enrol 200 learners by March</span><span className="lp-mono">135 / 200 · share 34%</span></div>
                <div className="lp-between"><span>Tasks approved on time</span><span className="lp-mono">41 of 48</span></div>
                <p className="lp-muted" style={{ margin: '4px 0 0' }}>
                  Finalised by Tunde Bello · <span className="lp-mono">9 Dec 2026</span> · traceable to <span className="lp-mono">48</span> approved tasks
                </p>
              </div>
            </div>
            <p className="lp-slab-caption">Example appraisal. Every number links back to the approved tasks behind it.</p>
          </div>
        </section>

        {/* The problem */}
        <section className="lp-band">
          <div className="lp-wrap lp-split lp-pad-80">
            <div className="lp-split-head">
              <p className="lp-lbl lp-eyebrow">The problem</p>
              <h2 className="lp-disp lp-h2">Most appraisals are subjective, rushed or written from memory.</h2>
              <p className="lp-muted lp-sub">That makes them hard to defend when they drive pay, promotion or exit decisions.</p>
            </div>
            <ol className="lp-problems">
              {PROBLEMS.map(([title, body], i) => (
                <li key={title}>
                  <span className="lp-mono lp-muted">{String(i + 1).padStart(2, '0')}</span>
                  <div><p className="lp-h3">{title}</p><p className="lp-muted">{body}</p></div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="lp-wrap lp-pad-96">
          <p className="lp-lbl lp-eyebrow">How it works</p>
          <h2 className="lp-disp lp-h2" style={{ maxWidth: 720 }}>Scattered work in, a verified performance record out.</h2>
          <p className="lp-muted lp-intro">
            Everything hangs off one chain: objective, key result, task, approval. The appraisal reads that chain for the people and period you choose.
          </p>
          <div className="lp-grid">
            <div className="lp-step">
              <div className="lp-between"><span className="lp-mono lp-step-num">01</span><span className="lp-lbl lp-chip">Admin</span></div>
              <p className="lp-h3">Set the OKRs</p>
              <p className="lp-muted">Create objectives and measurable key results, assign them to teams. Everyone can see them, so nobody is left out.</p>
              <div className="lp-step-foot"><span>Enrol 200 learners</span><br /><span className="lp-mono lp-muted">Baseline 120 · Target 200</span></div>
            </div>
            <div className="lp-step">
              <div className="lp-between"><span className="lp-mono lp-step-num">02</span><span className="lp-lbl lp-chip">Staff</span></div>
              <p className="lp-h3">Log the work</p>
              <p className="lp-muted">Staff plan or log tasks against a key result, or as general duties, from their phone. Attach a photo, file or link as evidence.</p>
              <div className="lp-step-foot"><span>Ran Ikeja enrolment drive</span><br /><span className="lp-mono lp-muted">+15 learners · 2 photos</span></div>
            </div>
            <div className="lp-step">
              <div className="lp-between"><span className="lp-mono lp-step-num">03</span><span className="lp-lbl lp-chip">Team lead</span></div>
              <p className="lp-h3">Approve as it happens</p>
              <p className="lp-muted">Leads approve with a quality rating from 1 to 5, or return it with a comment. Only approved work counts.</p>
              <div className="lp-step-foot lp-row">
                <span className="lp-btn is-stamp is-sm" aria-hidden="true">Approve task</span>
                <span className="lp-btn is-outline is-sm" aria-hidden="true">Return with comment</span>
              </div>
            </div>
            <div className="lp-step">
              <div className="lp-between"><span className="lp-mono lp-step-num">04</span><span className="lp-lbl lp-chip">Admin</span></div>
              <p className="lp-h3">Generate the appraisal</p>
              <p className="lp-muted">Choose who, which period and for what purpose. A draft report is ready in under two minutes, built only from approved work.</p>
              <div className="lp-step-foot"><span className="lp-btn is-primary is-sm" aria-hidden="true">Generate appraisal</span></div>
            </div>
          </div>
        </section>

        {/* Impact scoring */}
        <section id="scoring" className="lp-panel">
          <div className="lp-wrap lp-split lp-pad-96">
            <div className="lp-split-head lp-stack">
              <p className="lp-lbl lp-on-panel-muted">Impact scoring</p>
              <h2 className="lp-disp lp-h2">A score anyone can trace back to the work.</h2>
              <p className="lp-on-panel-soft">
                Each person gets an impact score from <span className="lp-mono">0</span> to <span className="lp-mono">100</span> for the period.
                The formula is visible to everyone in your organisation, and the same record always gives the same score.
              </p>
              <p className="lp-mono lp-formula">Impact = 0.40 O + 0.30 C<br />{' '.repeat(9)}+ 0.15 D + 0.15 Q</p>
              <p className="lp-small lp-on-panel-muted">Purpose changes how a report is framed, never the score.</p>
            </div>
            <div className="lp-score-table">
              <div className="lp-table-scroll">
                <table>
                  <thead><tr><th className="lp-lbl">Part</th><th className="lp-lbl">Weight</th><th className="lp-lbl">Question it answers</th></tr></thead>
                  <tbody>
                    {PARTS.map(([part, weight, question]) => (
                      <tr key={part}><td className="lp-part">{part}</td><td className="lp-mono">{weight}</td><td>{question}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="lp-rules">
                <p><strong>Not enough evidence?</strong>Fewer than <span className="lp-mono">5</span> approved tasks shows “insufficient evidence”, not a score.</p>
                <p><strong>Joined mid-period?</strong>New joiners and staff on long leave are scored only on their active days.</p>
                <p><strong>General duties count</strong>Work outside the OKRs still counts toward Delivery and Quality.</p>
              </div>
            </div>
          </div>
        </section>

        {/* Generate an appraisal */}
        <section className="lp-wrap lp-split lp-pad-96 lp-top">
          <div className="lp-split-head">
            <p className="lp-lbl lp-eyebrow">One button</p>
            <h2 className="lp-disp lp-h2">Generate an appraisal in three choices.</h2>
            <p className="lp-muted lp-sub" style={{ marginBottom: 24 }}>
              Appraise one person, several people, a team, a specific OKR or the whole organisation. You review and edit the draft summary,
              then finalise. Finalised reports are locked, stamped and exportable as PDF.
            </p>
            <ul className="lp-checks">
              <li><Check />A draft summary written from the record, labelled as a draft for you to review</li>
              <li><Check />Links to every approved task and its evidence</li>
              <li><Check />Share the finalised report with the person appraised</li>
            </ul>
          </div>
          <div className="lp-dialog" aria-hidden="true">
            <div className="lp-dialog-head"><span className="lp-dialog-title">Generate appraisal</span><span className="lp-mono lp-muted">Step 3 of 3</span></div>
            <div className="lp-dialog-body">
              <div>
                <p className="lp-lbl lp-eyebrow-sm">1 · Who</p>
                <p>Learning team <span className="lp-muted">· plus individual reports for <span className="lp-mono">6</span> members</span></p>
              </div>
              <div>
                <p className="lp-lbl lp-eyebrow-sm">2 · Period</p>
                <p className="lp-mono" style={{ fontSize: 13 }}>Q4 2026 · 1 Oct – 31 Dec 2026</p>
                <p className="lp-warn"><span className="lp-mono">3</span> tasks in this period are still awaiting approval. <u>Remind the lead</u></p>
              </div>
              <div>
                <p className="lp-lbl lp-eyebrow-sm">3 · Purpose</p>
                <div className="lp-purposes">
                  {PURPOSES.map((p) => <span key={p} className={p === 'Salary review' ? 'is-on' : ''}>{p}</span>)}
                </div>
              </div>
            </div>
            <div className="lp-dialog-foot">
              <span className="lp-btn is-outline">Back</span>
              <span className="lp-btn is-primary">Generate draft report</span>
            </div>
          </div>
        </section>

        {/* Roles */}
        <section id="roles" className="lp-band">
          <div className="lp-wrap lp-pad-96">
            <p className="lp-lbl lp-eyebrow">For your team</p>
            <h2 className="lp-disp lp-h2" style={{ maxWidth: 720, marginBottom: 48 }}>Three roles, each with one clear job.</h2>
            <div className="lp-roles">
              {ROLES.map(([role, who, job]) => (
                <div key={role} className="lp-role">
                  <p className="lp-h3">{role}</p>
                  <p className="lp-muted lp-role-who">{who}</p>
                  <p>{job}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Trust */}
        <section className="lp-wrap lp-pad-96">
          <p className="lp-lbl lp-eyebrow">Fair and defensible</p>
          <h2 className="lp-disp lp-h2" style={{ maxWidth: 760 }}>Apraizal provides the evidence. A person makes the decision.</h2>
          <p className="lp-muted lp-intro">Appraisals can affect pay and jobs, so the record has to be trustworthy, private and hard to tamper with.</p>
          <div className="lp-grid">
            {TRUST.map(([title, body]) => (
              <div key={title} className="lp-cell">
                <p className="lp-cell-title">{title}</p>
                <p className="lp-muted">{body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="lp-band">
          <div className="lp-wrap lp-pad-96">
            <div className="lp-pricing-head">
              <div>
                <p className="lp-lbl lp-eyebrow">Pricing</p>
                <h2 className="lp-disp lp-h2">Priced by the size of your organisation.</h2>
              </div>
              <p className="lp-muted" style={{ maxWidth: 380 }}>
                One monthly price per organisation, with every feature included. Free while you have fewer than <span className="lp-mono">10</span> staff.
              </p>
            </div>
            <div className="lp-grid">
              <div className="lp-plan">
                <p className="lp-lbl lp-muted">Fewer than <span className="lp-mono">10</span> staff</p>
                <p className="lp-mono lp-price">Free</p>
                <p className="lp-muted lp-small">For small teams getting started</p>
                <Link to={SIGNUP} className="lp-btn is-outline">Start free</Link>
              </div>
              <div className="lp-plan">
                <p className="lp-lbl lp-muted"><span className="lp-mono">10</span> to <span className="lp-mono">99</span> staff</p>
                <p className="lp-mono lp-price">₦50,000</p>
                <p className="lp-muted lp-small">per month, per organisation</p>
                <Link to={SIGNUP} className="lp-btn is-primary">Get started</Link>
              </div>
              <div className="lp-plan">
                <p className="lp-lbl lp-muted"><span className="lp-mono">100</span> to <span className="lp-mono">249</span> staff</p>
                <p className="lp-mono lp-price">₦150,000</p>
                <p className="lp-muted lp-small">per month, per organisation</p>
                <Link to={SIGNUP} className="lp-btn is-primary">Get started</Link>
              </div>
              <div className="lp-plan">
                <p className="lp-lbl lp-muted"><span className="lp-mono">250</span> staff or more</p>
                <p className="lp-disp lp-price">Contact us</p>
                <p className="lp-muted lp-small">We will set a price with you</p>
                <a href={EMAIL} className="lp-btn is-outline">Email hello@apraizal.net</a>
              </div>
            </div>
          </div>
        </section>

        {/* Closing call to action */}
        <section id="start" className="lp-wrap lp-pad-96">
          <div className="lp-cta">
            <div className="lp-cta-text">
              <h2 className="lp-disp lp-cta-title">Appraisals, on the record.</h2>
              <p>For any organisation that wants fair, evidence-based appraisals. Set up in an afternoon and start logging work this week.</p>
            </div>
            <div className="lp-actions">
              <Link to={SIGNUP} className="lp-btn is-light is-lg">Start free</Link>
              <a href={WALKTHROUGH} className="lp-btn is-ghost is-lg">Book a walkthrough</a>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-wrap lp-footer-row">
          <Brand small />
          <p className="lp-mono">hello@apraizal.net · apraizal.net</p>
          <p>Apraizal is a product of Volint PAS Limited, Lagos</p>
        </div>
        <nav aria-label="Product pages" className="lp-wrap lp-footer-links">
          {PRODUCT_LINKS.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
        </nav>
      </footer>
    </div>
  );
}
