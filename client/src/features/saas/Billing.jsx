import { useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Modal } from '../../components/ui'
import { useSpace, useData, useWrite, Pending, Action } from '../workspaces/context'
import './saas.css'
const date = (s) => (s ? new Date(s).toLocaleDateString() : '—')
const price = (n) => '₹' + n.toLocaleString('en-IN')
export function Usage({ usage }) {
  return (
    <div className="saasGrid">
      {Object.entries(usage).map(([kind, { count, limit, over, remaining }]) => {
        const unit = (n) => (kind === 'storage' ? Number((n / 1048576).toFixed(2)) + ' MiB' : n)
        return (
          <section key={kind} className="panel">
            <small className="capitalize">{kind}</small>
            <h2>
              {unit(count)} / {unit(limit)}
            </h2>
            <progress
              aria-label={kind + ' usage'}
              data-state={over ? 'Overloaded' : ''}
              max={limit || 1}
              value={Math.min(count, limit || 1)}
            />
            <small>
              {over
                ? unit(over) + ' over limit. Reduce usage or upgrade.'
                : unit(remaining) + ' remaining'}
            </small>
          </section>
        )
      })}
    </div>
  )
}
export function Locked() {
  const { base, can } = useSpace()
  return (
    <section className="panel planning">
      <h2>Available on paid plans</h2>
      <p>
        Ask the workspace owner to upgrade for access. Basic analytics remain available in Overview.
      </p>
      {can('billing.manage') && (
        <Link className="accent" to={'/app' + base + '/billing'}>
          Compare plans →
        </Link>
      )}
    </section>
  )
}
export default function Billing() {
  const { base } = useSpace(),
    write = useWrite(),
    path = base + '/billing'
  const query = useData(path),
    [params, setParams] = useSearchParams(),
    [choice, set] = useState(null)
  const data = query.data
  if (query.error || !data) return <Pending query={query} />
  const { plans, plan, mode } = data,
    sim = mode === 'demo',
    back = params.get('checkout')
  const portal = data.portal && (
    <button className="btn" onClick={() => set('portal')}>
      Manage subscription
    </button>
  )
  async function submit() {
    const action = choice === 'portal' ? 'portal' : sim ? 'simulate' : 'checkout'
    const result = await write(path + '/' + action, action === 'portal' ? {} : { plan: choice })
    if (result.url) window.location.assign(result.url)
    else {
      toast.success('Demo subscription updated')
      set(null)
      setParams({})
    }
  }
  return (
    <div className="planning">
      {mode === 'stripe' && back && (
        <div className="notice" role="status">
          {back === 'cancelled'
            ? 'Checkout cancelled. No payment was confirmed.'
            : plan === 'Free'
              ? 'Waiting for Stripe confirmation. This page refreshes automatically.'
              : 'Subscription confirmed · ' + plan}
          <button className="btn" onClick={() => query.refetch()}>
            Refresh
          </button>
        </div>
      )}
      <section className="panel spread">
        <div>
          <small>
            {sim
              ? 'Development demo · No payments'
              : mode === 'stripe'
                ? 'Stripe test mode'
                : 'Payments not configured'}
          </small>
          <h2>
            {plan} · {price(plans[plan].price)} / month
          </h2>
          <p>Per workspace · {data.status}</p>
          {data.periodEnd && (
            <small>
              Period starts {date(data.periodStart)} ·{' '}
              {data.cancelAtPeriodEnd ? 'Cancels' : plan === 'Free' ? 'Period ends' : 'Renews'}{' '}
              {date(data.periodEnd)}
            </small>
          )}
        </div>
        {portal}
      </section>
      <h2>Current usage</h2>
      <Usage usage={data.usage} />
      <h2>Compare plans</h2>
      <div className="saasGrid pricingGrid">
        {Object.entries(plans).map(([name, p]) => (
          <article className={'panel planning ' + (name === plan ? 'chosenPlan' : '')} key={name}>
            <div className="spread">
              <h2>{name}</h2>
              {name === plan && <span className="role">Current plan</span>}
            </div>
            <strong>{price(p.price)} / month</strong>
            <p>
              {p.members} members · {p.projects} projects · {p.rules} rules
            </p>
            <small>{p.features.join(' · ')}</small>
            {name !== plan && mode !== 'disabled' && (
              <button className="btn" onClick={() => set(data.subscribed ? 'portal' : name)}>
                {name === 'Free'
                  ? 'Cancel subscription'
                  : (p.price > plans[plan].price ? 'Upgrade to ' : 'Downgrade to ') + name}
              </button>
            )}
          </article>
        ))}
      </div>
      <small>
        Illustrative prices. Downgrades preserve your data. New resources are blocked while usage
        exceeds limits.{' '}
        {mode === 'stripe' && 'Manage existing plans and cancellation in the Stripe portal.'}
      </small>
      <section className="panel planning">
        <h2>Billing history</h2>
        {!data.invoices.length && <p>No Stripe invoices yet.</p>}
        {data.invoices.map((i) => (
          <div className="spread saasEventRow" key={i._id}>
            <span className="font-mono">
              {date(i.createdAt)} · {i.status} · {i.currency?.toUpperCase()} {i.amount / 100}
            </span>
            {i.url && (
              <a className="accent" href={i.url} rel="noreferrer" target="_blank">
                View invoice ↗
              </a>
            )}
          </div>
        ))}
      </section>
      {choice && (
        <Modal
          close={() => set(null)}
          title={choice === 'portal' ? 'Open Stripe portal?' : 'Switch to ' + choice + '?'}
          description={
            sim
              ? 'This simulated change applies immediately to the whole workspace. Existing data is preserved.'
              : 'Continue to Stripe test mode. Only verified subscription changes update access.'
          }
        >
          <Action label={sim ? 'Confirm demo change' : 'Continue to Stripe'} perform={submit} />
        </Modal>
      )}
    </div>
  )
}
