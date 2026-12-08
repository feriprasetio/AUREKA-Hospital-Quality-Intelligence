'use client'
import { useEffect, useState, type PointerEvent } from 'react'
import NaraAvatar from './NaraAvatar'
import { activeMascotState, type MascotCue, type MascotState } from './nara-mascot-state'

const actions = [['greet','Sapa'],['thinking','Analisis'],['talking','Bicara'],['alert','Siaga'],['celebrate','Capaian']] as const
const labels: Record<MascotState,string> = { idle:'Siap membantu', greet:'Halo, saya NARA', thinking:'Sedang menganalisis', talking:'Jawaban tersedia', alert:'Periksa informasi pada jawaban', celebrate:'Ekspresi capaian' }
const durations: Record<MascotState,number> = { idle:0, greet:1800, thinking:2400, talking:2600, alert:1800, celebrate:1800 }
type Preview = { state: MascotState; manual: boolean; nonce: number }
export default function NaraLiveMascot({ busy, cue }: { busy: boolean; cue: MascotCue | null }) {
  const [expression,setExpression] = useState<Preview>({state:'greet',manual:false,nonce:0})
  const [hidden,setHidden] = useState(false)
  useEffect(() => {
    const visibility = () => setHidden(document.hidden)
    visibility()
    document.addEventListener('visibilitychange',visibility)
    return () => document.removeEventListener('visibilitychange',visibility)
  },[])
  useEffect(() => {
    if (cue) setExpression(p => ({state:cue.state,manual:false,nonce:p.nonce+1}))
  },[cue])
  useEffect(() => {
    if (busy || hidden || expression.state === 'idle') return
    const timeout = window.setTimeout(() => setExpression(p => ({state:'idle',manual:false,nonce:p.nonce+1})),durations[expression.state])
    return () => window.clearTimeout(timeout)
  },[busy,hidden,expression])
  const state = activeMascotState(busy,expression.state)
  const manual = !busy && expression.manual
  function choose(next:MascotState) {
    if (!busy) setExpression(p => ({state:next,manual:true,nonce:p.nonce+1}))
  }
  function track(e:PointerEvent<HTMLButtonElement>) {
    const rect=e.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const clamp=(n:number)=>Math.max(-1,Math.min(1,n))
    e.currentTarget.style.setProperty('--nara-look-x',clamp((e.clientX-rect.left)/rect.width*2-1)*4+'px')
    e.currentTarget.style.setProperty('--nara-look-y',clamp((e.clientY-rect.top)/rect.height*2-1)*3+'px')
  }
  function reset(e:PointerEvent<HTMLButtonElement>) {
    e.currentTarget.style.removeProperty('--nara-look-x')
    e.currentTarget.style.removeProperty('--nara-look-y')
  }
  return <section className="naraLiveMascot" data-expression={state} data-paused={hidden?'true':undefined} aria-label="Maskot interaktif NARA">
    <button className="naraLiveFace" type="button" aria-label="Sapa maskot NARA" disabled={busy} onClick={()=>choose('greet')} onPointerMove={track} onPointerLeave={reset} onPointerUp={reset} onPointerCancel={reset}>
      <NaraAvatar size={140} key={expression.nonce}/>
    </button>
    <div className="naraLiveInfo">
      <strong>NARA</strong>
      <span className="naraLiveStatus" role="status">{manual?'Pratinjau ekspresi: '+actions.find(([value])=>value===state)?.[1]:labels[state]}</span>
      <div className="naraLiveActions" aria-label="Pratinjau ekspresi NARA">
        {actions.map(([value,label])=><button key={value} type="button" disabled={busy} aria-pressed={manual && state===value} onClick={()=>choose(value)}>{label}</button>)}
      </div>
    </div>
  </section>
}
