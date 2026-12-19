import { useState } from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import { api } from '../../services/api'
import { useSpace } from '../workspaces/context'
import { Avatar, number, split } from '../tasks/work'
export function Matches({ task, parent, assign }) {
  const { base } = useSpace()
  const [result, set] = useState(),
    [busy, loading] = useState(false)
  async function preview(e) {
    const v = Object.fromEntries(new FormData(e.currentTarget.form))
    loading(true)
    set(null)
    try {
      set(
        await api('tenants' + base + '/recommendations', {
          projectId: parent._id,
          taskId: task._id,
          requiredSkills: split(v.requiredSkills),
          priority: v.priority,
          estimatedHours: number(v.estimatedHours),
          remainingHours: number(v.remainingHours),
          startDate: v.startDate || null,
          dueDate: v.dueDate || null,
        }),
      )
    } catch (err) {
      toast.error(err.message)
    } finally {
      loading(false)
    }
  }
  return (
    <div>
      <button className="btn" type="button" disabled={busy} onClick={preview}>
        {busy ? 'Comparing…' : 'Suggest assignees'}
      </button>
      {result && (
        <>
          <small>
            Preview · {result.from} – {result.through}. Refresh after editing. Save the task to
            confirm.
          </small>
          {!result.candidates.length && <p>No eligible project members.</p>}
          {result.candidates.map((c) => (
            <div key={c.userId} className="matchCard">
              <div className="spread">
                <span className="row">
                  <Avatar id={c.userId} />
                  {c.name}
                </span>
                <motion.b initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }}>
                  {c.score}% match
                </motion.b>
              </div>
              <div>
                {c.matched.map((s) => (
                  <span className="role" key={s}>
                    {s}{' '}
                  </span>
                ))}
                {c.missing.length > 0 && <small>Missing · {c.missing.join(', ')}</small>}
              </div>
              <small>
                {c.free} h free ·{' '}
                {c.utilization == null ? 'No capacity' : c.utilization + '% allocated'} ·{' '}
                {c.fits === false ? 'Insufficient capacity' : c.fits ? 'Fits' : 'Uncertain'}
              </small>
              <progress
                aria-label={c.name + ' allocation'}
                max="100"
                value={Math.min(100, c.utilization ?? 100)}
                data-state={c.fits === false ? 'Overloaded' : ''}
              />
              {c.warnings.map((s) => (
                <small key={s}>{s}</small>
              ))}
              <details>
                <summary>Why this score?</summary>
                <p>{c.explanation}</p>
                <small>
                  Skills {c.skillMatch}% × 45% · Capacity {c.capacityScore}% × 35% · Experience{' '}
                  {c.experienceScore}% × 20%
                </small>
              </details>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  assign(c.userId)
                  toast.success('Selected ' + c.name + '. Save to confirm.')
                }}
              >
                Assign {c.name}
              </button>
            </div>
          ))}
        </>
      )}
    </div>
  )
}
