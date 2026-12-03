import type { ReactNode } from 'react';
import { colors, radius, spacing } from '../theme/tokens';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}

export function Modal({ isOpen, onClose, title, children }: ModalProps) {
  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.7)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: colors.surface,
          borderRadius: radius.lg,
          padding: spacing.xl,
          minWidth: '320px',
          maxWidth: '600px',
          border: `1px solid ${colors.surfaceLight}`,
        }}
      >
        {title && (
          <h2 style={{ marginTop: 0, color: colors.text, marginBottom: spacing.lg }}>
            {title}
          </h2>
        )}
        {children}
      </div>
    </div>
  );
}