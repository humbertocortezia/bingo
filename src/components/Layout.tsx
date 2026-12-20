import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { History } from 'lucide-react'

export function BrandMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-br from-[#16304f] to-[#060f1d] shadow-[0_0_18px_-6px_rgba(245,196,81,0.65)] ring-1 ring-amber-300/40 ${className}`}
      aria-hidden="true"
    >
      <span className="absolute left-[19%] top-[24%] h-[24%] w-[24%] rounded-full bg-red-500" />
      <span className="absolute right-[20%] top-[16%] h-[24%] w-[24%] rounded-full bg-amber-400" />
      <span className="absolute right-[12%] top-[46%] h-[24%] w-[24%] rounded-full bg-emerald-400" />
      <span className="absolute bottom-[16%] left-[28%] h-[24%] w-[24%] rounded-full bg-blue-400" />
      <span className="absolute bottom-[18%] left-[12%] h-[24%] w-[24%] rounded-full bg-violet-400" />
      <span className="absolute left-1/2 top-1/2 h-[16%] w-[16%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" />
    </span>
  )
}

export function Layout({
  children,
  wide = false,
  actions,
}: {
  children: ReactNode
  wide?: boolean
  actions?: ReactNode
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b border-amber-300/10 bg-[#050d1b]/80 backdrop-blur-xl">
        <div
          className={`mx-auto flex h-14 w-full items-center justify-between gap-3 px-4 sm:px-6 ${
            wide ? 'max-w-7xl' : 'max-w-5xl'
          }`}
        >
          <Link
            to="/"
            className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
            aria-label="Bingo LAN — início"
          >
            <BrandMark />
            <span className="text-[15px] font-extrabold tracking-tight text-white">
              Bingo{' '}
              <span className="gold-text font-black">LAN</span>
            </span>
          </Link>
          <div className="flex items-center gap-1.5">
            {actions}
            <NavLink
              to="/historico"
              className={({ isActive }) =>
                `inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 ${
                  isActive
                    ? 'border-amber-300/50 bg-amber-300/10 text-amber-100'
                    : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-amber-300/35 hover:text-amber-100'
                }`
              }
            >
              <History size={14} />
              <span className="hidden sm:inline">Histórico</span>
            </NavLink>
          </div>
        </div>
      </header>
      <main
        className={`mx-auto w-full flex-1 px-4 sm:px-6 ${
          wide ? 'max-w-7xl py-4' : 'max-w-5xl py-5 sm:py-7'
        }`}
      >
        {children}
      </main>
    </div>
  )
}
