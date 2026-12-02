"""Supabase email authentication using the project's publishable or anon key."""
import json
import os
from urllib import error, parse, request

from fastapi import HTTPException


def project_url():
    return os.getenv('SUPABASE_URL', '').strip().rstrip('/')


def api_key():
    for name in ('SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY'):
        value = os.getenv(name, '').strip()
        if value:
            return value
    return ''


def enabled():
    return bool(project_url() and api_key())


def _error_detail(exc):
    try:
        payload = json.loads(exc.read().decode('utf-8', 'replace'))
    except (OSError, ValueError):
        return '', ''
    if not isinstance(payload, dict):
        return '', ''
    code = str(payload.get('error_code') or payload.get('error') or '').lower()
    message = str(payload.get('error_description') or payload.get('msg') or payload.get('message') or '')
    return code, message


def _redirect_query(redirect_to):
    if not redirect_to:
        return ''
    url = redirect_to.strip()
    if not url.startswith('https://'):
        return ''
    return 'redirect_to=' + parse.quote(url, safe='')


def call(path, payload, *, token=None, method='POST', redirect_to=None):
    url = project_url()
    if not url.startswith('https://'):
        raise HTTPException(503, 'Supabase requires an HTTPS project URL.')
    key = api_key()
    if not key:
        raise HTTPException(503, 'Supabase API key is not configured.')
    headers = {'Content-Type': 'application/json', 'apikey': key}
    if token:
        headers['Authorization'] = 'Bearer ' + token.strip()
    query = _redirect_query(redirect_to)
    if query:
        path = f"{path}{'&' if '?' in path else '?'}{query}"
    req = request.Request(url + '/auth/v1/' + path, json.dumps(payload).encode(), headers, method=method)
    try:
        with request.urlopen(req, timeout=12) as response:
            raw = response.read().decode('utf-8', 'replace').strip()
            return json.loads(raw) if raw else {}
    except error.HTTPError as exc:
        code, msg = _error_detail(exc)
        lowered = msg.lower()
        if exc.code == 429 or code == 'over_email_send_rate_limit':
            raise HTTPException(429, 'Too many attempts. Please try again later.') from exc
        if exc.code >= 500:
            raise HTTPException(503, 'Email authentication is temporarily unavailable.') from exc
        if code == 'email_not_confirmed' or 'email not confirmed' in lowered:
            raise HTTPException(403, 'Confirm your email from the verification link before signing in.') from exc
        if code == 'user_already_exists' or 'already registered' in lowered:
            raise HTTPException(409, 'An account with this email already exists.') from exc
        if code in ('signup_disabled', 'email_provider_disabled') or 'signups not allowed' in lowered or 'email logins are disabled' in lowered:
            raise HTTPException(403, 'Email sign-up is disabled in Supabase Auth settings.') from exc
        if 'invalid api key' in lowered or 'no api key' in lowered:
            raise HTTPException(503, 'Supabase API key configuration is invalid.') from exc
        if code in ('invalid_credentials', 'invalid_grant') or 'invalid login credentials' in lowered:
            raise HTTPException(401, 'Invalid email or password.') from exc
        if code == 'weak_password' or 'password should be' in lowered:
            raise HTTPException(422, msg or 'Password does not meet Supabase password requirements.') from exc
        raise HTTPException(400, 'Check your email, password or recovery link and try again.') from exc
    except (OSError, ValueError) as exc:
        raise HTTPException(503, 'Email authentication is temporarily unavailable.') from exc
