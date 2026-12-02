"""Supabase email authentication using the project's publishable API key."""
import json
import os
from urllib import error, request

from fastapi import HTTPException


def enabled():
    return bool(os.getenv('SUPABASE_URL') and os.getenv('SUPABASE_PUBLISHABLE_KEY'))


def call(path, payload, *, token=None, method='POST'):
    url = os.environ['SUPABASE_URL'].rstrip('/')
    if not url.startswith('https://'):
        raise HTTPException(503, 'Supabase requires an HTTPS project URL.')
    headers = {'Content-Type': 'application/json', 'apikey': os.environ['SUPABASE_PUBLISHABLE_KEY']}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    req = request.Request(url + '/auth/v1/' + path, json.dumps(payload).encode(), headers, method=method)
    try:
        with request.urlopen(req, timeout=12) as response:
            return json.load(response)
    except error.HTTPError as exc:
        if exc.code == 429:
            raise HTTPException(429, 'Too many attempts. Please try again later.') from exc
        if exc.code >= 500:
            raise HTTPException(503, 'Email authentication is temporarily unavailable.') from exc
        raise HTTPException(400, 'Check your email, password or recovery link and try again.') from exc
    except (OSError, ValueError) as exc:
        raise HTTPException(503, 'Email authentication is temporarily unavailable.') from exc
