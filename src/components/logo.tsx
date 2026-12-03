import { cn } from '@/lib/utils'

/** NAIXTE gradient logo mark */
export function LogoMark({ className, size = 36 }: { className?: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="naixte-grad" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#00C4CC" />
          <stop offset="0.55" stopColor="#7D2AE8" />
          <stop offset="1" stopColor="#FF5C8A" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="12" fill="url(#naixte-grad)" />
      <path d="M14 35V13h5l10 14V13h5v22h-5L19 21v14z" fill="#FFFFFF" />
    </svg>
  )
}

/** Full wordmark lockup */
export function Logo({ className, size = 32 }: { className?: string; size?: number }) {
  return (
    <span className={cn('inline-flex items-center gap-2 select-none', className)}>
      <LogoMark size={size} />
      <span
        className="font-extrabold tracking-tight leading-none"
        style={{
          fontSize: size * 0.62,
          background: 'linear-gradient(120deg, #00C4CC 0%, #7D2AE8 55%, #FF5C8A 100%)',
          WebkitBackgroundClip: 'text',
          backgroundClip: 'text',
          color: 'transparent',
        }}
      >
        naixte
      </span>
    </span>
  )
}
