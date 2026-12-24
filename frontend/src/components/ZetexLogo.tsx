interface ZetexLogoProps {
  className?: string
}

/**
 * Official Zetex geometric mark — chamfered square with inner L-cutout.
 * Uses currentColor so it adapts cleanly across dark and light surfaces.
 */
export function ZetexLogo({ className = 'w-6 h-6' }: ZetexLogoProps) {
  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M0 0H100V68L68 100H0V0ZM21.2 21.2V78.8H50V50H78.8V21.2H21.2Z"
        fill="currentColor"
      />
    </svg>
  )
}
