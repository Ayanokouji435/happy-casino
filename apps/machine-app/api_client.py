"""Authenticated, fail-closed casino adapter. No tokens or results are persisted.

All public I/O methods are synchronous and belong in qt_workers, never GUI slots.
"""
import copy
import ipaddress
import json
import re
import sys
import threading
from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal
from urllib.parse import urlsplit, urlunsplit, quote, unquote
from uuid import uuid4
import requests
from config import API_URL, ENVIRONMENT, DATA_DIR, MACHINE_SERIAL, MACHINE_NAME, MACHINE_SECTION, MACHINE_NUMBER
from pending import PendingStore, PendingError, validate, identifier, amount, exact

class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status

@dataclass(frozen=True)
class Session:
    user_id: str
    generation: int
    token: str = field(repr=False)


def secure_base_url(value, environment):
    if not isinstance(value, str) or not value or re.search(r'[\s\\\x00-\x1f]', value) or '?' in value or '#' in value:
        raise ApiError(0, 'Configura CASINO_API_URL con un endpoint HTTPS explícito, sin credenciales/query')
    try:
        parsed = urlsplit(value)
        host, port = parsed.hostname, parsed.port
        if not host or parsed.username is not None or parsed.password is not None:
            raise ValueError()
        decoded = unquote(parsed.path)
        if any(segment in ('.', '..') for segment in decoded.split('/')) or '\\' in decoded:
            raise ValueError()
        try:
            address = ipaddress.ip_address(host)
            loopback = address.is_loopback
            normalized = '[' + str(address) + ']' if address.version == 6 else str(address)
        except ValueError:
            normalized = host.encode('idna').decode('ascii').lower()
            if not re.fullmatch(r'[a-z0-9.-]+', normalized):
                raise ValueError()
            loopback = normalized == 'localhost'
        http_dev = environment == 'development' and loopback and not getattr(sys, 'frozen', False)
        if parsed.scheme != 'https' and not (parsed.scheme == 'http' and http_dev):
            raise ValueError()
        authority = normalized + (':' + str(port) if port is not None else '')
        return urlunsplit((parsed.scheme, authority, parsed.path.rstrip('/'), '', ''))
    except (ValueError, UnicodeError):
        raise ApiError(0, 'Canal no permitido: HTTPS requerido; HTTP solo loopback en desarrollo no empaquetado') from None


def _identity(user):
    if not isinstance(user, dict) or not identifier(user.get('id')) or not isinstance(user.get('username'), str) or user.get('role') not in ('CLIENT', 'ADMIN', 'MANAGER', 'ACCOUNTANT', 'PIT_BOSS', 'BARTENDER', 'WAITER', 'DEALER'):
        raise ApiError(0, 'Identidad de sesión no verificable')
    return {key: user[key] for key in ('id', 'username', 'role')}


def _wallet(value, user_id):
    if not isinstance(value, dict) or not identifier(value.get('id')) or value.get('userId') != user_id or not amount(value.get('balance')) or not isinstance(value.get('currency'), str):
        raise ApiError(0, 'Saldo del servidor no verificable; se conserva el pendiente')
    return {key: value[key] for key in ('id', 'userId', 'balance', 'currency')}


def _round(value):
    if not isinstance(value, dict) or not identifier(value.get('roundId')) or value.get('gameId') not in ('slots', 'roulette') or not amount(value.get('amount'), .01) or not amount(value.get('payout')) or not amount(value.get('balance')) or value.get('status') != 'done' or type(value.get('version')) is not int or value['version'] != 0:
        raise ApiError(0, 'Resultado autoritativo no verificable')
    result = value.get('result')
    if value['gameId'] == 'slots':
        valid = exact(result, ['reels']) and isinstance(result['reels'], list) and len(result['reels']) == 3 and all(isinstance(s, str) and 1 <= len(s) <= 32 for s in result['reels'])
    else:
        valid = exact(result, ['number', 'color']) and type(result['number']) is int and 0 <= result['number'] <= 36 and result['color'] in ('red', 'black', 'green')
    if not valid:
        raise ApiError(0, 'El servidor no devolvió un resultado válido; no se simulará uno local')
    return {key: copy.deepcopy(value[key]) for key in ('roundId', 'gameId', 'amount', 'payout', 'balance', 'status', 'version', 'result')}


