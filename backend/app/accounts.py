"""Opt-in local accounts with one-time recovery keys. No email delivery is implied."""
import hashlib
import hmac
import os
from pathlib import Path
import re
import secrets
import sqlite3
from datetime import date
from contextlib import contextmanager
from fastapi import HTTPException


def enabled():
    return os.environ.get('GENEVISTA_SELF_REGISTRATION', 'false').lower() == 'true'


@contextmanager
def database():
    path = Path(os.environ.get('GENEVISTA_ACCOUNTS_DB', Path(__file__).resolve().parents[2] / 'data/accounts/users.sqlite'))
    path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(path, timeout=10)
    try:
        con.execute('CREATE TABLE IF NOT EXISTS users (email TEXT PRIMARY KEY, password TEXT NOT NULL, recovery TEXT NOT NULL)')
        columns = {r[1] for r in con.execute('PRAGMA table_info(users)')}
        for field in ('name', 'dob', 'gender'):
            if field not in columns:
                con.execute(f"ALTER TABLE users ADD COLUMN {field} TEXT NOT NULL DEFAULT ''")
        with con:
            yield con
    finally:
        con.close()


def identity(value):
    value = value.strip().lower()
    if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', value) or len(value) > 128:
        raise HTTPException(422, 'Enter a valid email address.')
    return value


def password_hash(value):
    salt = secrets.token_bytes(16)
    return salt.hex() + ':' + hashlib.scrypt(value.encode(), salt=salt, n=16384, r=8, p=1).hex()


def verify(value, encoded):
    salt, digest = encoded.split(':')
    return hmac.compare_digest(hashlib.scrypt(value.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1).hex(), digest)


def register(email, password, name='', dob='', gender=''):
    email = identity(email)
    name = name.strip()
    if len(name) > 100:
        raise HTTPException(422, 'Name must be 100 characters or fewer.')
    if dob:
        try:
            birth = date.fromisoformat(dob)
        except ValueError:
            raise HTTPException(422, 'Enter a valid date of birth.')
        if birth > date.today() or birth.year < 1900:
            raise HTTPException(422, 'Date of birth must be between 1900 and today.')
    if gender not in ('', 'Woman', 'Man', 'Non-binary', 'Self-described', 'Prefer not to say'):
        raise HTTPException(422, 'Choose one of the available gender options.')
    if len(password) < 12:
        raise HTTPException(422, 'Use at least 12 characters for your password.')
    if email == os.environ.get('GENEVISTA_USERNAME', '').strip().lower():
        raise HTTPException(409, 'This account cannot be registered.')
    recovery = secrets.token_urlsafe(32)
    with database() as con:
        try:
            con.execute('INSERT INTO users (email,password,recovery,name,dob,gender) VALUES (?,?,?,?,?,?)', (email, password_hash(password), hashlib.sha256(recovery.encode()).hexdigest(), name, dob, gender))
        except sqlite3.IntegrityError:
            raise HTTPException(409, 'Unable to create this account. Try signing in or recovering access.')
    return {'username': email, 'recovery_code': recovery}


def credentials(email):
    with database() as con:
        row = con.execute('SELECT password FROM users WHERE email=?', (email.strip().lower(),)).fetchone()
    return row[0] if row else None


def reset(email, code, password):
    email = identity(email)
    if len(password) < 12:
        raise HTTPException(422, 'Use at least 12 characters for your password.')
    replacement = secrets.token_urlsafe(32)
    with database() as con:
        changed = con.execute('UPDATE users SET password=?,recovery=? WHERE email=? AND recovery=?',
            (password_hash(password), hashlib.sha256(replacement.encode()).hexdigest(), email, hashlib.sha256(code.strip().encode()).hexdigest())).rowcount
        if changed != 1:
            raise HTTPException(400, 'Email or recovery key is incorrect.')
    return {'username': email, 'recovery_code': replacement}
