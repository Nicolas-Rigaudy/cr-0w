// Page prototype (req_036): a Desk-like page with every picked effect in place, to judge the motion
// system as a whole instead of one effect at a time. Mock data only. Three options decide how much
// moves at once:
//   calm:  the page draws in, then only the signals move (pulse, beacon, heartbeat, arrivals);
//          work scenes hold a frame except the card that needs you.
//   live:  everything moves.
//   focus: everything holds still and dims except what needs you, which is locked on at entry.
import { useState } from 'react'
import { AskFrame, Arrival, Beacon, Context, Drain, Heartbeat, Meter, Outcome, Pulse, Scene, Ticker, type Pace } from './Effects'
import * as S from './scenes'
import type { Draw, ThemeName } from './loop'
import { RailHead } from '../hero/RailHead'
import './page.css'

export type PageOpt = 'calm' | 'live' | 'focus'

interface Card { id: string; title: string; project: string; doing: string; scene: Draw; pace: Pace; ctx: number[]; ask?: boolean; done?: 'ok' | 'fail' }
const CARDS: Card[] = [
  { id: 'c1', title: 'Motion Lab: agent board', project: 'nest', doing: 'needs a decision: crew strip or map', scene: S.edit, pace: 'quiet', ctx: [96, 98, 101], ask: true },
  { id: 'c2', title: 'Review !41 notes', project: 'lambda', doing: 'running tests', scene: S.tests, pace: 'active', ctx: [62, 66, 71, 74] },
  { id: 'c3', title: 'Platformer: jump feel', project: 'godot', doing: 'reading docs on coyote time', scene: S.web, pace: 'active', ctx: [118, 122, 126] },
  { id: 'c4', title: 'Release notes', project: 'cr-0w', doing: 'pipeline on main', scene: S.git, pace: 'quiet', ctx: [40, 41, 43], done: 'ok' },
]

export function PageProto({ opt, still, theme }: { opt: PageOpt; still: boolean; theme: ThemeName }) {
  const [run, setRun] = useState(0)
  const calm = (focus: boolean) => still || (opt === 'calm' && !focus) || (opt === 'focus' && !focus)
  const dim = (focus: boolean) => opt === 'focus' && !focus
  let i = 0
  const blk = (focus: boolean, extra: string) => ({ className: `pp-b ${extra}${dim(focus) ? ' pp-dim' : ''}${opt === 'focus' && extra.includes('pp-need') ? ' pp-lock' : ''}`, style: { ['--i' as string]: i++ } })
  return (
    <div className="pp-wrap">
      <button className="chip pp-replay" onClick={() => setRun((x) => x + 1)}>replay entry</button>
      <div key={`${run}-${opt}-${theme}`} className={`pp pp-${opt}${still ? ' mx-still' : ''}`} data-theme={theme}>
        <header {...blk(false, 'pp-head')}>
          <h1>Desk</h1>
          <Heartbeat still={calm(true)} />
          <span className="pp-sp" />
          <Ticker values={[4, 5, 5, 4, 3]} still={calm(false)} every={4200} />
          <div className="pp-quota"><Meter seq={[71, 74, 78, 81]} still={calm(false)} label="5h" /></div>
          <Drain still={calm(false)} />
        </header>
        <div {...blk(true, 'pp-strip')}>
          <Scene draw={theme === 'cyber' ? S.strip : S.stripAscii} still={calm(true)} h={78} />
        </div>
        <main className="pp-main">
          <section className="pp-cards">
            {CARDS.map((c) => {
              const b = blk(!!c.ask, `pp-card${c.ask ? ' pp-need' : ''}`)
              const body = (
                <>
                  <div className="pp-ct">
                    <Pulse pace={c.pace} still={calm(!!c.ask)} />
                    <b>{c.title}</b>
                    <span className="pp-proj">{c.project}</span>
                  </div>
                  <Scene draw={c.scene} still={calm(!!c.ask)} h={92} />
                  <div className="pp-doing">{c.ask ? <Beacon still={calm(true)} /> : <span className="dim">{c.doing}</span>}</div>
                  {c.done && <Outcome kind={c.done} still={calm(false)} />}
                  <Context seq={c.ctx} still={calm(!!c.ask)} />
                </>
              )
              return (
                <article key={c.id} {...b}>
                  {c.ask ? <AskFrame still={calm(true)}>{body}</AskFrame> : body}
                </article>
              )
            })}
          </section>
          <aside {...blk(true, 'pp-board')}>
            <h2>Agents</h2>
            <Scene draw={S.boardStrip} still={calm(true)} h={40} />
            <Scene draw={S.board} still={calm(true)} h={250} />
          </aside>
          <aside {...blk(true, 'pp-rail')}>
            <div className="pp-hero"><RailHead mood="ask" working asks={1} /></div>
            <p className="pp-say">Sir, the Lab needs one decision.</p>
            <div className="pp-feed"><Arrival still={calm(false)} /></div>
          </aside>
        </main>
      </div>
    </div>
  )
}
