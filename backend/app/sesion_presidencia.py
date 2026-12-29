import hashlib
import os
import secrets
import time

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from pydantic import BaseModel, SecretStr

from .auth import JWT_EXPIRE_MINUTES

FIRMA = os.getenv('JWT_SECRET') or secrets.token_urlsafe(48)
SALT = bytes.fromhex('7c0c670af55ce0d1754679bf7ddd3199')
HASH_LOGIN = bytes.fromhex('8d5c828ea7fb4eab3582538c9ba9382f43d1b69e78fe4fc181e42cb77f89dc32')


class LoginPresidencia(BaseModel):
    password: SecretStr


def iniciar_sesion(body: LoginPresidencia):
    password = body.password.get_secret_value().encode()
    configurada = os.getenv('ROLE_PASSWORD_PRESIDENCIA') or os.getenv('VITE_ROLE_PASSWORD_PRESIDENCIA')
    if configurada:
        valida = secrets.compare_digest(password, configurada.encode())
    else:
        calculado = hashlib.pbkdf2_hmac('sha256', password, SALT, 600000)
        valida = secrets.compare_digest(calculado, HASH_LOGIN)
    if not valida:
        raise HTTPException(401, 'Clave incorrecta.')
    exp = int(time.time()) + JWT_EXPIRE_MINUTES * 60
    token = jwt.encode({'sub': 'presidencia', 'exp': exp}, FIRMA, algorithm='HS256')
    return {'token': token, 'exp': exp}


def exigir_presidencia(auth: HTTPAuthorizationCredentials = Depends(HTTPBearer())):
    try:
        datos = jwt.decode(auth.credentials, FIRMA, algorithms=['HS256'], options={'require_exp': True})
    except JWTError:
        raise HTTPException(401, 'Volver a iniciar sesi\u00f3n.')
    if datos.get('sub') != 'presidencia':
        raise HTTPException(403, 'Solo Presidencia puede editar metas.')
