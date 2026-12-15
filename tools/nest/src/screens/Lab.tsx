// Motion Lab (req_036): the catalog of Nest's living effects. Each effect carries one signal and
// shows in the three themes side by side (or the current one). The owner picks by id; picked
// effects then land on the screens one at a time.
import { useState, type ReactNode } from 'react'
import { AskFrame, Arrival, Beacon, Context, Drain, Heartbeat, Meter, Outcome, Pulse, Scene, Stale, Ticker } from '../motion/Effects'
import * as S from '../motion/scenes'
import type { Draw, ThemeName } from '../motion/loop'
import { Workspace } from '../motion/workspace'
import { PageProto, type PageOpt } from '../motion/PageProto'
import { actScene } from '../motion/actionScene'
import type { LastTool } from '../data/live'
import { SupLab } from './SupLab'
import type { SupLayout } from '../ui/SupervisorCard'

interface Fx { id: string; name: string; signal: string; where: string; wide?: boolean; render: (still: boolean) => ReactNode }

// Two sample tool calls per work scene (item_419): the scene draws each call, so the pair differs.
const call = (name: string, o: Partial<LastTool>, res?: Partial<NonNullable<LastTool['result']>> | null): LastTool => ({
  name, command: null, file: null, pattern: null, description: null, at: '2026-12-10T15:00:00Z', ...o,
  result: res === null ? null : { error: false, lines: 3, head: [], counts: null, ...res },
})
const two = (a: [string, LastTool], b: [string, LastTool]) => [actScene(a[0], a[1])!.draw, actScene(b[0], b[1])!.draw]
const SAMPLE: Record<string, Draw[]> = {
  read: two(['Read: src/motion/scenes.ts', call('Read', { file: '/x/src/motion/scenes.ts' }, { lines: 1478 })],
    ['Grep: last_tool', call('Grep', { pattern: 'last_tool' }, { lines: 4, head: ['bin/crow-runs:1379', 'src/data/live.ts:27', 'src/screens/Chat.tsx:64', 'runs.schema.json:88'] })]),
  edit: two(['Edit: src/data/live.ts', call('Edit', { file: '/x/src/data/live.ts' })], ['Write: bin/crow-runs', call('Write', { file: '/x/bin/crow-runs', at: 'b' })]),
  tests: two(['Bash: Run motion tests', call('Bash', { command: 'npx vitest run src/motion/scenes.test.ts src/a.test.ts' }, { counts: { passed: 44, failed: 1, skipped: 2, first_failed: 'src/a.test.ts > parses dates' } })],
    ['Bash: Run api tests', call('Bash', { command: 'go test ./internal/api' }, { counts: { passed: 33, failed: 0, skipped: 0, first_failed: null } })]),
  git: two(['Bash: Commit', call('Bash', { command: 'git commit -m "new[TS]: work scenes"' })], ['Bash: Push', call('Bash', { command: 'git push origin main' })]),
  git2: two(['Bash: Rebase', call('Bash', { command: 'git rebase main' })], ['Bash: Open MR', call('Bash', { command: 'glab mr create --title "fix: cache"' })]),
  build: two(['Bash: Build Nest', call('Bash', { command: 'npm run build' })], ['Bash: Build core', call('Bash', { command: 'go build -o bin/crow-core ./cmd/crow-core' }, { error: true, lines: 2, head: ['./main.go:12: undefined: x'] })]),
  run: two(['Bash: List shots', call('Bash', { command: 'ls local/state/shots', description: 'List shots' }, { lines: 3, head: ['item405', 'item419', 'item420'] })],
    ['Bash: Check URL', call('Bash', { command: 'curl -s nest.local | grep index-' }, null)]),
  think: [S.thinkScene({ seed: 0.21 }), S.thinkScene({ seed: 0.77 })],
}
const Pair = ({ k, still }: { k: string; still: boolean }) => <div className="lab-col">{SAMPLE[k].map((d, i) => <Scene key={i} draw={d} still={still} />)}</div>

const ECG_FAST = S.ecg(1.4), ECG_SLOW = S.ecg(0.4), ECG_FLAT = S.ecg(0)