def _order(value, user_id):
    if not isinstance(value, dict) or not identifier(value.get('id')) or value.get('clientId') != user_id or not identifier(value.get('tableId')) or value.get('status') not in ('PENDING', 'PREPARING', 'READY', 'DELIVERED') or not amount(value.get('total')) or not isinstance(value.get('items'), list) or not value['items']:
        raise ApiError(0, 'Pedido del servidor no verificable')
    try:
        created, updated = (datetime.fromisoformat(value[key]) for key in ('createdAt', 'updatedAt'))
        if created.utcoffset() is None or updated.utcoffset() is None or updated < created:
            raise ValueError()
    except (ValueError, TypeError, KeyError):
        raise ApiError(0, 'Fechas del pedido no verificables; se conserva el pendiente') from None
    projected = {key: value[key] for key in ('id', 'clientId', 'tableId', 'status', 'total', 'createdAt', 'updatedAt')}
    table = value.get('table')
    if not isinstance(table, dict) or table.get('id') != value['tableId'] or type(table.get('number')) is not int:
        raise ApiError(0, 'Mesa de pedido no verificable')
    projected['table'] = {'id': table['id'], 'number': table['number']}
    projected['items'] = []
    for item in value['items']:
        if not isinstance(item, dict) or not identifier(item.get('productId')) or type(item.get('quantity')) is not int or item['quantity'] < 1 or not amount(item.get('price')):
            raise ApiError(0, 'Artículos del pedido no verificables')
        product = item.get('product')
        if not isinstance(product, dict) or product.get('id') != item['productId'] or not isinstance(product.get('name'), str):
            raise ApiError(0, 'Producto del pedido no verificable')
        projected['items'].append({'id': item.get('id'), 'productId': item['productId'], 'quantity': item['quantity'], 'price': item['price'], 'product': {'id': product['id'], 'name': product['name']}})
    total = sum(Decimal(str(item['price'])) * item['quantity'] for item in projected['items'])
    if total != Decimal(str(projected['total'])):
        raise ApiError(0, 'El total no corresponde a precios/cantidades del pedido; se conserva pendiente')
    return projected


