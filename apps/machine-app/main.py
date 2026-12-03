import copy
import json
import os
import sys
from PyQt6.QtWidgets import (
    QApplication, QMainWindow, QWidget, QVBoxLayout, QHBoxLayout, QLabel,
    QPushButton, QLineEdit, QStackedWidget, QTabWidget, QDoubleSpinBox,
    QSpinBox, QComboBox, QListWidget, QDialog, QFormLayout,
)
from PyQt6.QtCore import Qt, QTimer, pyqtSignal
from config import MACHINE_NAME, MACHINE_SECTION, MACHINE_NUMBER
from api_client import CasinoClient, ApiError, login
from pending import amount, identifier
from qt_workers import AsyncJobs

STYLESHEET = """
QWidget { background: #09090f; color: #f4f0e8; font-family: 'Segoe UI'; font-size: 16px; }
QLabel#title { color: #e2c570; font-size: 30px; font-weight: 700; }
QPushButton { background: #d4af37; color: #101014; border: 1px solid #e2c570; border-radius: 8px; padding: 12px 20px; font-weight: 600; }
QPushButton:disabled { background: #303039; color: #9a9aa5; border-color: #44444c; }
QLineEdit, QComboBox, QSpinBox, QDoubleSpinBox { background: #1c1c26; color: #fff; padding: 10px; border: 1px solid #555565; border-radius: 6px; }
QTabBar::tab { padding: 14px 24px; background: #20202b; }
QTabBar::tab:selected { background: #55461f; color: #ffe9a3; }
QListWidget { background: #14141c; padding: 8px; border: 1px solid #41414f; }
"""

def label(text='', title=False):
    widget = QLabel(text)
    widget.setTextFormat(Qt.TextFormat.PlainText)
    widget.setWordWrap(True)
    if title:
        widget.setObjectName('title')
    return widget


def button(text, callback, name=None):
    widget = QPushButton(text)
    if name:
        widget.setObjectName(name)
    widget.clicked.connect(callback)
    return widget


def money_input(maximum, minimum=1):
    widget = QDoubleSpinBox()
    widget.setDecimals(2)
    widget.setRange(minimum, maximum)
    widget.setValue(minimum)
    widget.setSuffix(' créditos')
    return widget


class LoginScreen(QWidget):
    login_success = pyqtSignal(str, dict)
    login_failed = pyqtSignal(str)

    def __init__(self, authenticate=None):
        super().__init__()
        self.authenticate = authenticate or login
        self.jobs = AsyncJobs(self)
        self.busy, self.generation = False, 0
        layout = QVBoxLayout(self)
        layout.setAlignment(Qt.AlignmentFlag.AlignCenter)
        layout.setSpacing(18)
        layout.addWidget(label('Happy Casino · Kiosco', True))
        layout.addWidget(label(f'Máquina {MACHINE_NUMBER} · {MACHINE_SECTION}\nSolo créditos de demostración, sin dinero real.'))
        self.username_input = QLineEdit()
        self.username_input.setPlaceholderText('Apodo')
        self.password_input = QLineEdit()
        self.password_input.setPlaceholderText('Contraseña')
        self.password_input.setEchoMode(QLineEdit.EchoMode.Password)
        self.login_btn = button('Iniciar sesión CLIENT', self.do_login)
        self.error_label = label()
        for widget in (self.username_input, self.password_input, self.login_btn, self.error_label):
            layout.addWidget(widget)
        self.password_input.returnPressed.connect(self.do_login)

    def cancel_login(self):
        self.generation += 1
        self.jobs.cancel_all()
        self.busy = False
        self.login_btn.setEnabled(True)
        self.username_input.clear()
        self.password_input.clear()

    def do_login(self):
        if self.busy:
            return
        username, password = self.username_input.text().strip(), self.password_input.text()
        self.password_input.clear()
        self.busy = True
        self.login_btn.setEnabled(False)
        self.generation += 1
        generation = self.generation
        def completed(value, error):
            if generation != self.generation:
                return
            self.busy = False
            self.login_btn.setEnabled(True)
            if error is not None:
                self.login_failed.emit('No se pudo iniciar sesión; comprueba canal seguro, conexión y credenciales')
            elif isinstance(value, tuple) and len(value) == 2 and value[0] and isinstance(value[1], dict):
                self.login_success.emit(value[0], value[1])
            else:
                self.login_failed.emit('Identidad de sesión no verificable')
        self.jobs.submit(lambda: self.authenticate(username, password), completed)

    def closeEvent(self, event):
        self.cancel_login()
        super().closeEvent(event)


