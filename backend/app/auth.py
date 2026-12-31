import logging
import os
import secrets
import sqlite3
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import HTTPException, Request, status


DATABASE_PATH = Path(os.getenv(
    "AUTH_DATABASE_PATH",
    str(Path(__file__).parent / "data" / "auth.sqlite3"),
))
IS_PRODUCTION = os.getenv("APP_ENV", "development").casefold() == "production"
JWT_SECRET = os.getenv("JWT_SECRET_KEY")
if not JWT_SECRET:
    if IS_PRODUCTION:
        raise RuntimeError("JWT_SECRET_KEY must be configured in production.")
    JWT_SECRET = secrets.token_urlsafe(48)
    logging.getLogger(__name__).warning(
        "JWT_SECRET_KEY is unset; this development session key will change on restart."
    )
elif len(JWT_SECRET.encode("utf-8")) < 32:
    raise RuntimeError("JWT_SECRET_KEY must contain at least 32 bytes.")
COOKIE_NAME = "punarnirman_session"
COOKIE_SECURE = os.getenv(
    "AUTH_COOKIE_SECURE",
    "true" if IS_PRODUCTION else "false",
).casefold() == "true"
password_hasher = PasswordHasher()


def _connect():
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DATABASE_PATH, timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def initialize_auth_database():
    with closing(_connect()) as connection, connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY,
                full_name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE COLLATE NOCASE,
                phone_number TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL CHECK (role IN ('buyer', 'seller')),
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS auth_sessions (
                token_id TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at INTEGER NOT NULL,
                revoked INTEGER NOT NULL DEFAULT 0
            );
            """
        )


def public_user(row):
    return {
        "id": row["id"],
        "full_name": row["full_name"],
        "email": row["email"],
        "phone_number": row["phone_number"],
        "role": row["role"],
    }


def create_user(full_name, email, phone_number, password, role):
    normalized_email = email.strip().casefold()
    created_at = datetime.now(timezone.utc).isoformat()
    try:
        with closing(_connect()) as connection, connection:
            cursor = connection.execute(
                """
                INSERT INTO users (full_name, email, phone_number, password_hash, role, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    full_name.strip(),
                    normalized_email,
                    phone_number.strip(),
                    password_hasher.hash(password),
                    role,
                    created_at,
                ),
            )
            row = connection.execute("SELECT * FROM users WHERE id = ?", (cursor.lastrowid,)).fetchone()
            return public_user(row)
    except sqlite3.IntegrityError as error:
        if "users.email" in str(error).lower() or "unique" in str(error).lower():
            raise HTTPException(
                status_code=409,
                detail="You have already signed up with this email. Please log in.",
            ) from error
        raise


def authenticate_user(email, password, selected_role):
    with closing(_connect()) as connection:
        row = connection.execute(
            "SELECT * FROM users WHERE email = ? COLLATE NOCASE",
            (email.strip(),),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=401, detail="Invalid email, password, or account type.")
    try:
        password_hasher.verify(row["password_hash"], password)
    except (VerifyMismatchError, InvalidHashError, VerificationError):
        raise HTTPException(status_code=401, detail="Invalid email, password, or account type.") from None
    if row["role"] != selected_role:
        account_type = row["role"].capitalize()
        raise HTTPException(
            status_code=403,
            detail=f"This account is registered as a {account_type}. Please choose {account_type} to log in.",
        )
    return public_user(row)


def create_session(user, remember_me):
    duration = timedelta(days=30) if remember_me else timedelta(hours=8)
    expires_at = datetime.now(timezone.utc) + duration
    token_id = uuid4().hex
    token = jwt.encode(
        {
            "sub": str(user["id"]),
            "jti": token_id,
            "iat": datetime.now(timezone.utc),
            "exp": expires_at,
        },
        JWT_SECRET,
        algorithm="HS256",
    )
    with closing(_connect()) as connection, connection:
        connection.execute(
            "INSERT INTO auth_sessions (token_id, user_id, expires_at) VALUES (?, ?, ?)",
            (token_id, user["id"], int(expires_at.timestamp())),
        )
    return token, int(duration.total_seconds())


def _decode_token(token):
    try:
        claims = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
    except jwt.InvalidTokenError:
        return None
    token_id = claims.get("jti")
    user_id = claims.get("sub")
    if not token_id or not user_id:
        return None
    with closing(_connect()) as connection:
        row = connection.execute(
            """
            SELECT users.*, auth_sessions.revoked, auth_sessions.expires_at
            FROM auth_sessions
            JOIN users ON users.id = auth_sessions.user_id
            WHERE auth_sessions.token_id = ? AND users.id = ?
            """,
            (token_id, user_id),
        ).fetchone()
    if row is None or row["revoked"] or row["expires_at"] <= int(datetime.now(timezone.utc).timestamp()):
        return None
    return public_user(row), token_id


def current_user(request: Request):
    user = optional_current_user(request)
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Log in to continue.")
    return user


def optional_current_user(request: Request):
    token = request.cookies.get(COOKIE_NAME)
    decoded = _decode_token(token) if token else None
    if decoded is None:
        return None
    return decoded[0]


def revoke_session(token):
    decoded = _decode_token(token)
    if decoded is None:
        return
    with closing(_connect()) as connection, connection:
        connection.execute(
            "UPDATE auth_sessions SET revoked = 1 WHERE token_id = ?",
            (decoded[1],),
        )


def update_user_profile(user_id, full_name, phone_number):
    with closing(_connect()) as connection, connection:
        connection.execute(
            "UPDATE users SET full_name = ?, phone_number = ? WHERE id = ?",
            (full_name.strip(), phone_number.strip(), user_id),
        )
        row = connection.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Account not found.")
        return public_user(row)
