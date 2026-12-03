import { Card, colors, spacing } from '@happy-casino/ui';

export function Bets() {
  return (
    <div>
      <h1 style={{ color: colors.text, marginTop: 0 }}>Reporte de Apuestas</h1>
      <Card style={{ marginTop: spacing.lg, padding: 40, textAlign: 'center' }}>
        <p style={{ color: colors.textMuted }}>Detalle de apuestas por juego (Implementación pendiente)</p>
        <div style={{ fontSize: 64 }}>🎲</div>
      </Card>
    </div>
  );
}