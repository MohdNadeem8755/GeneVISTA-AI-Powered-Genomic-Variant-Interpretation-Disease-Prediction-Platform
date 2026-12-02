"""Single research-workspace account with expiring, server-side sessions."""
import hashlib
import hmac
import os
import secrets
import time
from collections import OrderedDict
from threading import Lock
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field
from . import accounts, supabase_auth

router = APIRouter(prefix='/api/auth')
_sessions = {}
_attempts = OrderedDict()
_lock = Lock()
COOKIE = 'genevista_session'
TTL = 8 * 60 * 60

def enabled():
    return os.environ.get('GENEVISTA_AUTH_ENABLED','false').lower() == 'true'

def session(request):
    token = request.cookies.get(COOKIE,'')
    key = hashlib.sha256(token.encode()).hexdigest()
    with _lock:
        record = _sessions.get(key)
        if record and record[1] > time.time(): return record[0]
        _sessions.pop(key,None)
    return None

class Credentials(BaseModel):
    username: str = Field(min_length=1,max_length=128)
    password: str = Field(min_length=1,max_length=256)

@router.get('/session')
def current(request: Request):
    return {'enabled':enabled(),'supabase':supabase_auth.enabled(),'registration_enabled':enabled() and (accounts.enabled() or supabase_auth.enabled()),'username':session(request) if enabled() else 'Local researcher'}

@router.post('/login')
def login(body: Credentials, request: Request, response: Response):
    if not enabled(): raise HTTPException(409,'Authentication is disabled in local mode.')
    expected = os.environ.get('GENEVISTA_PASSWORD_HASH','')
    username = os.environ.get('GENEVISTA_USERNAME','')
    if accounts.enabled():
        local_hash = accounts.credentials(body.username)
        if local_hash:
            expected, username = local_hash, body.username.strip().lower()
            body.username = username
    if (not expected or not username) and not supabase_auth.enabled():
        if not accounts.enabled(): raise HTTPException(503,'Workspace login has not been configured.')
        expected, username = '00'*16 + ':' + '00'*64, '__unknown_account__'
    address = request.client.host if request.client else 'unknown'
    now = time.time()
    with _lock:
        attempts = [t for t in _attempts.get(address,[]) if t > now-300]
        if len(attempts) >= 10: raise HTTPException(429,'Too many attempts. Try again in five minutes.')
        _attempts[address] = attempts + [now]
        _attempts.move_to_end(address)
        if len(_attempts)>10000: _attempts.popitem(last=False)
    if supabase_auth.enabled() and body.username != os.environ.get('GENEVISTA_USERNAME'):
        result = supabase_auth.call('token?grant_type=password', {'email': body.username, 'password': body.password})
        username = result['user']['email']
        if not result.get('access_token'):
            raise HTTPException(401, 'Sign-in failed.')
        return create_session(username, response, now, min(TTL, int(result['expires_in'])))
    try:
        salt, digest = expected.split(':')
        actual = hashlib.scrypt(body.password.encode(),salt=bytes.fromhex(salt),n=16384,r=8,p=1).hex()
        valid = hmac.compare_digest(actual,digest) & hmac.compare_digest(body.username.encode(),username.encode())
    except (ValueError,TypeError):
        raise HTTPException(503,'Workspace credentials are not configured correctly.')
    if not valid: raise HTTPException(401,'Invalid username or password.')
    return create_session(username, response, now, TTL)


def create_session(username, response, now, lifetime):
    token = secrets.token_urlsafe(32)
    with _lock:
        for key, value in list(_sessions.items()):
            if value[1] <= now: del _sessions[key]
        if len(_sessions)>=10000: raise HTTPException(503,'Session capacity reached.')
        _sessions[hashlib.sha256(token.encode()).hexdigest()] = (username,now+lifetime)
    response.set_cookie(COOKIE,token,max_age=lifetime,httponly=True,
        secure=os.environ.get('GENEVISTA_COOKIE_SECURE','true').lower()=='true',samesite='strict',path='/')
    return {'username':username}

@router.post('/logout')
def logout(request: Request, response: Response):
    with _lock:
        _sessions.pop(hashlib.sha256(request.cookies.get(COOKIE,'').encode()).hexdigest(),None)
    response.delete_cookie(COOKIE,path='/')
    return {'status':'signed_out'}


class Recovery(Credentials):
    recovery_code: str = Field(min_length=1, max_length=8192)


class Registration(Credentials):
    name: str = Field(default='', max_length=100)
    dob: str = Field(default='', max_length=10)
    gender: str = Field(default='', max_length=30)


def account_limit(request):
    if not enabled() or not (accounts.enabled() or supabase_auth.enabled()):
        raise HTTPException(403, 'Self-service accounts are not enabled on this workspace.')
    address = 'accounts:' + (request.client.host if request.client else 'unknown')
    now = time.time()
    with _lock:
        attempts = [t for t in _attempts.get(address, []) if t > now-300]
        if len(attempts) >= 10:
            raise HTTPException(429, 'Too many attempts. Try again in five minutes.')
        _attempts[address] = attempts + [now]
        _attempts.move_to_end(address)
        if len(_attempts) > 10000: _attempts.popitem(last=False)


@router.post('/register')
def register(body: Registration, request: Request):
    account_limit(request)
    if supabase_auth.enabled():
        supabase_auth.call('signup', {'email': body.username, 'password': body.password,
                           'data': {'name': body.name, 'dob': body.dob, 'gender': body.gender}})
        return {'message': 'Check your email for confirmation, then sign in.'}
    return accounts.register(body.username, body.password, body.name, body.dob, body.gender)


@router.post('/reset-password')
def reset_password(body: Recovery, request: Request):
    account_limit(request)
    if supabase_auth.enabled():
        supabase_auth.call('user', {'password': body.password}, method='PUT', token=body.recovery_code)
        return {'message': 'Password updated. Sign in with your new password.'}
    result = accounts.reset(body.username, body.recovery_code, body.password)
    with _lock:
        for key, value in list(_sessions.items()):
            if value[0] == result['username']: del _sessions[key]
    return result


class RecoveryEmail(BaseModel):
    username: str = Field(min_length=1, max_length=128)


@router.post('/recovery-email')
def recovery_email(body: RecoveryEmail, request: Request):
    account_limit(request)
    if not supabase_auth.enabled():
        raise HTTPException(404, 'Email recovery is unavailable.')
    supabase_auth.call('recover', {'email': body.username})
    return {'message': 'If an account exists, check your email for the reset link.'}
