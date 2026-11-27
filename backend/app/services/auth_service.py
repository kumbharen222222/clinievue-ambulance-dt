"""
Local JSON-backed user repository with seeded demo Customer & Hospital Admin accounts.
Thread-safe via a module-level lock so registration and lookups never corrupt users.json.
"""

import json
import os
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional

import bcrypt

USERS_FILE = Path(__file__).resolve().parents[2] / "data" / "users.json"
_users_lock = threading.Lock()

DEMO_ACCOUNTS = [
    {
        "id": "usr-demo-customer",
        "name": "Aarav Sharma",
        "email": "customer@clinivue.local",
        "password": "customer123",
        "role": "customer",
        "hospital_id": None,
        "hospital_name": None,
    },
    {
        "id": "usr-demo-hospital",
        "name": "CARE Emergency Desk",
        "email": "hospital@clinivue.local",
        "password": "hospital123",
        "role": "admin",
        "hospital_id": "hosp-care-nagpur",
        "hospital_name": "CARE Hospitals (Ganga CARE)",
    },
]


def _hash_raw(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def _load_users_unlocked() -> List[dict]:
    if not os.path.exists(USERS_FILE):
        return []
    try:
        with open(USERS_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, list) else []
    except Exception:
        return []


def _save_users_unlocked(users: List[dict]) -> None:
    os.makedirs(os.path.dirname(USERS_FILE), exist_ok=True)
    with open(USERS_FILE, "w", encoding="utf-8") as f:
        json.dump(users, f, indent=2)


def ensure_seed_users() -> None:
    """Ensure the default demo Customer and Hospital Admin accounts exist."""
    with _users_lock:
        users = _load_users_unlocked()
        existing_emails = {u.get("email", "").lower() for u in users}
        changed = False
        for demo in DEMO_ACCOUNTS:
            if demo["email"].lower() not in existing_emails:
                users.append(
                    {
                        "id": demo["id"],
                        "name": demo["name"],
                        "email": demo["email"].lower(),
                        "password_hash": _hash_raw(demo["password"]),
                        "role": demo["role"],
                        "hospital_id": demo["hospital_id"],
                        "hospital_name": demo["hospital_name"],
                        "created_at": datetime.now(timezone.utc).isoformat(),
                    }
                )
                changed = True
        if changed or not os.path.exists(USERS_FILE):
            _save_users_unlocked(users)


def get_user_by_email(email: str) -> Optional[dict]:
    ensure_seed_users()
    normalized = email.strip().lower()
    with _users_lock:
        for user in _load_users_unlocked():
            if user.get("email", "").lower() == normalized:
                return user
    return None


def get_user_by_id(user_id: str) -> Optional[dict]:
    ensure_seed_users()
    with _users_lock:
        for user in _load_users_unlocked():
            if user.get("id") == user_id:
                return user
    return None


def create_user(
    name: str,
    email: str,
    password_hash: str,
    role: str,
    hospital_id: Optional[str] = None,
    hospital_name: Optional[str] = None,
) -> dict:
    ensure_seed_users()
    normalized = email.strip().lower()
    with _users_lock:
        users = _load_users_unlocked()
        if any(u.get("email", "").lower() == normalized for u in users):
            raise ValueError("An account with this email already exists")

        user = {
            "id": f"usr-{uuid.uuid4().hex[:12]}",
            "name": name.strip(),
            "email": normalized,
            "password_hash": password_hash,
            "role": role,
            "hospital_id": hospital_id if role == "admin" else None,
            "hospital_name": hospital_name if role == "admin" else None,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        users.append(user)
        _save_users_unlocked(users)
        return user


def to_public_user(user: dict) -> Dict[str, Optional[str]]:
    return {
        "id": user["id"],
        "name": user["name"],
        "email": user["email"],
        "role": user["role"],
        "hospital_id": user.get("hospital_id"),
        "hospital_name": user.get("hospital_name"),
    }


def get_demo_accounts_info() -> List[dict]:
    ensure_seed_users()
    return [
        {
            "label": "Customer Demo" if d["role"] == "customer" else "Hospital Admin Demo",
            "email": d["email"],
            "password": d["password"],
            "role": d["role"],
            "hospital_name": d["hospital_name"],
        }
        for d in DEMO_ACCOUNTS
    ]
