import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import App from '../App'
import { LiveStateProvider } from '../live/LiveProvider'
import { initialLive, type LiveState } from '../live/live'
import { server } from './setup'

// FR-09, C-04: the pushed cart waits for the presenter's Arrived before anything is pressed.

async function renderWith(robotState: LiveState['robot']['state']) {
  const live: LiveState = { ...initialLive, connected: true, robot: { ...initialLive.robot, state: robotState } }
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <LiveStateProvider value={live}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </LiveStateProvider>
    </QueryClientProvider>,
  )
  await screen.findByRole('button', { name: 'Sign out' })
}

describe('FR-09 the presenter confirms the cart', () => {
  it('shows Arrived only while the robot waits, and sends it', async () => {
    let sent = 0
    server.use(http.post('/api/robot/arrived', () => { sent += 1; return new HttpResponse(null, { status: 204 }) }))
    await renderWith('waiting')
    await userEvent.click(screen.getByRole('button', { name: 'Arrived' }))
    expect(sent).toBe(1)
  })

  it('is not there while the robot is idle', async () => {
    await renderWith('idle')
    expect(screen.queryByRole('button', { name: 'Arrived' })).not.toBeInTheDocument()
  })

  it('says why when the hub refuses', async () => {
    server.use(http.post('/api/robot/arrived', () =>
      HttpResponse.json({ code: 'not_waiting', message: 'The robot is not waiting for the cart' }, { status: 409 })))
    await renderWith('waiting')
    await userEvent.click(screen.getByRole('button', { name: 'Arrived' }))
    expect(await screen.findByText('The robot is not waiting for the cart')).toBeInTheDocument()
  })
})
