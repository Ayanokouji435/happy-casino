import type { HTMLAttributes, ReactNode } from 'react';
import clsx from 'clsx';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  glow?: 'gold' | 'red' | 'none';
}

export function Card({ children, glow = 'none', className, ...rest }: CardProps) {
  const glows = {
    gold: "shadow-[0_0_30px_rgba(212,175,55,0.15)] border-casino-gold/30",
    red: "shadow-[0_0_30px_rgba(230,57,70,0.15)] border-casino-red/30",
    none: "border-casino-border hover:border-white/20",
  };

  return (
    <div
      {...rest}
      className={clsx(
        "relative overflow-hidden rounded-2xl bg-casino-panel border transition-[border-color] duration-150",
        glows[glow],
        className
      )}
    >
      {children}
    </div>
  );
}
