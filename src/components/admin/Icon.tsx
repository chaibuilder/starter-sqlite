'use client'

import Image from 'next/image'

const ICON_URL = '/favicon.svg'

export function Icon() {
  return (
    <Image
      src={ICON_URL}
      alt="ChaiBuilder"
      style={{ borderRadius: '8px' }}
      width={28}
      height={28}
      unoptimized
    />
  )
}
