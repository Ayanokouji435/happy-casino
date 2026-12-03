import type { InputHTMLAttributes } from 'react';
import clsx from 'clsx';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export function Input({ label, error, className, id, ...rest }: InputProps) {
  const inputId = id || `input-${Math.random().toString(36).slice(2, 9)}`;

  return (
    <div className="flex flex-col gap-1.5 w-full">
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-gray-400 ml-1">
          {label}
        </label>
      )}
      <input
        id={inputId}
        {...rest}
        className={clsx(
          "w-full px-4 py-2.5 bg-black/40 border rounded-lg text-white placeholder-gray-500 transition-all outline-none",
          error 
            ? "border-casino-red focus:border-casino-red focus:ring-1 focus:ring-casino-red" 
            : "border-casino-border focus:border-casino-gold focus:ring-1 focus:ring-casino-gold focus:shadow-[0_0_10px_rgba(212,175,55,0.2)]",
          className
        )}
      />
      {error && <span className="text-xs text-casino-red ml-1">{error}</span>}
    </div>
  );
}