"""Local kiosk configuration; never infer transport safety from an HTTP response."""
import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).with_name('.env'), override=False)
API_URL = os.getenv('CASINO_API_URL')  # no invented production host or HTTP fallback
ENVIRONMENT = os.getenv('CASINO_ENV', 'production')
MACHINE_SERIAL = os.getenv('MACHINE_SERIAL', 'KIOSK-001')
MACHINE_NAME = os.getenv('MACHINE_NAME', 'Maquina 1')
MACHINE_SECTION = os.getenv('MACHINE_SECTION', 'General')
# Validate registration input in the authenticated API, not at module import.
try:
    MACHINE_NUMBER = int(os.getenv('MACHINE_NUMBER', '1'))
except ValueError:
    MACHINE_NUMBER = 0
DATA_DIR = Path(os.getenv('LOCALAPPDATA') or (Path.home() / '.local' / 'share')) / 'HappyCasinoKiosk'
