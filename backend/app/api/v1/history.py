import os
import json
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.core.security import get_current_user

router = APIRouter()
HISTORY_FILE = str(Path(__file__).resolve().parents[3] / "data" / "history.json")

class HistoryEntry(BaseModel):
    user_uid: str
    encrypted_data: str

def load_history():
    if not os.path.exists(HISTORY_FILE):
        return {}
    try:
        with open(HISTORY_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}

def save_history(data):
    os.makedirs(os.path.dirname(HISTORY_FILE), exist_ok=True)
    with open(HISTORY_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f)

def _verify_owner(user_uid: str, current_user: dict):
    if current_user["id"] != user_uid and current_user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Not authorized to access another user's history")

@router.get("/{user_uid}")
def get_history(user_uid: str, current_user: dict = Depends(get_current_user)):
    _verify_owner(user_uid, current_user)
    data = load_history()
    return {"encryptedData": data.get(user_uid, "")}

@router.post("/")
def update_history(entry: HistoryEntry, current_user: dict = Depends(get_current_user)):
    _verify_owner(entry.user_uid, current_user)
    data = load_history()
    data[entry.user_uid] = entry.encrypted_data
    save_history(data)
    return {"status": "success"}

@router.delete("/{user_uid}")
def clear_history(user_uid: str, current_user: dict = Depends(get_current_user)):
    _verify_owner(user_uid, current_user)
    data = load_history()
    if user_uid in data:
        del data[user_uid]
        save_history(data)
    return {"status": "success"}
