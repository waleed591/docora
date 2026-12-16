import hashlib
import secrets
import sqlite3
import threading
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  verified_at INTEGER
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS usage_events (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS usage_lookup ON usage_events(user_id, kind, at);
CREATE TABLE IF NOT EXISTS auth_events (
  kind TEXT NOT NULL,
  key TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_lookup ON auth_events(kind, key, at);
CREATE TABLE IF NOT EXISTS email_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
"""

MAX_SESSIONS_PER_USER = 10
KEEP_EVENTS_SECONDS = 2 * 86400


def hash_token(token: str) -> str:
    """Only this hash is stored, so a copy of the database can't be used to sign in or reset a password."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def db_path(settings: Any) -> Path:
    configured = str(getattr(settings, "accounts_db_path", "") or "").strip()
    if configured:
        return Path(configured)
    return Path(str(getattr(settings, "data_dir", "./data"))) / "accounts" / "accounts.sqlite3"


class EmailTaken(Exception):
    pass


def _user(row) -> dict | None:
    if not row:
        return None
    return {"id": row[0], "email": row[1], "password_hash": row[2], "verified": row[3] is not None}


class Store:
    """Accounts, sessions and usage, in one SQLite file. Fine for one server; Postgres can replace it later."""

    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        connection = sqlite3.connect(path, timeout=15)
        try:
            connection.execute("PRAGMA journal_mode=WAL")
            connection.executescript(SCHEMA)
            columns = [row[1] for row in connection.execute("PRAGMA table_info(users)")]
            if "verified_at" not in columns:  # a database made before email verification existed
                connection.execute("ALTER TABLE users ADD COLUMN verified_at INTEGER")
            connection.commit()
        finally:
            connection.close()

    @contextmanager
    def _tx(self) -> Iterator[sqlite3.Connection]:
        connection = sqlite3.connect(self.path, timeout=15, isolation_level=None)
        try:
            connection.execute("PRAGMA foreign_keys=ON")
            connection.execute("BEGIN IMMEDIATE")
            try:
                yield connection
            except BaseException:
                connection.execute("ROLLBACK")
                raise
            else:
                connection.execute("COMMIT")
        finally:
            connection.close()

    # ---- users

    def create_user(self, email: str, password_hash: str) -> int:
        try:
            with self._tx() as db:
                cursor = db.execute(
                    "INSERT INTO users (email, password_hash, created_at) VALUES (?, ?, ?)",
                    (email, password_hash, int(time.time())),
                )
                return int(cursor.lastrowid)
        except sqlite3.IntegrityError as exc:
            raise EmailTaken from exc

    def user_by_email(self, email: str) -> dict | None:
        with self._tx() as db:
            row = db.execute("SELECT id, email, password_hash, verified_at FROM users WHERE email = ?", (email,)).fetchone()
        return _user(row)

    def user_by_id(self, user_id: int) -> dict | None:
        with self._tx() as db:
            row = db.execute("SELECT id, email, password_hash, verified_at FROM users WHERE id = ?", (user_id,)).fetchone()
        return _user(row)

    def set_password(self, user_id: int, password_hash: str) -> None:
        with self._tx() as db:
            db.execute("UPDATE users SET password_hash = ? WHERE id = ?", (password_hash, user_id))

    def mark_verified(self, user_id: int) -> None:
        with self._tx() as db:
            db.execute("UPDATE users SET verified_at = ? WHERE id = ? AND verified_at IS NULL", (int(time.time()), user_id))

    def delete_user(self, user_id: int) -> None:
        with self._tx() as db:
            db.execute("DELETE FROM users WHERE id = ?", (user_id,))

    # ---- sessions

    def create_session(self, user_id: int, seconds: int) -> tuple[str, str]:
        """Starts a session. Returns (token for the cookie, CSRF token)."""
        token, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(24)
        now = int(time.time())
        with self._tx() as db:
            db.execute("DELETE FROM sessions WHERE expires_at <= ?", (now,))
            db.execute(
                "DELETE FROM sessions WHERE user_id = ? AND token_hash NOT IN "
                "(SELECT token_hash FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT ?)",
                (user_id, user_id, MAX_SESSIONS_PER_USER - 1),
            )
            db.execute(
                "INSERT INTO sessions (token_hash, user_id, csrf, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
                (hash_token(token), user_id, csrf, now, now + seconds),
            )
        return token, csrf

    def session(self, token_hash: str) -> dict | None:
        now = int(time.time())
        with self._tx() as db:
            row = db.execute(
                "SELECT s.user_id, s.csrf, s.expires_at, u.email, u.verified_at FROM sessions s "
                "JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?",
                (token_hash,),
            ).fetchone()
            if row is None:
                return None
            if row[2] <= now:
                db.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))
                return None
        return {"user_id": row[0], "csrf": row[1], "email": row[3], "verified": row[4] is not None}

    def delete_session(self, token_hash: str) -> None:
        with self._tx() as db:
            db.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))

    def delete_user_sessions(self, user_id: int) -> None:
        with self._tx() as db:
            db.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))

    # ---- links sent by email

    def create_email_token(self, user_id: int, kind: str, seconds: int) -> str:
        """A single-use token. Making a new one replaces the person's earlier token of the same kind."""
        token = secrets.token_urlsafe(32)
        now = int(time.time())
        with self._tx() as db:
            db.execute("DELETE FROM email_tokens WHERE expires_at <= ?", (now,))
            db.execute("DELETE FROM email_tokens WHERE user_id = ? AND kind = ?", (user_id, kind))
            db.execute(
                "INSERT INTO email_tokens (token_hash, user_id, kind, expires_at) VALUES (?, ?, ?, ?)",
                (hash_token(token), user_id, kind, now + seconds),
            )
        return token

    def peek_email_token(self, token: str, kind: str) -> int | None:
        """Whose token this is, without using it up."""
        with self._tx() as db:
            row = db.execute(
                "SELECT user_id, expires_at FROM email_tokens WHERE token_hash = ? AND kind = ?", (hash_token(token), kind)
            ).fetchone()
        return row[0] if row and row[1] > int(time.time()) else None

    def use_email_token(self, token: str, kind: str) -> int | None:
        """Uses the token up. Returns whose it was, or None if it is unknown, used or expired."""
        digest = hash_token(token)
        now = int(time.time())
        with self._tx() as db:
            row = db.execute("SELECT user_id, expires_at FROM email_tokens WHERE token_hash = ? AND kind = ?", (digest, kind)).fetchone()
            if row is None:
                return None
            db.execute("DELETE FROM email_tokens WHERE token_hash = ?", (digest,))
        return row[0] if row[1] > now else None

    # ---- usage allowances

    def reserve(self, user_id: int, kind: str, limits: list[tuple[int, int]]) -> int | None:
        """Uses one allowance. limits are (window in seconds, maximum). Returns the window that is full, or None after recording."""
        now = int(time.time())
        with self._tx() as db:
            for window, maximum in limits:
                (count,) = db.execute(
                    "SELECT COUNT(*) FROM usage_events WHERE user_id = ? AND kind = ? AND at > ?",
                    (user_id, kind, now - window),
                ).fetchone()
                if count >= maximum:
                    return window
            db.execute("INSERT INTO usage_events (user_id, kind, at) VALUES (?, ?, ?)", (user_id, kind, now))
            db.execute("DELETE FROM usage_events WHERE at < ?", (now - KEEP_EVENTS_SECONDS,))
        return None

    def usage_count(self, user_id: int, kind: str, window: int) -> int:
        with self._tx() as db:
            (count,) = db.execute(
                "SELECT COUNT(*) FROM usage_events WHERE user_id = ? AND kind = ? AND at > ?",
                (user_id, kind, int(time.time()) - window),
            ).fetchone()
        return int(count)

    # ---- sign-in, registration and email attempts

    def record_auth(self, kind: str, key: str) -> None:
        now = int(time.time())
        with self._tx() as db:
            db.execute("INSERT INTO auth_events (kind, key, at) VALUES (?, ?, ?)", (kind, key, now))
            db.execute("DELETE FROM auth_events WHERE at < ?", (now - KEEP_EVENTS_SECONDS,))

    def auth_count(self, kind: str, key: str, window: int) -> int:
        with self._tx() as db:
            (count,) = db.execute(
                "SELECT COUNT(*) FROM auth_events WHERE kind = ? AND key = ? AND at > ?",
                (kind, key, int(time.time()) - window),
            ).fetchone()
        return int(count)

    def clear_auth(self, kind: str, key: str) -> None:
        with self._tx() as db:
            db.execute("DELETE FROM auth_events WHERE kind = ? AND key = ?", (kind, key))


_stores: dict[str, Store] = {}
_lock = threading.Lock()


def get_store(settings: Any) -> Store:
    path = db_path(settings)
    with _lock:
        if str(path) not in _stores:
            _stores[str(path)] = Store(path)
        return _stores[str(path)]