const GROUPS: Array<{ key: string; title: string; note: string; fx: Fx[] }> = [
  {
    key: 'W', title: 'Workspace', note: 'Whole-screen motion. The theme background stays; cards, rails and lists are drawn, moved and morphed on top of it, so the screen evolves instead of swapping.',
    fx: [
      { id: 'W1', name: 'Page draw-in', signal: 'a screen opens', where: 'every screen', wide: true, render: (s) => <Workspace mode="draw" still={s} /> },
      { id: 'W2', name: 'Page change', signal: 'tab switch: shared pieces morph, the rest leaves or is drawn', where: 'tab bar, every screen', wide: true, render: (s) => <Workspace mode="change" still={s} /> },
      { id: 'W3', name: 'Target lock', signal: 'find the card that needs you', where: 'Desk, Inbox, on open and on a new ask', wide: true, render: (s) => <Workspace mode="lock" still={s} /> },
      { id: 'W4', name: 'Card opens', signal: 'card to its detail and back', where: 'Desk card, Inbox item, MR', wide: true, render: (s) => <Workspace mode="expand" still={s} /> },
      { id: 'W5', name: 'Reorder', signal: 'priority changed, a row moves up', where: 'Inbox, MRs, Desk rail', wide: true, render: (s) => <Workspace mode="reorder" still={s} /> },
      { id: 'W6', name: 'File away', signal: 'item done, goes to the done tray', where: 'Inbox, Desk, Ops', wide: true, render: (s) => <Workspace mode="file" still={s} /> },
      { id: 'W7', name: 'Living background', signal: 'the grid reacts to work and to the ask', where: 'page background', wide: true, render: (s) => <Workspace mode="living" still={s} /> },
    ],
  },
  {
    key: 'A', title: 'What the agent is doing', note: 'A scene per kind of work, drawn from the last tool call (two sample calls each). Shown on a Desk session card and in the rail.',
    fx: [
      { id: 'A1', name: 'Web holo screens', signal: 'web search / fetch', where: 'Desk card, rail', wide: true, render: (s) => <Scene draw={S.web} still={s} /> },
      { id: 'A2', name: 'Scan beam', signal: 'read, grep, glob', where: 'Desk card, rail', wide: true, render: (s) => <Pair k="read" still={s} /> },
      { id: 'A3', name: 'Line swap', signal: 'edit, write', where: 'Desk card, rail', wide: true, render: (s) => <Pair k="edit" still={s} /> },
      { id: 'A4', name: 'Test grid', signal: 'test run (pass / fail count)', where: 'Desk card, Ops', wide: true, render: (s) => <Pair k="tests" still={s} /> },
      { id: 'A5', name: 'Branch and pipeline', signal: 'git, MR, CI', where: 'Desk card, MRs', wide: true, render: (s) => <Pair k="git" still={s} /> },
      { id: 'A5b', name: 'Branch beats', signal: 'git rebase, glab mr', where: 'Desk card, MRs', wide: true, render: (s) => <Pair k="git2" still={s} /> },
      { id: 'A6', name: 'Assembly', signal: 'build, install', where: 'Desk card', wide: true, render: (s) => <Pair k="build" still={s} /> },
      { id: 'A9', name: 'Terminal', signal: 'any other shell call: command, output, exit', where: 'Desk card, rail', wide: true, render: (s) => <Pair k="run" still={s} /> },
      { id: 'A7a', name: 'Squad roster', signal: 'subagents: count out, recent tool calls each, who is back (ok / failed)', where: 'Desk card, rail', wide: true, render: (s) => <Scene draw={S.squad} still={s} h={130} /> },
      { id: 'A7b', name: 'Sortie lanes', signal: 'subagents: time out, every tool call, return and outcome', where: 'Desk card', wide: true, render: (s) => <Scene draw={S.lanes} still={s} h={130} /> },
      { id: 'A7c', name: 'Contact radar', signal: 'subagents: count out, time out (range), tool call blink, return to centre', where: 'Desk card, rail', wide: true, render: (s) => <Scene draw={S.radar} still={s} h={130} /> },
      { id: 'A7d', name: 'Crew', signal: 'agents as drones: dispatch, messages, asks to you, results; runs in parallel', where: 'Desk header, Home', wide: true, render: (s) => <Scene draw={S.crew} still={s} h={210} /> },
      { id: 'A8', name: 'Spark wave', signal: 'thinking (no tool for a while)', where: 'Desk card, rail', wide: true, render: (s) => <Pair k="think" still={s} /> },
    ],
  },
  {
    key: 'P', title: 'Presence', note: 'The Home hero world, brought to the other screens in small doses.',
    fx: [
      { id: 'P1', name: 'Project planet', signal: 'one project: spin = activity, ring = live run, moons = sessions', where: 'Desk header, project pages', wide: true, render: (s) => <Scene draw={S.planet} still={s} h={140} /> },
      { id: 'I1', name: 'Wires', signal: 'agent interactions as links between the Desk cards: dispatch, hand-off, message, ask, result', where: 'Desk', wide: true, render: (s) => <Scene draw={S.wires} still={s} h={190} /> },
      { id: 'I2', name: 'Comms log', signal: 'one row per interaction, newest on top, its arrow draws sender to receiver', where: 'Inbox, Desk side', wide: true, render: (s) => <Scene draw={S.comms} still={s} h={190} /> },
      { id: 'I3', name: 'Crew map', signal: 'network of you, hub, sessions, runs and nexus agents; edges thicken with traffic', where: 'Home', wide: true, render: (s) => <Scene draw={S.crewmap} still={s} h={190} /> },
      { id: 'I4', name: 'Agent board', signal: 'agents post, reply to each other and @mention you; faces and voices per agent', where: 'Inbox tab, Home', wide: true, render: (s) => <Scene draw={S.board} still={s} h={200} /> },
      { id: 'P2', name: 'Planet strip', signal: 'all projects; the one waiting on you glows', where: 'top of Desk and Inbox', wide: true, render: (s) => <Scene draw={S.strip} still={s} h={90} /> },
      { id: 'P2b', name: 'Planet strip · ASCII', signal: 'same strip in the ASCII planets, on every theme, to compare', where: 'top of Desk and Inbox', wide: true, render: (s) => <Scene draw={S.stripAscii} still={s} h={90} /> },
      { id: 'P3', name: 'Ambient field', signal: 'particles = working agents, amber = an ask', where: 'page background, header', wide: true, render: (s) => <Scene draw={S.field} still={s} h={90} /> },
    ],
  },
  {
    key: 'B', title: 'Activity pulse', note: 'Fast when acting, slow when thinking, flat when stalled.',
    fx: [
      { id: 'B1', name: 'Pulse dot', signal: 'active / quiet / stalled', where: 'every session row', render: (s) => <span className="lab-row"><Pulse pace="active" still={s} /><Pulse pace="quiet" still={s} /><Pulse pace="stalled" still={s} /></span> },
      { id: 'B2', name: 'Vital line', signal: 'tool calls a minute', where: 'Desk card, rail', render: (s) => <div className="lab-col"><Scene draw={ECG_FAST} still={s} h={26} /><Scene draw={ECG_SLOW} still={s} h={26} /><Scene draw={ECG_FLAT} still={s} h={26} /></div> },
    ],
  },
  {
    key: 'C', title: 'Waiting on you', note: 'The one thing that should pull the eye.',
    fx: [
      { id: 'C1', name: 'Beacon', signal: 'an agent waits for you', where: 'session row, tab bar badge', render: (s) => <Beacon still={s} /> },
      { id: 'C2', name: 'Ask frame', signal: 'this card needs an answer', where: 'Inbox, Desk', render: (s) => <AskFrame still={s}>Pick a theme for the Lab</AskFrame> },
    ],
  },
  {
    key: 'D', title: 'Value change', note: 'A number that moved shows how much.',
    fx: [
      { id: 'D1', name: 'Ticker', signal: 'counts: MRs, asks, tokens', where: 'Home tiles, Reports', render: (s) => <Ticker values={[12, 15, 14, 19]} still={s} /> },
    ],
  },
  {
    key: 'E', title: 'Meters', note: 'Limits you plan around: quota, context, reset.',
    fx: [
      { id: 'E1', name: 'Quota meter', signal: '5h quota, ticks at 75 / 85 / 95', where: 'rail, Usage', render: (s) => <Meter seq={[48, 71, 82, 88, 96]} still={s} /> },
      { id: 'E2', name: 'Context bar', signal: 'session context to 150k, mark at 120k', where: 'Desk card', render: (s) => <Context seq={[64, 92, 118, 131]} still={s} /> },
      { id: 'E3', name: 'Reset ring', signal: 'time to quota reset', where: 'rail, Usage', render: (s) => <Drain still={s} /> },
    ],
  },
  {
    key: 'F', title: 'Arrivals', note: 'Something new landed, and from where.',
    fx: [
      { id: 'F1', name: 'New row', signal: 'new Inbox item, MR, mail', where: 'Inbox, MRs, Agenda', render: (s) => <Arrival still={s} /> },
      { id: 'F2', name: 'Packet trace', signal: 'source of the new item', where: 'Inbox header', render: (s) => <Scene draw={S.route} still={s} h={120} /> },
    ],
  },
  {
    key: 'G', title: 'Outcomes', note: 'A run, test or pipeline just ended.',
    fx: [
      { id: 'G1', name: 'Cleared', signal: 'success', where: 'Desk card, Ops, MRs', render: (s) => <Outcome kind="ok" still={s} /> },
      { id: 'G2', name: 'Fault', signal: 'failure', where: 'Desk card, Ops, MRs', render: (s) => <Outcome kind="fail" still={s} /> },
    ],
  },
  {
    key: 'H', title: 'Freshness', note: 'Is what I see live?',
    fx: [
      { id: 'H1', name: 'Gone stale', signal: 'data stopped updating', where: 'any panel', render: (s) => <Stale still={s} /> },
      { id: 'H2', name: 'Heartbeat', signal: 'a poll landed', where: 'header', render: (s) => <Heartbeat still={s} /> },
    ],
  },
]

