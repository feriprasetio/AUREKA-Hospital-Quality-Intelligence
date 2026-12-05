'use client'

import { useEffect, useRef, useState } from 'react'
import { aurekaSupabase } from '@/lib/aureka/supabase'
import {readWithDeadline} from '@/lib/ui/read-deadline'
import { toUserFacingError } from '@/lib/ui/error-feedback'

const TYPES = ['Kejadian Sentinel', 'Kejadian Tidak Diharapkan (KTD)', 'Kejadian Nyaris Cedera (KNC)', 'Kejadian Tidak Cedera (KTC)', 'Kejadian Potensial Cedera Signifikan (KPCs)']
const TYPE_HINT: Record<string, string> = {
  'Kejadian Sentinel': 'Kematian atau cedera berat yang tidak terduga',
  'Kejadian Tidak Diharapkan (KTD)': 'Pasien cedera',
  'Kejadian Nyaris Cedera (KNC)': 'Hampir terjadi, belum sampai ke pasien',
  'Kejadian Tidak Cedera (KTC)': 'Sudah terjadi ke pasien, tetapi tidak cedera',
  'Kejadian Potensial Cedera Signifikan (KPCs)': 'Kondisi yang berpotensi mencederai, belum ada insiden',
}
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10)

/** Halaman publik lapor IKP dari QR ruangan. Tanpa login, tanpa identitas pasien. */
export default function PublicIncidentReport() {
  const [token, setToken] = useState('')
  const [room, setRoom] = useState<string | null>(null)
  const [state, setState] = useState<'loading' | 'invalid' | 'unavailable' | 'form' | 'sending' | 'uncertain' | 'done'>('loading')
  const [err, setErr] = useState('')
  const [attempt,setAttempt]=useState(0)
  const submitInFlight=useRef(false)
  const [invalidField,setInvalidField]=useState('')
  const [ref, setRef] = useState('')
  const [f, setF] = useState<Record<string, string>>({ A2: today() })
  const set = (k: string, v: string) => setF((c) => ({ ...c, [k]: v }))

  useEffect(() => {
    const controller=new AbortController()
    let cancelled = false
    setState('loading');setErr('');setRoom(null)
    document.documentElement.removeAttribute('data-ak-booting')
    const t = new URLSearchParams(window.location.search).get('t') || ''
    setToken(t)
    if (!t) { setState('invalid'); return ()=>controller.abort() }
    void (async () => {
      try {
        const { data, error } = await readWithDeadline(signal=>aurekaSupabase.rpc('aureka_public_report_link_info', { p_token: t }).abortSignal(signal),controller.signal,30_000)
        if (cancelled) return
        if (error) {
          setErr(toUserFacingError(error, { fallback: 'Tautan pelaporan belum dapat diperiksa. Periksa koneksi, lalu muat ulang halaman.' }))
          setState('unavailable')
          return
        }
        if (!data) { setState('invalid'); return }
        if(typeof data.room_name!=='string'||!data.room_name.trim())throw new Error('Respons pemeriksaan tautan tidak lengkap.')
        setRoom(data.room_name)
        setState('form')
      } catch (error) {
        if (cancelled) return
        setErr(toUserFacingError(error, { fallback: 'Tautan pelaporan belum dapat diperiksa. Periksa koneksi, lalu muat ulang halaman.' }))
        setState('unavailable')
      }
    })()
    return () => { cancelled = true;controller.abort() }
  }, [attempt])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (state!=='form'||submitInFlight.current||(f.website || '').trim()) return
    setErr('');setInvalidField('')
    const invalid=(field:string,message:string)=>{setInvalidField(field);setErr(message);document.getElementById('pl-'+field)?.focus()}
    if ((f.A1 || '').trim().length < 10) { invalid('A1','Ceritakan singkat apa yang terjadi (minimal 10 karakter).'); return }
    const date=f.A2||''
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date||date>today()){invalid('A2','Isi tanggal kejadian yang valid dan tidak melebihi hari ini.');return}
    if (!TYPES.includes(f.A7)) { invalid('A7','Pilih jenis insiden.'); return }
    const payload: Record<string, string> = {}
    for (const k of ['A1', 'A2', 'A3', 'A4', 'A7', 'A8', 'B1', 'D3', 'reporter_name', 'reporter_contact']) if ((f[k] || '').trim()) {
      if(Array.from(f[k].trim()).length>4000){invalid(k,'Isian terlalu panjang. Ringkas menjadi maksimal 4.000 karakter.');return}
      payload[k] = f[k].trim()
    }
    if(JSON.stringify(payload).length>15000){setErr('Isi laporan terlalu panjang. Ringkas uraian sebelum mengirim.');return}
    submitInFlight.current=true
    setState('sending')
    try {
      const { data, error } = await aurekaSupabase.rpc('aureka_public_submit_incident', { p_token: token, p_payload: payload })
      if (error) {
        if(error.code==='22023'||error.code==='53400'){
          setErr(toUserFacingError(error, { fallback: 'Laporan ditolak. Periksa tautan, isian, dan batas pengiriman.' }))
          setState('form')
        }else{
          setErr('Status pengiriman belum dapat dipastikan. Hubungi Tim Keselamatan Pasien untuk memeriksa penerimaan sebelum mengirim ulang.')
          setState('uncertain')
        }
        return
      }
      if(data?.ok!==true||typeof data.reference!=='string'||!data.reference.trim())throw new Error('Penerimaan belum terkonfirmasi.')
      setRef(data.reference)
      setF({A2:today()})
      setState('done')
    } catch {
      setErr('Status pengiriman belum dapat dipastikan. Hubungi Tim Keselamatan Pasien untuk memeriksa penerimaan sebelum mengirim ulang.')
      setState('uncertain')
    } finally {submitInFlight.current=false}
  }

  return <main className="plRoot">
    <div className="plCard">
      <header className="plHead"><span className="plBrand">AUREKA · Keselamatan Pasien</span><h1>Lapor insiden</h1>{room && <p>Ruangan: <b>{room}</b></p>}</header>
      {state === 'loading' && <p className="plMuted" role="status">Memeriksa tautan…</p>}
      {state === 'invalid' && <div className="plNote warn"><b>{token?'Tautan tidak berlaku.':'Kode QR diperlukan.'}</b> Pindai kode QR aktif di ruangan, atau laporkan lewat aplikasi AUREKA / Tim Keselamatan Pasien.</div>}
      {state === 'unavailable' && <div className="plNote warn" role="alert">{err || 'Tautan pelaporan belum dapat diperiksa. Periksa koneksi, lalu coba lagi.'}<button type="button" className="plBtn ghost" onClick={()=>setAttempt(v=>v+1)}>Coba lagi</button></div>}
      {state === 'done' && <div className="plDone"><div className="plCheck" aria-hidden="true">✓</div><h2 role="status">Terima kasih, laporan terkirim</h2><p>Nomor referensi: <b>{ref}</b></p><p className="plMuted">Tim Keselamatan Pasien akan menindaklanjuti. Melapor membantu mencegah kejadian berulang, bukan untuk mencari siapa yang salah.</p><button type="button" className="plBtn ghost" onClick={() => { setF({ A2: today() }); setState('form') }}>Buat laporan lain</button></div>}
      {(state === 'form' || state === 'sending' || state==='uncertain') && <form onSubmit={submit} noValidate aria-busy={state==='sending'}>
        <div className="plNote">Rahasia dan tidak untuk mencari kesalahan. <b>Jangan tulis nama atau No. RM pasien</b> di sini; Tim KP akan melengkapinya.</div>
        <fieldset disabled={state!=='form'} style={{border:0,padding:0,margin:0,minWidth:0,display:'grid',gap:12}}>
        <label className="plField"><span>Apa yang terjadi? *</span><textarea id="pl-A1" aria-invalid={invalidField==='A1'} maxLength={4000} rows={4} value={f.A1 || ''} onChange={(e) => set('A1', e.target.value)} placeholder="Contoh: pasien hampir diberi obat milik pasien sebelah, diketahui saat cek gelang identitas." required /></label>
        <div className="plGrid">
          <label className="plField"><span>Tanggal *</span><input id="pl-A2" aria-invalid={invalidField==='A2'} type="date" value={f.A2 || ''} max={today()} onChange={(e) => set('A2', e.target.value)} required /></label>
          <label className="plField"><span>Jam (perkiraan)</span><input type="time" value={f.A3 || ''} onChange={(e) => set('A3', e.target.value)} /></label>
        </div>
        <label className="plField"><span>Lokasi tepatnya</span><input id="pl-A4" maxLength={4000} aria-invalid={invalidField==='A4'} value={f.A4 || ''} onChange={(e) => set('A4', e.target.value)} placeholder="Mis. bed 3, ruang tindakan" /></label>
        <fieldset className="plField"><legend>Jenis insiden *</legend>
          {TYPES.map((t,index) => <label key={t} className={'plRadio' + (f.A7 === t ? ' on' : '')}><input id={index===0?'pl-A7':undefined} aria-invalid={invalidField==='A7'} type="radio" name="A7" checked={f.A7 === t} onChange={() => set('A7', t)} /><span><b>{t}</b><small>{TYPE_HINT[t]}</small></span></label>)}
        </fieldset>
        <label className="plField"><span>Akibat pada pasien</span><textarea id="pl-A8" maxLength={4000} aria-invalid={invalidField==='A8'} rows={2} value={f.A8 || ''} onChange={(e) => set('A8', e.target.value)} /></label>
        <label className="plField"><span>Kronologi singkat</span><textarea id="pl-B1" maxLength={4000} aria-invalid={invalidField==='B1'} rows={3} value={f.B1 || ''} onChange={(e) => set('B1', e.target.value)} placeholder="Sebelum, saat, dan sesudah kejadian" /></label>
        <label className="plField"><span>Tindakan yang sudah dilakukan</span><textarea id="pl-D3" maxLength={4000} aria-invalid={invalidField==='D3'} rows={2} value={f.D3 || ''} onChange={(e) => set('D3', e.target.value)} /></label>
        <div className="plGrid">
          <label className="plField"><span>Nama Anda (boleh dikosongkan)</span><input id="pl-reporter_name" maxLength={4000} aria-invalid={invalidField==='reporter_name'} value={f.reporter_name || ''} onChange={(e) => set('reporter_name', e.target.value)} autoComplete="name" /></label>
          <label className="plField"><span>Kontak (opsional)</span><input id="pl-reporter_contact" maxLength={4000} aria-invalid={invalidField==='reporter_contact'} value={f.reporter_contact || ''} onChange={(e) => set('reporter_contact', e.target.value)} placeholder="No. HP / ekstensi" /></label>
        </div>
        <input className="plTrap" tabIndex={-1} autoComplete="off" aria-hidden="true" value={f.website || ''} onChange={(e) => set('website', e.target.value)} />
        </fieldset>
        {state==='sending'&&<p role="status">Mengirim laporan. Jangan tutup halaman sampai ada konfirmasi.</p>}
        {err && <p className="plErr" role="alert">{err}</p>}
        <button type="submit" className="plBtn" disabled={state !== 'form'}>{state === 'sending' ? 'Mengirim…' : state==='uncertain'?'Menunggu konfirmasi Tim KP':'Kirim laporan'}</button>
      </form>}
    </div>
  </main>
}
