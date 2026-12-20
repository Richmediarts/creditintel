'use client'

import { useEffect, useState } from 'react'
import { BellRing } from 'lucide-react'

async function update(action:string, subscription?:PushSubscription|null) {
  const response=await fetch('/api/card-push',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action,device:subscription?.toJSON()})
  })
  if (!response.ok) throw new Error()
  return response.json()
}

export function CardPush() {
  const [status,setStatus]=useState<'checking'|'unsupported'|'blocked'|'off'|'on'|'error'>('checking')
  const [busy,setBusy]=useState(false)
  const [key,setKey]=useState('')
  const [message,setMessage]=useState('')
  useEffect(()=>{
    let active=true
    async function check(){
      if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
        setStatus('unsupported')
        return
      }
      if (Notification.permission==='denied') { setStatus('blocked'); return }
      try {
        const registration=await navigator.serviceWorker.getRegistration('/')
        const device=await registration?.pushManager.getSubscription()
        const result=await update('status',device)
        if (active) {
          setKey(result.publicKey)
          setStatus(result.enabled?'on':'off')
        }
      } catch { if(active) setStatus('error') }
    }
    void check()
    return ()=>{active=false}
  },[])

  async function toggle(){
    setBusy(true)
    setMessage('')
    try {
      if(status==='off'){
        const permission=await Notification.requestPermission()
        if(permission==='denied'){setStatus('blocked');return}
        if(permission!=='granted'){setMessage('Permission was not granted. Try again when ready.');return}
        await navigator.serviceWorker.register('/card-push.js')
        const registration=await navigator.serviceWorker.ready
        const device=await registration.pushManager.getSubscription() ||
          await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key})
        await update('enable',device)
        setStatus('on')
      } else {
        const registration=await navigator.serviceWorker.getRegistration('/')
        const device=await registration?.pushManager.getSubscription()
        if(device){
          await update('disable',device)
          await device.unsubscribe()
        }
        setStatus('off')
      }
    } catch {setMessage('Change not confirmed. Check site permissions and reload to retry.')}
    finally {setBusy(false)}
  }

  return <section className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-sm text-slate-900 dark:border-blue-800 dark:bg-slate-900 dark:text-slate-100">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-base font-semibold"><BellRing size={19}/>Payment notifications</h2>
      {(status==='off'||status==='on') && <button type="button" disabled={busy} onClick={toggle}
        className="min-h-11 rounded-xl bg-blue-700 px-4 font-medium text-white hover:bg-blue-800 disabled:opacity-60">
        {busy?'Updating…':status==='on'?'Turn off on this device':'Enable notifications'}
      </button>}
    </div>
    <p className="mt-2">Get one morning alert for cards due in 7 days, 3 days, tomorrow or today, even when the app is closed.</p>
    <p role="status" className="mt-2 font-medium">
      {message || ({
        checking:'Checking this device…',on:'On for this device · Starts at 9 a.m. Eastern. No card names or amounts are shown.',
        off:'Off on this device. Enable separately on each phone or computer.',
        unsupported:'On iPhone or iPad, use Safari → Share → Add to Home Screen, then open the Home Screen app. Otherwise use a browser with Web Push.',
        blocked:'Notifications are blocked. Allow them in your browser or device settings and reload.',
        error:'Could not check notification settings. Reload to retry.'
      })[status]}
    </p>
  </section>
}
