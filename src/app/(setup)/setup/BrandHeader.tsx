import Image from 'next/image'

export function BrandHeader() {
  return (
    <div className="brand-header">
      <Image
        src="/favicon.svg"
        alt="ChaiBuilder Logo"
        width={32}
        height={32}
        className="brand-logo"
        unoptimized
      />
      <span className="brand-title">ChaiBuilder</span>
    </div>
  )
}
