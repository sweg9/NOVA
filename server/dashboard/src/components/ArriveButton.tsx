import { useState } from 'react'
import { api, ApiError } from '../api/client'
import { useLive } from '../live/LiveProvider'
import { Icon } from './Icon'

// FR-09, C-04: in the prototype a team member pushes the cart. With confirm_arrival on the hub, the
// robot waits after each move (state `waiting`) and presses nothing until the presenter confirms here
// that the cart stands at the spot. Next to the emergency stop, so it is on every screen.

export function ArriveButton() {
  const { robot } = useLive()
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  if (robot.state !== 'waiting') return null

  async function arrived() {
    setSending(true)
    setError(null)
    try {
      const { error: body, response } = await api.POST('/robot/arrived')
      if (!response.ok) throw new ApiError(response.status, body as never)
    } catch (e) {
      setError(e instanceof ApiError && e.body?.message ? e.body.message : 'Arrived could not be sent.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="arrive">
      <button type="button" className="primary" onClick={arrived} disabled={sending}>
        <Icon name="robot" size={18} />
        <span>{sending ? 'Sending…' : 'Arrived'}</span>
      </button>
      <span role="status" className={error ? 'warn' : 'muted'}>
        {error ?? 'Push the cart to the spot, then press Arrived.'}
      </span>
    </div>
  )
}