class CasinoClient:
    def __init__(self, base_url=None, environment=None, pending_path=None, transport=None):
        self.environment = ENVIRONMENT if environment is None else environment
        self.base_url = secure_base_url(API_URL if base_url is None else base_url, self.environment)
        self.store = PendingStore(pending_path or (DATA_DIR / 'pending-v1.sqlite3'))
        self.transport = transport
        self.lock = threading.RLock()
        self._session = None
        self._generation = 0
        self._policy = None
        self._policy_revision = 0
        self._machine = None

    def capture_session(self):
        with self.lock:
            return self._session

    def begin_session(self, token, user):
        identity = _identity(user)
        if identity['role'] != 'CLIENT' or not isinstance(token, str) or not token:
            raise ApiError(403, 'El kiosco requiere una cuenta CLIENT para jugar; operador solo provisiona telemetría')
        with self.lock:
            self._generation += 1
            self._session = Session(identity['id'], self._generation, token)
            self._policy = None
            return self._session

    def logout(self):
        with self.lock:
            self._generation += 1
            self._session = None
            self._policy = None

    def current(self, snapshot):
        return snapshot is not None and snapshot == self.capture_session()

    def _check(self, snapshot=None):
        snapshot = snapshot or self.capture_session()
        if not self.current(snapshot):
            raise ApiError(401, 'Sesión ausente o reemplazada; reautentica la misma cuenta para recuperar')
        return snapshot

    def _request(self, method, path, body=None, snapshot=None, bearer=None, anonymous=False):
        if not path.startswith('/') or path.startswith('//') or re.search(r'[\\\x00-\x20]', path) or '..' in unquote(path).split('/'):
            raise ApiError(0, 'Ruta API no permitida')
        if snapshot is not None:
            snapshot = self._check(snapshot)
            bearer = snapshot.token
        elif not anonymous and bearer is None:
            snapshot = self._check()
            bearer = snapshot.token
        target = self.base_url + path
        # Both the target and configuration are immutable; responses cannot select an origin.
        kwargs = {'json': body, 'headers': {'Content-Type': 'application/json', **({'Authorization': 'Bearer ' + bearer} if bearer else {})}, 'timeout': (3.05, 8), 'allow_redirects': False, 'verify': True}
        try:
            if self.transport is not None:
                response = self.transport(method, target, **kwargs)
            else:
                with requests.Session() as session:
                    session.trust_env = False  # no ambient .netrc/proxy credentials
                    response = session.request(method, target, **kwargs)
        except requests.RequestException:
            raise ApiError(0, 'Conexión/TLS interrumpida o timeout; se conserva cualquier comando pendiente') from None
        if 300 <= response.status_code < 400 or (getattr(response, 'url', None) and response.url != target):
            raise ApiError(0, 'Redirección o destino efectivo distinto rechazado; conserva el pendiente')
        if not 200 <= response.status_code < 300:
            messages = {401: 'Sesión expirada/no disponible; reautentica la misma cuenta', 403: 'Acceso no permitido o recarga demo deshabilitada', 404: 'Recurso no disponible', 409: 'Conflicto; conserva el pendiente y consulta su estado'}
            raise ApiError(response.status_code, messages.get(response.status_code, 'Solicitud rechazada; no se simulará éxito'))
        try:
            return response.json()
        except (ValueError, TypeError):
            raise ApiError(0, 'Respuesta inválida; se conserva cualquier comando pendiente') from None

    def authenticate(self, identifier, password):
        field = 'email' if '@' in identifier else 'username'
        value = self._request('POST', '/auth/login', {field: identifier, 'password': password}, anonymous=True)
        if not isinstance(value, dict) or not isinstance(value.get('accessToken'), str) or not value['accessToken']:
            raise ApiError(0, 'Sesión no verificable')
        return value['accessToken'], _identity(value.get('user'))

    def menu(self, snapshot=None):
        return self._request('GET', '/orders/menu', snapshot=self._check(snapshot))
    def tables(self, snapshot=None):
        return self._request('GET', '/orders/tables', snapshot=self._check(snapshot))
    def games(self, snapshot=None):
        return self._request('GET', '/games', snapshot=self._check(snapshot))
    def wallet(self, snapshot=None):
        snapshot = self._check(snapshot)
        return _wallet(self._request('GET', '/wallet', snapshot=snapshot), snapshot.user_id)
    def orders(self, snapshot=None):
        snapshot = self._check(snapshot)
        values = self._request('GET', '/orders/my-orders', snapshot=snapshot)
        if not isinstance(values, list):
            raise ApiError(0, 'Historial de pedidos no verificable')
        return [_order(value, snapshot.user_id) for value in values]
    def policy(self, snapshot=None):
        snapshot = self._check(snapshot)
        with self.lock:
            self._policy_revision += 1
            revision = self._policy_revision
            self._policy = None  # a failed/newer read cannot leave a stale development grant enabled
        value = self._request('GET', '/wallet/policy', snapshot=snapshot)
        if not exact(value, ['unit', 'demoDepositsEnabled']) or value['unit'] != 'demoCredits' or type(value['demoDepositsEnabled']) is not bool:
            raise ApiError(0, 'Política demo no verificable')
        with self.lock:
            if self.current(snapshot) and revision == self._policy_revision:
                self._policy = (snapshot.generation, value['demoDepositsEnabled'])
        return value
    def can_deposit(self, snapshot=None):
        snapshot = self._check(snapshot)
        with self.lock:
            return self.environment == 'development' and self._policy == (snapshot.generation, True)

    def _scope(self, snapshot):
        return json.dumps([self.base_url, snapshot.user_id], separators=(',', ':'))
    def pending(self, snapshot=None):
        snapshot = self._check(snapshot)
        return self.store.read(self._scope(snapshot))
    def execute(self, kind, payload, snapshot=None):
        snapshot = self._check(snapshot)
        if kind == 'deposit' and not self.can_deposit(snapshot):
            raise ApiError(403, 'Recarga solo con desarrollo local explícito y política servidor confirmada')
        candidate = validate({'kind': kind, 'payload': copy.deepcopy(payload), 'requestId': str(uuid4())})
        stored = self.store.reserve(self._scope(snapshot), candidate)
        if stored != candidate:
            raise PendingError('Otra operación está pendiente; revisa sus parámetros y recupera/resuelve explícitamente')
        return self._send(stored, snapshot)
    def _verified_pending(self, expected, snapshot):
        expected = validate(expected)
        stored = self.pending(snapshot)
        if stored != expected:
            raise PendingError('El pendiente cambió en otra ventana/proceso; revisa el ID y los parámetros nuevos antes de actuar')
        return stored
    def recover(self, expected, snapshot=None):
        snapshot = self._check(snapshot)
        pending = self._verified_pending(expected, snapshot)
        if not pending or pending.get('quarantined'):
            raise PendingError('No hay comando recuperable; la cuarentena solo permite resolver sin ejecutar')
        if pending['kind'] == 'deposit' and not self.can_deposit(snapshot):
            raise ApiError(403, 'Recarga no habilitada; usa Resolver sin nueva ejecución')
        return self._send(pending, snapshot)
    def _send(self, pending, snapshot):
        self._check(snapshot)
        kind, payload, key = pending['kind'], pending['payload'], pending['requestId']
        route = '/bets' if kind in ('slots', 'roulette') else '/orders' if kind == 'order' else '/wallet/deposit'
        body = {**payload, 'requestId': key, **({'gameId': kind} if kind in ('slots', 'roulette') else {})}
        response = self._request('POST', route, body, snapshot=snapshot)
        return self._reconcile(pending, response, snapshot)
    def _reconcile(self, pending, response, snapshot):
        kind, payload = pending['kind'], pending['payload']
        if kind in ('slots', 'roulette'):
            original = _round(response)
            if original['gameId'] != kind or original['amount'] != payload['amount']:
                raise ApiError(0, 'Resultado no corresponde a los parámetros originales')
            current = _round(self._request('GET', '/games/rounds/' + quote(original['roundId'], safe=''), snapshot=snapshot))
            if any(current[key] != original[key] for key in original if key != 'balance'):
                raise ApiError(0, 'La ronda actual no concuerda con el acuse; se conserva pendiente')
        elif kind == 'order':
            original = _order(response, snapshot.user_id)
            expected = sorted((item['productId'], item['quantity']) for item in payload['items'])
            actual = sorted((item['productId'], item['quantity']) for item in original['items'])
            if original['tableId'] != payload['tableId'] or expected != actual:
                raise ApiError(0, 'Acuse de pedido no corresponde al comando original')
            current = _order(self._request('GET', '/orders/' + quote(original['id'], safe=''), snapshot=snapshot), snapshot.user_id)
            immutable = ('id', 'clientId', 'tableId', 'total', 'createdAt')
            states = ('PENDING', 'PREPARING', 'READY', 'DELIVERED')
            item_identity = lambda order: sorted((i['productId'], i['quantity'], i['price']) for i in order['items'])
            if any(current[k] != original[k] for k in immutable) or item_identity(current) != item_identity(original) or states.index(current['status']) < states.index(original['status']):
                raise ApiError(0, 'Estado actual no concuerda con el pedido reconocido')
        elif kind == 'deposit':
            original = _wallet(response, snapshot.user_id)
            current = self.wallet(snapshot)
            if current['id'] != original['id'] or current['currency'] != original['currency']:
                raise ApiError(0, 'Billetera actual no corresponde al acuse')
        else:
            raise ApiError(0, 'Acuse de comando no verificable')
        wallet = current if kind == 'deposit' else self.wallet(snapshot)
        self._check(snapshot)
        self.store.clear(self._scope(snapshot), pending['requestId'])
        return {'kind': kind, 'result': current, 'wallet': wallet}
    def resolve(self, expected, snapshot=None):
        snapshot = self._check(snapshot)
        pending = self._verified_pending(expected, snapshot)
        if not pending:
            raise PendingError('No hay pendiente que resolver')
        response = self._request('POST', '/wallet/commands/resolve', {'requestId': pending['requestId']}, snapshot=snapshot)
        if not isinstance(response, dict):
            raise ApiError(0, 'Resolución no verificable')
        if response.get('state') == 'completed' and not pending.get('quarantined'):
            return self._reconcile(pending, response.get('response'), snapshot)
        if exact(response, ['state']) and response['state'] == 'cancelled':
            wallet = self.wallet(snapshot)
            self._check(snapshot)
            self.store.clear(self._scope(snapshot), pending['requestId'])
            return {'cancelled': True, 'wallet': wallet}
        raise ApiError(0, 'Resolución no verificable; no se borrará el pendiente')

    def provision_machine(self, email, password, details=None):
        token, operator = self.authenticate(email, password)
        if operator['role'] not in ('ADMIN', 'MANAGER'):
            raise ApiError(403, 'Solo ADMIN/MANAGER pueden provisionar la máquina')
        details = details or {'serialNumber': MACHINE_SERIAL, 'name': MACHINE_NAME, 'section': MACHINE_SECTION, 'number': MACHINE_NUMBER}
        result = self._request('POST', '/machines/register', details, bearer=token)
        machine = result.get('machine') if isinstance(result, dict) else None
        if not isinstance(machine, dict) or machine.get('serialNumber') != details['serialNumber'] or not identifier(machine.get('id')) or not isinstance(result.get('machineToken'), str) or not result['machineToken']:
            raise ApiError(0, 'Credencial de máquina no verificable')
        with self.lock:
            self._machine = (result['machineToken'], machine['serialNumber'])
        return {key: machine.get(key) for key in ('id', 'serialNumber', 'name', 'section', 'number', 'isActive', 'lastPing')}
    def ping_machine(self):
        with self.lock:
            grant = self._machine
        if grant is None:
            return False
        try:
            result = self._request('POST', '/machines/' + quote(grant[1], safe='') + '/ping', {}, bearer=grant[0])
            if not isinstance(result, dict) or result.get('serialNumber') != grant[1]:
                raise ApiError(0, 'Heartbeat no verificable')
            return True
        except ApiError as error:
            if error.status in (401, 403):
                with self.lock:
                    if self._machine == grant:
                        self._machine = None
            raise

_default = None
_default_lock = threading.RLock()
def default_client():
    global _default
    with _default_lock:
        if _default is None:
            _default = CasinoClient()
        return _default

def login(identifier, password):
    return default_client().authenticate(identifier, password)
def get_menu():
    return default_client().menu()
def ping_machine():
    return default_client().ping_machine()
def register_machine():
    # Old callers cannot auto-bootstrap anonymously. Operator setup is explicit.
    return None
