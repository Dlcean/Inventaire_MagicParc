/* eslint-disable @next/next/no-img-element */
export function ItemPhoto({ url, alt, className = "" }: { url: string | null; alt: string; className?: string }) {
  if (!url) {
    return (
      <div className={`grid place-items-center bg-mint text-pine ${className}`} aria-label="Pas de photo">
        <svg viewBox="0 0 24 24" className="size-1/3 max-w-12" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M4 7h3l2-2h6l2 2h3v12H4z" strokeLinejoin="round" />
          <circle cx="12" cy="13" r="3.5" />
        </svg>
      </div>
    );
  }
  return <img src={url} alt={alt} loading="lazy" decoding="async" className={`bg-mint object-cover ${className}`} />;
}
