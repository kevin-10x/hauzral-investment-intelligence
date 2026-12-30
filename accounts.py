"""Per-account SQLite isolation with administrator-provisioned credentials."""
import os, sqlite3, hashlib, secrets, re
from contextvars import ContextVar
from pathlib import Path
from contextlib import contextmanager

identity = ContextVar('identity', default=None)

def registry():
    path = Path(os.environ.get('ACCOUNT_DIR', 'accounts'))
    path.mkdir(mode=0o700, parents=True, exist_ok=True)
    return sqlite3.connect(path / 'users.db')

def digest(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=16384, r=8, p=1).hex()

def add_user(username, password):
    if not re.fullmatch(r'[a-zA-Z0-9_-]{3,64}', username) or len(password)<12:
        raise ValueError('Use a 3-64 character username and password of at least 12 characters')
    salt=secrets.token_bytes(16)
    with registry() as c:
        c.execute('CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY, salt TEXT, digest TEXT, id TEXT UNIQUE)')
        c.execute('INSERT INTO users VALUES(?,?,?,?)',(username,salt.hex(),digest(password,salt),secrets.token_hex(16)))

def authenticate(username,password):
    if len(password)>1024: return None
    with registry() as c:
        c.execute('CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY, salt TEXT, digest TEXT, id TEXT UNIQUE)')
        row=c.execute('SELECT salt,digest,id FROM users WHERE name=?',(username,)).fetchone()
    salt=bytes.fromhex(row[0]) if row else bytes(16)
    result=digest(password,salt)
    return row[2] if row and secrets.compare_digest(result,row[1]) else None

def database_path(default):
    user=identity.get()
    return str(Path(os.environ.get('ACCOUNT_DIR','accounts')) / (user+'.db')) if user else default

if __name__=='__main__':
    import getpass,sys
    add_user(sys.argv[1],getpass.getpass('New password: '))
