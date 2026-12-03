import { useEffect, useState } from 'react';
import { Card, colors, spacing, Table } from '@happy-casino/ui';
import { adminApi, type AuditLog as ILog } from '../../api/mock';

export function AuditLog() {
  const [logs, setLogs] = useState<ILog[]>([]);
  useEffect(() => { adminApi.getLogs().then(setLogs); }, []);

  const columns = [
    { key: 'date', header: 'Fecha', render: (l: ILog) => new Date(l.date).toLocaleString() },
    { key: 'adminName', header: 'Admin', render: (l: ILog) => l.adminName },
    { key: 'action', header: 'Acción', render: (l: ILog) => <strong style={{ color: colors.primary }}>{l.action}</strong> },
    { key: 'target', header: 'Objetivo', render: (l: ILog) => l.target },
  ];

  return (
    <div>
      <h1 style={{ color: colors.text, marginTop: 0 }}>Registro de Auditoría</h1>
      <Card style={{ marginTop: spacing.lg }}>
        <Table columns={columns} data={logs} getRowKey={(l) => l.id} />
      </Card>
    </div>
  );
}