'use client';

import React from 'react';
import { useSmartBack } from '@/providers/NavigationHistoryProvider';

export interface BackButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'type'> {
  fallbackHref: string;
  children: React.ReactNode;
}

export function BackButton({
  fallbackHref,
  className = '',
  children,
  ...rest
}: BackButtonProps) {
  const handleBack = useSmartBack(fallbackHref);

  return (
    <button
      type="button"
      onClick={handleBack}
      className={`cursor-pointer ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}
