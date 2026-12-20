'use client'

import Image from 'next/image'
import { Sun, Moon } from 'lucide-react'
import { useTheme } from '@/lib/theme-context'
import AuthForm from './AuthForm'

export default function Welcome() {
  const {darkMode,toggleDarkMode}=useTheme()
  return (
    <main className="relative grid min-h-svh place-items-center bg-[#04072A] px-3 py-4 sm:p-8 [background-image:radial-gradient(ellipse_at_top_left,#232C9E66,transparent_65%)]">
      <div className="grid w-full max-w-[1080px] overflow-hidden rounded-3xl border border-[#ffd58c40] bg-[#0C1352] shadow-2xl lg:grid-cols-2">
        <div className="relative grid place-items-center bg-[radial-gradient(ellipse_at_center,#1c2779,#04072A)] px-4 py-5 lg:p-10">
          <Image src="/brand/lockup.webp" width={960} height={300} alt="RETTEEE — New Life Legacy"
            priority unoptimized className="h-auto w-full max-w-[360px] lg:hidden" />
          <Image src="/brand/emblem-1024.webp" width={800} height={800} alt="RETTEEE — New Life Legacy"
            priority unoptimized className="hidden h-auto w-full max-w-[400px] lg:block" />
        </div>
        <div className="min-w-0 bg-[#fffdf8] p-5 sm:px-10 sm:py-8 dark:bg-gray-950">
          <div className="mx-auto max-w-[390px]">
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#925109] dark:text-[#FFD58C]">CreditIntel</p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0C1352] dark:text-white sm:text-3xl">Welcome back</h1>
              </div>
              <button type="button" onClick={toggleDarkMode} aria-label={darkMode?'Switch to light mode':'Switch to dark mode'}
                className="grid size-11 shrink-0 place-items-center rounded-full border border-slate-300 text-[#0C1352] dark:border-slate-600 dark:text-[#FFD58C]">
                {darkMode?<Sun size={19}/>:<Moon size={19}/>}
              </button>
            </div>
            <AuthForm initialMode="signin" />
          </div>
        </div>
      </div>
    </main>
  )
}
