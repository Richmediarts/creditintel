'use client'

import { useEffect, useState } from 'react'
import { BellRing } from 'lucide-react'

async function update(action:string, subscription?:PushSubscription|null) {
  const response=await fetch('/api/card-push',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action,device:subscription?.toJSON()})
  })
  if (response.status===429) throw new Error('cooldown')
  if (response.status===404) throw new Error('expired')
  if (!response.ok) throw new Error()
  return response.json()
}

export function CardPush() {
  const [status,setStatus]=useState<'checking'|'unsupported'|'blocked'|'off'|'on'|'error'>('checking')
  const [busy,setBusy]=useState(false)
  const [testing,setTesting]=useState(false)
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

  useEffect(()=>{
    if (!testing) return
    let stopped=false
    let timer: ReturnType<typeof setTimeout>
    async function run(){
      try {
        const registration=await navigator.serviceWorker.getRegistration('/')
        const device=await registration?.pushManager.getSubscription()
        if (stopped) return
        if (!device || Notification.permission!=='granted') throw new Error('expired')
        await update('test',device)
        if (stopped) return
        setMessage('Test queued for this device. Allow up to two minutes. You can close the app.')
        const deadline=Date.now()+120000
        async function poll(){
          if (stopped) return
          try {
            const result=await update('status',device)
            if (stopped) return
            if (!result.enabled) {
              setStatus('off')
              setMessage('Subscription expired. Enable notifications again.')
            } else if (result.testStatus==='accepted') {
              setMessage('Push service accepted the test. Check this device’s notifications.')
            } else if (result.testStatus==='failed') {
              setMessage('Test failed. Check notification permissions and try again.')
            } else if (Date.now()<deadline) {
              timer=setTimeout(poll,5000)
              return
            } else setMessage('No confirmation yet. Check that the Linux sender is online.')
          } catch { if(!stopped) setMessage('Could not check test status. Check this device’s notifications.') }
          if(!stopped) setTesting(false)
        }
        timer=setTimeout(poll,5000)
      } catch (error) {
        if (stopped) return
        if (error instanceof Error && error.message==='expired') {
          setStatus(Notification.permission==='denied'?'blocked':'off')
          setMessage('Check site permissions and enable notifications again.')
        } else setMessage(error instanceof Error && error.message==='cooldown'
          ? 'Please wait one minute between tests.' : 'Could not confirm the test request. Try again.')
        setTesting(false)
      }
    }
    void run()
    return ()=>{stopped=true;clearTimeout(timer)}
  },[testing])

  async function toggle(){
    setTesting(false)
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
      <div className="flex flex-wrap gap-2">
      {status==='on' && <button type="button" disabled={busy||testing}
        onClick={()=>{setMessage('Requesting test…');setTesting(true)}}
        className="min-h-11 rounded-xl bg-blue-700 px-4 font-medium text-white hover:bg-blue-800 disabled:opacity-60">
        {testing?'Sending test…':'Send Test Notification'}
      </button>}
      {(status==='off'||status==='on') && <button type="button" disabled={busy} onClick={toggle}
        className="min-h-11 rounded-xl bg-blue-700 px-4 font-medium text-white hover:bg-blue-800 disabled:opacity-60">
        {busy?'Updating…':status==='on'?'Turn off on this device':'Enable notifications'}
      </button>}
      </div>
    </div>
    <p className="mt-2">Get one morning alert for bills and credit cards due in 7 days, 3 days, tomorrow or today, even when the app is closed.</p>
    <p role="status" className="mt-2 font-medium">
      {message || ({
        checking:'Checking this device…',on:'On for this device · Starts at 9 a.m. Eastern. No names or amounts are shown.',
        off:'Off on this device. Enable separately on each phone or computer.',
        unsupported:'On iPhone or iPad, use Safari → Share → Add to Home Screen, then open the Home Screen app. Otherwise use a browser with Web Push.',
        blocked:'Notifications are blocked. Allow them in your browser or device settings and reload.',
        error:'Could not check notification settings. Reload to retry.'
      })[status]}
    </p>
  </section>
}
