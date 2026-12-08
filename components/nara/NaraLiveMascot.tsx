'use client'

import { useEffect, useState } from 'react'
import { activeMascotState, type MascotCue } from './nara-mascot-state'

export function NaraDot() {
  return <span className="naraDot" aria-hidden="true"/>
}

export default function NaraLiveMascot({ busy, empty, cue }: { busy: boolean; empty: boolean; cue: MascotCue | null }) {
  const [playedCue, setPlayedCue] = useState<MascotCue | null>(null)
  useEffect(() => {
    if (empty || busy || !cue) return
    const timeout = window.setTimeout(() => setPlayedCue(cue), cue.state === 'talking' ? 2400 : 1800)
    return () => window.clearTimeout(timeout)
  }, [busy, empty, cue])

  const state = activeMascotState(busy, empty ? 'greet' : cue && playedCue !== cue ? cue.state : 'idle')
  return <div className="naraLiveMascot" data-expression={state}>
    <span className="naraLiveFace"><NaraDot/></span>
    <div className="naraLiveInfo">
      <strong>NARA</strong>
      {empty && <span className="naraLiveStatus">Siap membantu</span>}
    </div>
  </div>
}
