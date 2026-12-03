import type { ReactNode } from 'react';
import { colors, radius, spacing } from '../theme/tokens';

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
}

export interface TableProps<T> {
  columns: Column<T>[];
  data: T[];
  emptyMessage?: string;
  getRowKey?: (row: T, index: number) => string;
}

export function Table<T>({
  columns,
  data,
  emptyMessage = 'No hay datos',
  getRowKey,
}: TableProps<T>) {
  if (data.length === 0) {
    return (
      <div style={{ color: colors.textMuted, padding: spacing.lg, textAlign: 'center' }}>
        {emptyMessage}
      </div>
    );
  }

  return (
    <div
      style={{
        overflowX: 'auto',
        borderRadius: radius.md,
        border: `1px solid ${colors.surfaceLight}`,
      }}
    >
      <table style={{ width: '100%', borderCollapse: 'collapse', color: colors.text }}>
        <thead>
          <tr style={{ background: colors.surfaceLight }}>
            {columns.map((col) => (
              <th
                key={col.key}
                style={{
                  padding: spacing.md,
                  textAlign: 'left',
                  fontSize: '13px',
                  color: colors.textMuted,
                  fontWeight: 600,
                }}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row, i) => (
            <tr
              key={getRowKey ? getRowKey(row, i) : i}
              style={{ borderTop: `1px solid ${colors.surfaceLight}` }}
            >
              {columns.map((col) => (
                <td key={col.key} style={{ padding: spacing.md, fontSize: '14px' }}>
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}