class MainWindow(QMainWindow):
    def __init__(self, api=None):
        super().__init__()
        self.setWindowTitle(f'Happy Casino — {MACHINE_NAME}')
        self.resize(1180, 840)
        self.setStyleSheet(STYLESHEET)
        self.jobs = AsyncJobs(self)
        self.machine_jobs = AsyncJobs(self)
        self.busy = self.refresh_busy = self.ping_busy = self.ready = self._closing = False
        self.pending_command, self.user = None, None
        self.catalog = {'games': [], 'menu': [], 'tables': []}
        configuration_error = ''
        self.api = api
        if self.api is None:
            try:
                self.api = CasinoClient()
            except ApiError as error:
                configuration_error = str(error)
        root = QWidget()
        layout = QVBoxLayout(root)
        self.machine_status = label('Telemetría sin comprobación reciente; requiere operador si no fue provisionada. Sin bootstrap público.')
        self.operator_button = button('Configurar telemetría · operador', self.operator_setup)
        layout.addWidget(self.machine_status)
        layout.addWidget(self.operator_button)
        self.stack = QStackedWidget()
        self.login_screen = LoginScreen(self._authenticate)
        self.login_screen.login_success.connect(self.on_login_success)
        self.login_screen.login_failed.connect(self.on_login_failed)
        self.stack.addWidget(self.login_screen)
        self.main_screen = QWidget()
        body = QVBoxLayout(self.main_screen)
        self.main_screen.balance_label = label('Saldo sin actualizar', True)
        header = QHBoxLayout()
        header.addWidget(self.main_screen.balance_label)
        header.addStretch()
        header.addWidget(button('Actualizar', self.refresh))
        header.addWidget(button('Cerrar sesión', self.on_logout))
        body.addLayout(header)
        body.addWidget(label('Solo créditos de demostración, sin dinero real. Resultados y pagos decididos por el servidor.'))
        self.status = label('Esperando sesión')
        body.addWidget(self.status)
        self.pending_label = label()
        body.addWidget(self.pending_label)
        recovery = QHBoxLayout()
        self.recover_button = button('Recuperar exactamente el pendiente', lambda: self.mutate(recovery='recover'))
        self.resolve_button = button('Resolver sin nueva ejecución', lambda: self.mutate(recovery='resolve'))
        recovery.addWidget(self.recover_button)
        recovery.addWidget(self.resolve_button)
        body.addLayout(recovery)
        self.tabs = QTabWidget()
        self.routes, self.amounts, self.play_buttons = {}, {}, {}
        for kind, title, maximum in [('slots', 'Tragaperras', 100), ('roulette', 'Ruleta', 500)]:
            panel = QWidget()
            form = QVBoxLayout(panel)
            form.addWidget(label(title, True))
            form.addWidget(label('Una apuesta se reserva en disco antes de enviarse. No se reenvía automáticamente.'))
            self.amounts[kind] = money_input(maximum)
            form.addWidget(self.amounts[kind])
            if kind == 'roulette':
                self.color = QComboBox()
                self.color.addItem('Rojo', 'red')
                self.color.addItem('Negro', 'black')
                form.addWidget(self.color)
            self.play_buttons[kind] = button('Girar' if kind == 'slots' else 'Apostar', lambda _checked=False, game=kind: self.play(game), 'play-' + kind)
            form.addWidget(self.play_buttons[kind])
            form.addStretch()
            self.routes[kind] = self.tabs.addTab(panel, title)
        bar = QWidget()
        form = QVBoxLayout(bar)
        form.addWidget(label('Bar y estado de pedidos', True))
        self.products, self.tables, self.quantity = QComboBox(), QComboBox(), QSpinBox()
        self.quantity.setRange(1, 99)
        for text, widget in [('Bebida (precio informativo; total definitivo del servidor)', self.products), ('Cantidad', self.quantity), ('Mesa de entrega', self.tables)]:
            form.addWidget(label(text))
            form.addWidget(widget)
        self.order_button = button('Pedir bebida seleccionada', self.place_order, 'place-order')
        form.addWidget(self.order_button)
        form.addWidget(label('Seguimiento mediante polling autenticado cada 3 segundos; no se reciben broadcasts.'))
        self.orders_list = QListWidget()
        self.orders_list.setObjectName('my-orders')
        form.addWidget(self.orders_list)
        self.routes['bar'] = self.tabs.addTab(bar, 'Bar')
        deposit = QWidget()
        form = QVBoxLayout(deposit)
        form.addWidget(label('Recarga de prueba', True))
        self.policy_label = label('Recarga deshabilitada: política de desarrollo no confirmada.')
        form.addWidget(self.policy_label)
        self.deposit_amount = money_input(100000, .01)
        self.deposit_amount.setValue(100)
        form.addWidget(self.deposit_amount)
        self.deposit_button = button('Recargar créditos demo', lambda: self.mutate('deposit', {'amount': self.deposit_amount.value()}), 'demo-deposit')
        form.addWidget(self.deposit_button)
        form.addStretch()
        self.routes['deposit'] = self.tabs.addTab(deposit, 'Recarga demo')
        body.addWidget(self.tabs)
        self.result_label = label()
        body.addWidget(self.result_label)
        self.stack.addWidget(self.main_screen)
        layout.addWidget(self.stack)
        self.setCentralWidget(root)
        self.login_screen.error_label.setText(configuration_error)
        self.login_screen.login_btn.setEnabled(self.api is not None)
        self.operator_button.setEnabled(self.api is not None)
        self.poll_timer = QTimer(self)
        self.poll_timer.setInterval(3000)
        self.poll_timer.timeout.connect(self.refresh)
        self.heartbeat_timer = QTimer(self)
        self.heartbeat_timer.setInterval(10000)
        self.heartbeat_timer.timeout.connect(self.heartbeat)
        self.heartbeat_timer.start()
        self.update_controls()

    def _authenticate(self, email, password):
        if self.api is None:
            raise ApiError(0, 'Configura CASINO_API_URL HTTPS y reinicia el kiosco')
        return self.api.authenticate(email, password)

    def on_login_success(self, token, user):
        try:
            self.api.begin_session(token, user)
        except (ApiError, AttributeError) as error:
            self.on_login_failed(str(error))
            return
        self.user = {'id': user['id'], 'username': user['username']}
        self.ready = False
        self.main_screen.balance_label.setText('Saldo sin actualizar')
        self.stack.setCurrentWidget(self.main_screen)
        self.operator_button.hide()
        self.poll_timer.start()
        self.refresh()

    def on_login_failed(self, message):
        self.login_screen.error_label.setText(message)

    def on_logout(self, reason=''):
        # clicked(bool) is not a user-visible error message.
        reason = reason if isinstance(reason, str) else ''
        self.poll_timer.stop()
        self.jobs.cancel_all()
        self.login_screen.cancel_login()
        if self.api is not None:
            self.api.logout()
        self.busy = self.refresh_busy = self.ready = False
        self.pending_command, self.user = None, None
        self.catalog = {'games': [], 'menu': [], 'tables': []}
        self.products.clear(); self.tables.clear(); self.orders_list.clear()
        self.result_label.clear(); self.pending_label.clear()
        self.main_screen.balance_label.setText('Saldo sin actualizar')
        self.login_screen.error_label.setText(reason)
        self.stack.setCurrentWidget(self.login_screen)
        self.operator_button.show()
        self.update_controls()

    def on_navigate(self, route):
        if route in self.routes:
            self.tabs.setCurrentIndex(self.routes[route])

    def refresh(self):
        if self._closing or self.api is None or self.busy or self.refresh_busy:
            return
        snapshot = self.api.capture_session()
        if snapshot is None:
            return
        self.refresh_busy = True
        self.update_controls()
        def work():
            pending = self.api.pending(snapshot)
            wallet = self.api.wallet(snapshot)
            policy = self.api.policy(snapshot)
            games = self.api.games(snapshot)
            menu, tables = self.api.menu(snapshot), self.api.tables(snapshot)
            orders = self.api.orders(snapshot)
            if not all(isinstance(v, list) for v in (games, menu, tables, orders)):
                raise ApiError(0, 'Catálogo o pedidos del servidor no verificables')
            return {'pending': pending, 'wallet': wallet, 'policy': policy, 'games': games, 'menu': menu, 'tables': tables, 'orders': orders}
        def completed(value, error):
            if self._closing or not self.api.current(snapshot):
                return
            self.refresh_busy = False
            if error:
                self.ready = False
                self.main_screen.balance_label.setText('Saldo sin actualizar')
                self.status.setText(str(error))
                if getattr(error, 'status', None) == 401:
                    self.on_logout(str(error))
                    return
            else:
                self.pending_command = value['pending']
                self.catalog = {key: value[key] for key in ('games', 'menu', 'tables')}
                self.main_screen.balance_label.setText(f"{value['wallet']['balance']:.2f} créditos demo")
                self.render_catalog()
                self.orders_list.clear()
                for order in value['orders']:
                    items = ', '.join(f"{item['quantity']}× {item['product']['name']}" for item in order['items'])
                    self.orders_list.addItem(f"Mesa {order['table']['number']} · {order['status']} · {order['total']:.2f} créditos · {items}")
                self.ready = True
                self.status.setText('Estado actualizado del servidor · polling autenticado')
            self.update_controls()
        self.jobs.submit(work, completed)

    def render_catalog(self):
        product, table = self.products.currentData(), self.tables.currentData()
        self.products.clear(); self.tables.clear()
        for item in self.catalog['menu']:
            if isinstance(item, dict) and identifier(item.get('id')) and isinstance(item.get('name'), str) and amount(item.get('price')) and type(item.get('stock')) is int and item['stock'] > 0:
                self.products.addItem(f"{item['name']} · {item['price']:.2f} créditos · stock {item['stock']}", item['id'])
        for item in self.catalog['tables']:
            if isinstance(item, dict) and identifier(item.get('id')) and type(item.get('number')) is int:
                self.tables.addItem(f"Mesa {item['number']}", item['id'])
        for combo, previous in [(self.products, product), (self.tables, table)]:
            index = combo.findData(previous)
            if index >= 0:
                combo.setCurrentIndex(index)
        for game in self.catalog['games']:
            if isinstance(game, dict) and game.get('id') in self.amounts and amount(game.get('minBet'), 1) and amount(game.get('maxBet'), 1) and game['minBet'] <= game['maxBet']:
                control = self.amounts[game['id']]
                control.setRange(game['minBet'], min(game['maxBet'], 100 if game['id'] == 'slots' else 500))

    def update_controls(self):
        active = self.api is not None and self.api.capture_session() is not None
        available = active and self.ready and not self.busy and not self.refresh_busy
        pending = self.pending_command
        allowed = available and pending is None
        games = {g.get('id') for g in self.catalog['games'] if isinstance(g, dict)}
        for kind, widget in self.play_buttons.items():
            widget.setEnabled(allowed and kind in games)
            self.amounts[kind].setEnabled(allowed)
        for widget in (self.color, self.products, self.tables, self.quantity, self.deposit_amount):
            widget.setEnabled(allowed)
        self.order_button.setEnabled(allowed and self.products.count() > 0 and self.tables.count() > 0)
        demo = bool(active and self.api.can_deposit())
        self.deposit_button.setEnabled(allowed and demo)
        self.policy_label.setText('Recarga demo habilitada solo para desarrollo explícito, sin dinero real.' if demo and self.ready else 'Recarga deshabilitada: requiere desarrollo local explícito y política del servidor confirmada; nunca dinero real.')
        self.recover_button.setEnabled(available and pending is not None and not pending.get('quarantined') and (pending.get('kind') != 'deposit' or demo))
        self.resolve_button.setEnabled(available and pending is not None)
        self.pending_label.setText('Pendiente durable: ' + json.dumps(pending, ensure_ascii=False) + '\nRecuperar usa exactamente este ID y parámetros; Resolver recupera lo ejecutado o cancela atómicamente lo no ejecutado.' if pending else '')
        if pending and not pending.get('quarantined'):
            if pending['kind'] in self.amounts:
                self.amounts[pending['kind']].setValue(pending['payload']['amount'])
                if pending['kind'] == 'roulette':
                    self.color.setCurrentIndex(self.color.findData(pending['payload']['color']))
            elif pending['kind'] == 'deposit':
                self.deposit_amount.setValue(pending['payload']['amount'])

    def play(self, kind):
        payload = {'amount': self.amounts[kind].value()}
        if kind == 'roulette':
            payload['color'] = self.color.currentData()
        self.mutate(kind, payload)

    def place_order(self):
        self.mutate('order', {'tableId': self.tables.currentData(), 'items': [{'productId': self.products.currentData(), 'quantity': self.quantity.value()}]})

    def mutate(self, kind=None, payload=None, recovery=None):
        if self.api is None or not self.ready or self.busy or self.refresh_busy:
            return
        snapshot = self.api.capture_session()
        if snapshot is None or (not recovery and self.pending_command is not None) or (recovery and self.pending_command is None):
            return
        expected = copy.deepcopy(self.pending_command) if recovery else None
        self.busy = True  # synchronous reservation against double clicks
        self.update_controls()
        self.status.setText('Procesando comando; su identidad se conserva si se interrumpe la conexión…')
        def work():
            if recovery == 'recover':
                return self.api.recover(expected, snapshot)
            if recovery == 'resolve':
                return self.api.resolve(expected, snapshot)
            return self.api.execute(kind, payload, snapshot)
        def completed(value, error):
            if self._closing or not self.api.current(snapshot):
                return
            self.busy = False
            self.ready = False
            if error:
                self.status.setText(str(error))
                self.result_label.setText('No confirmado: conserva el pendiente; no envíes otra operación hasta recuperarlo/resolverlo.\n' + str(error))
                if getattr(error, 'status', None) == 401:
                    self.on_logout(str(error))
                    return
            else:
                self.main_screen.balance_label.setText(f"{value['wallet']['balance']:.2f} créditos demo")
                if value.get('cancelled'):
                    text = 'Comando cancelado atómicamente; no se ejecutará un envío tardío.'
                elif value['kind'] in ('slots', 'roulette'):
                    result = value['result']
                    outcome = ' | '.join(result['result']['reels']) if value['kind'] == 'slots' else f"{result['result']['number']} · {result['result']['color']}"
                    text = f"Resultado servidor: {outcome} · Apuesta {result['amount']:.2f} · Pago {result['payout']:.2f} créditos · Ronda {result['roundId']}"
                elif value['kind'] == 'order':
                    text = f"Pedido {value['result']['id']} · {value['result']['status']} · {value['result']['total']:.2f} créditos demo"
                else:
                    text = 'Recarga demo confirmada y saldo actual conciliado con el servidor.'
                self.result_label.setText(text)
            self.refresh()
        self.jobs.submit(work, completed)

    def heartbeat(self):
        if self._closing or self.api is None or self.ping_busy:
            return
        self.ping_busy = True
        def completed(value, error):
            if self._closing:
                return
            self.ping_busy = False
            self.machine_status.setText('Telemetría autenticada actualizada.' if value and not error else 'Telemetría no disponible: requiere operador si expiró la credencial; no afecta la identidad del cliente.')
        self.machine_jobs.submit(self.api.ping_machine, completed)

    def operator_setup(self):
        if self.api is None:
            return
        dialog = QDialog(self)
        dialog.setWindowTitle('Provisionar telemetría · ADMIN/MANAGER')
        form = QFormLayout(dialog)
        email, password = QLineEdit(), QLineEdit()
        password.setEchoMode(QLineEdit.EchoMode.Password)
        status = label('Credenciales solo en memoria durante la solicitud. El permiso resultante sirve únicamente para heartbeat de este serial y expira en una hora.')
        submit = QPushButton('Provisionar como operador')
        form.addRow(status); form.addRow('Email', email); form.addRow('Contraseña', password); form.addRow(submit)
        jobs = AsyncJobs(dialog)
        def provision():
            if not submit.isEnabled():
                return
            address, secret = email.text().strip(), password.text()
            password.clear(); submit.setEnabled(False)
            def completed(value, error):
                submit.setEnabled(True)
                status.setText(str(error) if error else 'Máquina provisionada; no se conserva la sesión del operador.')
                if not error:
                    self.heartbeat()
            jobs.submit(lambda: self.api.provision_machine(address, secret), completed)
        submit.clicked.connect(provision)
        dialog.finished.connect(lambda _code: jobs.cancel_all())
        dialog.finished.connect(lambda _code: password.clear())
        dialog.setAttribute(Qt.WidgetAttribute.WA_DeleteOnClose)
        dialog.open()

    def closeEvent(self, event):
        self._closing = True
        self.poll_timer.stop(); self.heartbeat_timer.stop()
        self.jobs.cancel_all(); self.machine_jobs.cancel_all()
        self.login_screen.cancel_login()
        if self.api is not None:
            self.api.logout()
        super().closeEvent(event)


if __name__ == '__main__':
    app = QApplication(sys.argv)
    window = MainWindow()
    if os.getenv('CASINO_WINDOWED') == '1':
        window.show()
    else:
        window.showFullScreen()
    sys.exit(app.exec())
