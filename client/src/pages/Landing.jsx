import { useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Sparkles,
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
import { Logo, Modal } from '../components/ui'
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
    'The proposed scoring model weighs skill match at 45%, capacity at 35% and experience at 20%. A manager makes the final assignment.',
  ],
  [
    'How will project risk be measured?',
    'Rules will consider remaining work, capacity, overdue tasks, dependencies, priority and recent activity. They provide guidance, not a delivery guarantee.',
  ],
  [
    'How is my account protected?',
    'WorkSphere hashes passwords and rotates session credentials. You can review devices and revoke other sessions from your account.',
  ],
]
function Waves() {
  return (
    <svg className="waves" aria-hidden="true" viewBox="0 0 1440 610" preserveAspectRatio="none">
      <defs>
        <linearGradient id="wave">
          <stop stopColor="#a39bff" />
          <stop offset=".38" stopColor="#9ba8ff" stopOpacity=".1" />
          <stop offset=".62" stopColor="#94baff" stopOpacity=".1" />
          <stop offset="1" stopColor="#9981f8" />
        </linearGradient>
      </defs>
      {Array.from({ length: 26 }, (_, i) => (
        <path
          key={i}
          d={
            'M-10 ' +
            (200 + i * 8) +
            ' C200 ' +
            (180 + i * 12) +
            ' 238 ' +
            (570 - i * 5) +
            ' 620 495 S1100 ' +
            (240 + i * 12) +
            ' 1450 ' +
            (165 + i * 8)
          }
          fill="none"
          stroke="url(#wave)"
          strokeWidth=".95"
          opacity=".34"
        />
      ))}
    </svg>
  )
}
export default function Landing() {
  const [menu, toggle] = useState(false)
  const { user } = useAuth()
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
            {!user && (
              <Link className="login" to="/login">
                Log in
              </Link>
            )}
            <Link className="btn primary" to={cta}>
              {user ? 'My account' : 'Get started'}
              <ArrowRight />
            </Link>
            <button className="mobileNav" aria-label="Open menu" onClick={() => toggle(true)}>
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
          <Waves />
          <motion.div
            className="hero"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
          >
            <div className="pill">
              <Sparkles /> Intelligent project management
            </div>
            <h1>
              Your team’s work.
              <br />
              <span>One intelligent workspace.</span>
            </h1>
            <p>
              Manage projects, organize teams, balance workloads and deliver on time with a secure,
              intelligent workspace built for modern teams.
            </p>
            <div className="flex justify-center gap-3">
              <Link className="btn primary" to={cta}>
                {user ? 'My account' : 'Start free'}
                <ArrowRight />
              </Link>
              <a className="btn" href="#product">
                <Play />
                Explore demo
              </a>
            </div>
          </motion.div>
          <Preview />
        </div>
        <p className="text-center muted text-sm p-5">
          Interactive demo · Select a sample task to edit it.
        </p>
        <section className="band wrap" id="features">
          <small>PRODUCT ROADMAP</small>
          <h2>See where work needs attention.</h2>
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
            ].map(([Icon, title, text]) => (
              <article key={title}>
                <Icon />
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="band soft" id="how">
          <small>HOW IT WORKS</small>
          <h2>Try the board in three steps.</h2>
          <div className="wrap trio">
            {['Add a sample task', 'Choose a teammate', 'Update its status'].map((step, i) => (
              <h3 key={step}>
                <span>0{i + 1}</span>
                {step}
              </h3>
            ))}
          </div>
          <a className="btn" href="#product">
            Open demo <ArrowRight />
          </a>
        </section>
        <section className="wrap band" id="pricing">
          <small>PRICING</small>
          <h2>One plan for the whole workspace.</h2>
          <p>Illustrative monthly prices for planned features. No charges today.</p>
          <div className="trio">
            {[
              ['Free', '0', '5 members', '3 projects', 'Kanban boards'],
              ['Pro', '499', '50 members', '50 projects', 'Risk and workload insights'],
              ['Enterprise', '1,499', '500 members', '500 projects', 'Custom branding'],
            ].map(([name, price, ...features]) => (
              <article className="panel" key={name}>
                <h3>{name}</h3>
                <strong>₹{price}</strong> / month
                {features.map((f) => (
                  <p className="row" key={f}>
                    <Check />
                    {f}
                  </p>
                ))}
              </article>
            ))}
          </div>
        </section>
        <section className="band wrap" id="faq">
          <small>FAQ</small>
          <h2>Frequently asked questions</h2>
          {questions.map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <Plus />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
        <section className="band soft">
          <h2>Manage smarter. Collaborate better. Deliver faster.</h2>
          <Link className="btn primary" to={cta}>
            {user ? 'My account' : 'Start free'}
            <ArrowRight />
          </Link>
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
