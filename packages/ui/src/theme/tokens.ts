export const colors = {
  primary: '#d4af37',
  primaryDark: '#b8941f',
  secondary: '#8b0000',
  background: '#0a0e27',
  surface: '#1a1f3a',
  surfaceLight: '#252b4a',
  text: '#ffffff',
  textMuted: '#a0a5c0',
  success: '#10b981',
  danger: '#ef4444',
  warning: '#f59e0b',
} as const;

export const spacing = {
  xs: '4px',
  sm: '8px',
  md: '16px',
  lg: '24px',
  xl: '32px',
  xxl: '48px',
} as const;

export const radius = {
  sm: '4px',
  md: '8px',
  lg: '12px',
  full: '9999px',
} as const;

export const fonts = {
  body: "'Inter', system-ui, -apple-system, sans-serif",
  heading: "'Playfair Display', Georgia, serif",
} as const;