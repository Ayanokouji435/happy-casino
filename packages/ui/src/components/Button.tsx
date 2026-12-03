import type { ButtonHTMLAttributes, ReactNode } from 'react';
import clsx from 'clsx';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  children: ReactNode;
}

export function Button({
  variant = 'primary', size = 'md', fullWidth = false, disabled, className, children, ...rest
}: ButtonProps) {
  const base = "relative inline-flex items-center justify-center rounded-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-casino-gold disabled:opacity-50 disabled:cursor-not-allowed motion-safe:transition-[background-color,filter,scale] motion-safe:duration-150 motion-safe:ease-out motion-safe:enabled:active:scale-[0.96]";
  
  const variants = {
    primary: "bg-gold-gradient text-black hover:brightness-110 shadow-[0_0_15px_rgba(212,175,55,0.4)]",
    secondary: "bg-[#1a1a24] border border-casino-border text-white hover:bg-[#252530]",
    ghost: "bg-transparent text-gray-300 hover:text-white hover:bg-white/5",
    danger: "bg-gradient-to-r from-red-600 to-red-800 text-white hover:brightness-110 shadow-[0_0_15px_rgba(230,57,70,0.4)]",
  };

  const sizes = {
    sm: "px-3 py-1.5 text-sm",
    md: "px-6 py-2.5 text-base",
    lg: "px-8 py-3.5 text-lg",
  };

  return (
    <button
      {...rest}
      disabled={disabled}
      className={clsx(base, variants[variant], sizes[size], fullWidth && "w-full", className)}
    >
      {children}
    </button>
  );
}
