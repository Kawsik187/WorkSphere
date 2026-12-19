import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, Navigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Layers,
  ArrowRight,
  Play,
  Menu,
  Users,
  ShieldCheck,
  Workflow,
  ChartNoAxesCombined,
  Check,
  Plus,
} from 'lucide-react'
import { useAuth } from '../context/Account'
import { Logo, Modal, ThemeToggle } from '../components/ui'
import Preview from '../components/shared/Preview'

const links = {
  Product: 'product',
  Features: 'features',
  'How it works': 'how',
  Pricing: 'pricing',
  FAQ: 'faq',
}

const questions = [
  [
    'What can I try today?',
    'Verify your email, create a workspace, invite teammates and set up a project. The interactive board uses sample tasks. Changes to the demo stay in this tab until you leave the page.',
  ],
  ['Is a credit card required?', 'No. Registration is free and no payment details are collected.'],
  [
    'How does task matching work?',
    'The scoring model weighs skill match at 45%, capacity at 35% and experience at 20%. A manager makes the final assignment.',
  ],
  [
    'How is project risk measured?',
    'Rules consider remaining work, capacity, overdue tasks, dependencies, priority and recent activity. They provide guidance, not a delivery guarantee.',
  ],
  [
    'How is my account protected?',
    'WorkSphere hashes passwords and rotates session credentials. You can review devices and revoke other sessions from your account.',
  ],
]

export default function Landing() {
  const [menu, toggle] = useState(false)
  const { user, isPending } = useAuth()
  const catalogue = useQuery({
    queryKey: ['plans'],
    enabled: !isPending && !user,
    queryFn: async () => {
      const r = await fetch('/api/v1/plans')
      if (!r.ok) throw Error()
      const { data } = await r.json()
      if (
        !data ||
        !Object.keys(data).length ||
        Object.values(data).some((p) => !Number.isFinite(p.price))
      )
        throw new Error('Pricing unavailable.')
      return data
    },
  })
  if (!isPending && user) {
    return <Navigate to={user.isEmailVerified ? '/workspaces' : '/app'} replace />
  }
  const cta = user ? '/app' : '/register'

  const nav = (
    <nav>
      {Object.entries(links).map(([name, id]) => (
        <a key={id} href={'#' + id} onClick={() => toggle(false)}>
          {name}
        </a>
      ))}
    </nav>
  )

  return (
    <div className="marketing">
      <header className="siteHeader">
        <div className="wrap">
          <Logo />
          {nav}
          <div className="actions">
            <ThemeToggle />
            {!user && (
              <Link className="login" to="/login">
                Log in
              </Link>
            )}
            <Link className="btn primary" to={cta}>
              {user ? 'My account' : 'Get started'}
              <ArrowRight />
            </Link>
            <button
              type="button"
              className="mobileNav"
              aria-label="Open menu"
              onClick={() => toggle(true)}
            >
              <Menu />
            </button>
          </div>
        </div>
      </header>
      {menu && (
        <Modal title="WorkSphere" description="Navigation" close={() => toggle(false)}>
          <div className="mobileLinks">
            {nav}
            <Link to={user ? '/app' : '/login'}>{user ? 'My account' : 'Log in'}</Link>
          </div>
        </Modal>
      )}
      <main>
        <div className="intro">
          <motion.div
            className="hero"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
          >
            <div>
              <div className="heroKicker">
                <Layers /> Multi-tenant project operations
              </div>
              <h1>
                Your team’s work.
                <br />
                <span>One calm workspace.</span>
              </h1>
            </div>
            <div className="heroAside">
              <p>
                Manage projects, organize teams, balance workloads and deliver on time with a
                focused, tenant-isolated workspace built for modern delivery teams.
              </p>
              <div className="heroActions">
                <Link className="btn primary" to={cta}>
                  {user ? 'My account' : 'Start free'}
                  <ArrowRight />
                </Link>
                <a className="btn" href="#product">
                  <Play />
                  Explore demo
                </a>
              </div>
            </div>
          </motion.div>
          <Preview />
          <p className="previewCaption">Interactive demo · Select a sample task to edit it.</p>
        </div>

        <section className="band bandSurface" id="features">
          <div className="wrap">
            <div className="bandHead">
              <small>01 · Workspace features</small>
              <h2>See where work needs attention.</h2>
            </div>
            <div className="features">
              {[
                [
                  Users,
                  'Find the right person',
                  'Compare skills and capacity. For a 6-hour React task, see who knows React and has 6 hours free.',
                ],
                [
                  ChartNoAxesCombined,
                  'Spot delivery risks',
                  'Flag a project with 30 hours of work and only 18 hours of team capacity before launch.',
                ],
                [
                  Workflow,
                  'Keep decisions together',
                  'Give teammates a place to share files, mention colleagues and review tasks in context.',
                ],
                [
                  ShieldCheck,
                  'Separate every workspace',
                  'Check active membership and project permissions before sharing organization data.',
                ],
              ].map(([Icon, title, text], i) => (
                <article key={title}>
                  <div className="featureIndex">
                    <span>0{i + 1}</span>
                    <Icon />
                  </div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="band" id="how">
          <div className="wrap">
            <div className="bandHead">
              <small>02 · How it works</small>
              <h2>Try the board in three steps.</h2>
            </div>
            <div className="trio">
              {['Add a sample task', 'Choose a teammate', 'Update its status'].map((step, i) => (
                <div className="stepCard" key={step}>
                  <span>0{i + 1}</span>
                  <h3>{step}</h3>
                </div>
              ))}
            </div>
            <a className="btn" href="#product">
              Open demo <ArrowRight />
            </a>
          </div>
        </section>

        <section className="band bandSurface" id="pricing">
          <div className="wrap">
            <div className="bandHead">
              <small>03 · Pricing</small>
              <div>
                <h2>One plan for the whole workspace.</h2>
                <p>Illustrative workspace prices. Test mode only.</p>
              </div>
            </div>
            {catalogue.isPending && <p role="status">Loading plans…</p>}
            {catalogue.error && (
              <button type="button" className="btn" onClick={() => catalogue.refetch()}>
                Reload plans
              </button>
            )}
            <div className="trio">
              {Object.entries(catalogue.data || {}).map(([name, p]) => (
                <article className="panel planCard" key={name}>
                  <h3>{name}</h3>
                  <div className="planPrice">
                    <strong>₹{p.price.toLocaleString('en-IN')}</strong>
                    <span className="muted">/ month</span>
                  </div>
                  <div className="planList">
                    {[p.members + ' members', p.projects + ' projects', p.features.at(-1)].map(
                      (f) => (
                        <p key={f}>
                          <Check />
                          {f}
                        </p>
                      ),
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="band" id="faq">
          <div className="wrap">
            <div className="bandHead">
              <small>04 · FAQ</small>
              <h2>Frequently asked questions</h2>
            </div>
            <div className="faqList">
              {questions.map(([q, a]) => (
                <details key={q}>
                  <summary>
                    {q}
                    <Plus />
                  </summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="band bandSurface">
          <div className="wrap closingBand">
            <h2>Manage smarter. Collaborate better. Deliver faster.</h2>
            <Link className="btn primary" to={cta}>
              {user ? 'My account' : 'Start free'}
              <ArrowRight />
            </Link>
          </div>
        </section>
      </main>
      <footer className="wrap">
        <Logo />
        <a href="#product">Product</a>
        <a href="#pricing">Pricing</a>
        <a href="#faq">FAQ</a>
      </footer>
    </div>
  )
}