const THEMES: ThemeName[] = ['cyber', 'gundam', 'modern']

export function Lab() {
  const [mode, setMode] = useState<'all' | 'current'>('all')
  const [still, setStill] = useState(false)
  const q = new URLSearchParams(window.location.search)
  const [view, setView] = useState<'catalog' | 'page' | 'sup'>(q.get('view') === 'sup' ? 'sup' : 'catalog')
  const [sup, setSup] = useState<SupLayout>((['A', 'B', 'C'].includes(q.get('opt') ?? '') ? q.get('opt') : 'A') as SupLayout)
  const [opt, setOpt] = useState<PageOpt>('live')
  const [pth, setPth] = useState<ThemeName>('gundam')
  const current = (document.documentElement.getAttribute('data-theme') ?? 'modern') as ThemeName
  const themes = mode === 'all' ? THEMES : [current]
  return (
    <div className="screen lab">
      <header className="lab-head">
        <h1>Motion Lab</h1>
        <p className="dim">Each effect carries one signal. Pick by id.</p>
        <div className="lab-tools">
          <button className={`chip${view === 'catalog' ? ' on' : ''}`} onClick={() => setView('catalog')}>catalog</button>
          <button className={`chip${view === 'page' ? ' on' : ''}`} onClick={() => setView('page')}>page</button>
          <button className={`chip${view === 'sup' ? ' on' : ''}`} onClick={() => setView('sup')}>supervisor card</button>
          <span className="dim">·</span>
          <button className={`chip${mode === 'all' ? ' on' : ''}`} onClick={() => setMode('all')}>3 themes</button>
          <button className={`chip${mode === 'current' ? ' on' : ''}`} onClick={() => setMode('current')}>current theme</button>
          <button className={`chip${still ? ' on' : ''}`} onClick={() => setStill((x) => !x)}>calm mode</button>
        </div>
        {view === 'page' && (
          <div className="lab-tools">
            {(['calm', 'live', 'focus'] as PageOpt[]).map((o) => <button key={o} className={`chip${opt === o ? ' on' : ''}`} onClick={() => setOpt(o)}>{o}</button>)}
            <span className="dim">·</span>
            {THEMES.map((t) => <button key={t} className={`chip${pth === t ? ' on' : ''}`} onClick={() => setPth(t)}>{t}</button>)}
          </div>
        )}
      </header>
      {view === 'sup' && (
        <section className="lab-group">
          <div className="lab-tools">{(['A', 'B', 'C'] as SupLayout[]).map((o) => <button key={o} className={`chip${sup === o ? ' on' : ''}`} onClick={() => setSup(o)}>{o}</button>)}</div>
          <SupLab key={sup} opt={sup} />
        </section>
      )}
      {view === 'page' && <section className="lab-group"><PageProto opt={opt} still={still} theme={pth} /></section>}
      {view === 'catalog' && GROUPS.map((g) => (
        <section key={g.key} className="lab-group">
          <h2><b>{g.key}</b> {g.title}</h2>
          <p className="dim">{g.note}</p>
          {g.fx.map((f) => (
            <article key={f.id} className={`lab-fx${f.wide ? ' wide' : ''}`}>
              <div className="lab-meta">
                <span className="lab-id">{f.id}</span>
                <span className="lab-name">{f.name}</span>
                <span className="dim">{f.signal}</span>
                <span className="lab-where">{f.where}</span>
              </div>
              <div className="lab-cells" style={{ gridTemplateColumns: `repeat(${themes.length}, minmax(0, 1fr))` }}>
                {themes.map((t) => (
                  <div key={t} className="lab-cell" data-theme={t}>
                    <span className="lab-th">{t}</span>
                    <div className="lab-stage">{f.render(still)}</div>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </section>
      ))}
    </div>
  )
}
