"""Credential-free durable commands, atomically shared by kiosk processes."""
import json
import re
import sqlite3
from decimal import Decimal, InvalidOperation
from pathlib import Path

class PendingError(Exception):
    pass


def identifier(value, minimum=1):
    return isinstance(value, str) and re.fullmatch(r'[A-Za-z0-9_-]{%d,100}' % minimum, value) is not None


def amount(value, minimum=0, maximum=10_000_000_000):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    try:
        number = Decimal(str(value))
        return number.is_finite() and minimum <= number <= maximum and number * 100 == (number * 100).to_integral_value()
    except InvalidOperation:
        return False


def exact(value, fields):
    return isinstance(value, dict) and set(value) == set(fields)


def validate(command):
    if not isinstance(command, dict) or not identifier(command.get('requestId'), 8):
        raise PendingError('Identidad de pendiente inválida; conserva el archivo y solicita soporte')
    if exact(command, ['quarantined', 'requestId']) and command['quarantined'] is True:
        return command
    if not exact(command, ['kind', 'payload', 'requestId']):
        raise PendingError('Parámetros de pendiente inválidos')
    kind, payload = command['kind'], command['payload']
    if kind in ('slots', 'roulette'):
        fields = ['amount', 'color'] if kind == 'roulette' else ['amount']
        valid = exact(payload, fields) and amount(payload.get('amount'), 1, 500 if kind == 'roulette' else 100)
        valid = valid and (kind != 'roulette' or payload['color'] in ('red', 'black'))
    elif kind == 'deposit':
        valid = exact(payload, ['amount']) and amount(payload.get('amount'), .01)
    elif kind == 'order':
        valid = exact(payload, ['tableId', 'items']) and identifier(payload.get('tableId')) and isinstance(payload.get('items'), list) and 1 <= len(payload['items']) <= 50
        if valid:
            valid = all(exact(item, ['productId', 'quantity']) and identifier(item['productId']) and type(item['quantity']) is int and 1 <= item['quantity'] <= 99 for item in payload['items'])
            valid = valid and len({item['productId'] for item in payload['items']}) == len(payload['items'])
    else:
        valid = False
    if not valid:
        raise PendingError('Comando inválido; no se enviará ni reemplazará')
    return json.loads(json.dumps(command, allow_nan=False))


class PendingStore:
    def __init__(self, path):
        self.path = Path(path)

    def _transaction(self, scope, action):
        db = None
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            db = sqlite3.connect(self.path, timeout=5, isolation_level=None)
            db.execute('PRAGMA synchronous=FULL')
            db.execute('PRAGMA secure_delete=ON')
            db.execute('BEGIN IMMEDIATE')
            app = db.execute('PRAGMA application_id').fetchone()[0]
            if app not in (0, 0x48434153):
                raise PendingError('Archivo de almacenamiento incompatible')
            if app == 0:
                if db.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall():
                    raise PendingError('No se modificará una base de datos ajena')
                db.execute('PRAGMA application_id=1212367187')
            db.execute('CREATE TABLE IF NOT EXISTS pending (scope TEXT PRIMARY KEY, data TEXT NOT NULL)')
            row = db.execute('SELECT data FROM pending WHERE scope=?', (scope,)).fetchone()
            stored = json.loads(row[0]) if row else None
            if stored is not None:
                try:
                    stored = validate(stored)
                except PendingError:
                    key = stored.get('requestId') if isinstance(stored, dict) else None
                    if not identifier(key, 8):
                        raise
                    stored = {'quarantined': True, 'requestId': key}
                    db.execute('UPDATE pending SET data=? WHERE scope=?', (json.dumps(stored), scope))
            result = action(db, stored)
            db.commit()
            return result
        except PendingError:
            if db is not None:
                db.rollback()
            raise
        except (sqlite3.Error, OSError, ValueError, TypeError) as exc:
            if db is not None:
                db.rollback()
            raise PendingError('Almacenamiento durable no disponible; no se enviará una nueva operación') from exc
        finally:
            if db is not None:
                db.close()

    def read(self, scope):
        return self._transaction(scope, lambda _db, stored: stored)

    def reserve(self, scope, candidate):
        candidate = validate(candidate)
        if candidate.get('quarantined'):
            raise PendingError('No se permite crear una operación en cuarentena')
        def reserve(db, stored):
            if stored is not None:
                return stored
            db.execute('INSERT INTO pending(scope, data) VALUES (?, ?)', (scope, json.dumps(candidate, allow_nan=False)))
            return candidate
        return self._transaction(scope, reserve)

    def clear(self, scope, request_id):
        def clear(db, stored):
            if stored and stored['requestId'] == request_id:
                db.execute('DELETE FROM pending WHERE scope=?', (scope,))
        self._transaction(scope, clear)
