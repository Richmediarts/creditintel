'use client'

import Link from 'next/link'
import Image from 'next/image'
import { CreditCard, Wallet } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import Welcome from '@/components/auth/Welcome'

function LandingOption({
  href,
  icon: Icon,
  title,
  description,
  color,
}: {
  href: string
  icon: React.ElementType
  title: string
  description: string
  color: string
}) {
  return (
    <Link href={href} className="block group">
      <div className="wealth-card border border-gray-200 dark:border-gray-800 rounded-xl p-6 flex flex-col items-center text-center hover:border-blue-500 dark:hover:border-blue-400 hover:shadow-md transition-all">
        <div className={`w-16 h-16 rounded-full flex items-center justify-center mb-4 ${color === 'blue' ? 'bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400' : 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400'}`}>
          <Icon className="w-8 h-8" />
        </div>
        <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-2">{title}</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">{description}</p>
      </div>
    </Link>
  )
}

export default function LandingPage() {
  const { user, loading } = useAuth()

  if (loading) return null
  if (!user) return <Welcome />

  return (
    <div className="mx-auto flex min-h-[72vh] max-w-3xl flex-col items-center justify-center gap-6">
      <div className="w-full rounded-3xl bg-[radial-gradient(ellipse_at_center,#18246e,#04072A)] px-4 py-6 text-center shadow-lg">
        <Image src="/brand/lockup.webp" alt="RETTEEE — New Life Legacy" width={960} height={300}
          priority unoptimized className="mx-auto h-auto w-full max-w-[420px]" />
        <h1 className="mt-4 text-lg font-semibold text-[#FFD58C]">Choose your dashboard</h1>
      </div>
      <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2">
          <LandingOption
            href="/dashboard"
            icon={CreditCard}
            title="Credit Dashboard"
            description="View credit reports, disputes, scores, and more."
            color="blue"
          />
          <LandingOption
            href="/budget"
            icon={Wallet}
            title="Budget Dashboard"
            description="Manage budgets, paychecks, bills, and bank accounts."
            color="emerald"
          />
      </div>
    </div>
  )
}
