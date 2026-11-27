"""
Hospital-Controlled Emergency Dispatch Store & Real-Time Telemetry Progression.
"""

import json
import math
import os
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

from app.schemas.dispatch import CreateDispatchRequest, HospitalControlUpdate

DISPATCHES_FILE = Path(__file__).resolve().parents[2] / "data" / "dispatches.json"
_dispatch_lock = threading.Lock()

AMBULANCE_UNIT_MAP = {
    "amb-108": "AMB-108",
    "amb-102": "AMB-102",
    "amb-204": "AMB-204",
}


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _now_iso() -> str:
    return _now_utc().isoformat()


def _load_unlocked() -> List[dict]:
    if not os.path.exists(DISPATCHES_FILE):
        return []
    try:
        with open(DISPATCHES_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, list) else []
    except Exception:
        return []


def _save_unlocked(records: List[dict]) -> None:
    os.makedirs(os.path.dirname(DISPATCHES_FILE), exist_ok=True)
    with open(DISPATCHES_FILE, "w", encoding="utf-8") as f:
        json.dump(records, f, indent=2)


def _compute_speed(traffic: str, green_corridor: bool, siren_active: bool) -> int:
    traffic_factor = 1.15 if traffic == "clear" else (0.85 if traffic == "moderate" else 0.58)
    priority_boost = 1.25 if green_corridor else (1.12 if siren_active else 1.0)
    return int(round(min(98.0, max(22.0, 62.0 * traffic_factor * priority_boost))))


def _advance_record_unlocked(record: dict, now: datetime) -> bool:
    """Advance ambulance progress deterministically based on elapsed server time."""
    if not record.get("is_running") or record.get("status") not in ("dispatched", "en_route", "approaching"):
        return False

    try:
        last_tick = datetime.fromisoformat(record.get("last_tick_at", record["updated_at"]))
    except Exception:
        last_tick = now

    dt = min(max((now - last_tick).total_seconds(), 0.0), 30.0)
    if dt < 0.25:
        return False

    speed_kmh = _compute_speed(
        record.get("traffic", "moderate"),
        bool(record.get("green_corridor", False)),
        bool(record.get("siren_active", True)),
    )
    total_km = max(1.2, float(record.get("distance_km", 3.5)))
    sim_multiplier = 14.0 if total_km > 8.0 else 6.0
    covered_km = (speed_kmh / 3600.0) * dt * sim_multiplier
    next_progress = min(1.0, float(record.get("progress", 0.0)) + covered_km / total_km)
    remaining_km = max(0.0, round((1.0 - next_progress) * total_km, 2))
    eta_minutes = 0 if next_progress >= 1.0 else max(1, math.ceil((remaining_km / max(18, speed_kmh)) * 60))

    record["progress"] = round(next_progress, 4)
    record["distance_remaining_km"] = remaining_km
    record["eta_minutes"] = eta_minutes
    record["last_tick_at"] = now.isoformat()
    record["updated_at"] = now.isoformat()

    if next_progress >= 1.0:
        record["status"] = "arrived"
        record["is_running"] = False
        record["speed_kmh"] = 0
        record["ed_status"] = "Arrived at ED · Handover Ready"
    elif next_progress > 0.82:
        record["status"] = "approaching"
        record["speed_kmh"] = speed_kmh
    elif next_progress >= 0.05:
        record["status"] = "en_route"
        record["speed_kmh"] = speed_kmh
    else:
        record["status"] = "dispatched"
        record["speed_kmh"] = speed_kmh

    return True


def create_dispatch_request(user: dict, req: CreateDispatchRequest) -> dict:
    """Create a new pending emergency dispatch request from a Customer."""
    now = _now_iso()
    total_km = max(1.2, round(req.distance_km, 2))
    record = {
        "id": f"dsp-{uuid.uuid4().hex[:10]}",
        "customer_id": user["id"],
        "customer_name": user["name"],
        "customer_email": user["email"],
        "hospital_id": req.hospital_id,
        "hospital_name": req.hospital_name,
        "hospital_city": req.hospital_city,
        "distance_km": total_km,
        "nabh": req.nabh,
        "price_tier": req.price_tier or "mid",
        "specialty": req.specialty,
        "pickup_label": req.pickup_label.strip(),
        "emergency_type": req.emergency_type.strip(),
        "patient_name": (req.patient_name or user["name"]).strip(),
        "patient_phone": (req.patient_phone or "Not provided").strip(),
        "notes": (req.notes or "").strip(),
        "status": "pending",
        "permission_granted": False,
        "unit_id": "amb-108",
        "unit_call_sign": "AMB-108",
        "is_running": False,
        "siren_active": True,
        "green_corridor": False,
        "traffic": "moderate",
        "ed_status": "Awaiting Hospital Permission",
        "progress": 0.0,
        "speed_kmh": 0,
        "distance_remaining_km": total_km,
        "eta_minutes": max(2, round(total_km / 0.85)),
        "fraud_flagged": False,
        "fraud_reason": None,
        "dismissed_by_customer": False,
        "created_at": now,
        "updated_at": now,
        "last_tick_at": now,
    }

    with _dispatch_lock:
        records = _load_unlocked()
        records.insert(0, record)
        _save_unlocked(records[:100])
    return record


def get_customer_active_dispatch(customer_id: str) -> Optional[dict]:
    """Return the customer's most recent non-dismissed emergency dispatch."""
    now = _now_utc()
    with _dispatch_lock:
        records = _load_unlocked()
        changed = False
        target = None
        for r in records:
            if _advance_record_unlocked(r, now):
                changed = True
            if r.get("customer_id") == customer_id and not r.get("dismissed_by_customer", False):
                if target is None:
                    target = dict(r)
        if changed:
            _save_unlocked(records)
        return target


def list_hospital_dispatches(include_removed: bool = False) -> List[dict]:
    """Return emergency dispatches for the Hospital Admin Control Center."""
    now = _now_utc()
    with _dispatch_lock:
        records = _load_unlocked()
        changed = False
        for r in records:
            if _advance_record_unlocked(r, now):
                changed = True
        if changed:
            _save_unlocked(records)
        if include_removed:
            return [dict(r) for r in records]
        return [dict(r) for r in records if r.get("status") != "rejected_fraud"]


def apply_hospital_control(dispatch_id: str, ctrl: HospitalControlUpdate) -> Optional[dict]:
    """Hospital Admin grants permission, assigns unit, or updates live ambulance controls."""
    now = _now_utc()
    now_iso = now.isoformat()
    with _dispatch_lock:
        records = _load_unlocked()
        target = next((r for r in records if r.get("id") == dispatch_id), None)
        if target is None:
            return None

        _advance_record_unlocked(target, now)

        if ctrl.unit_id:
            target["unit_id"] = ctrl.unit_id
            target["unit_call_sign"] = ctrl.unit_call_sign or AMBULANCE_UNIT_MAP.get(ctrl.unit_id, ctrl.unit_id.upper())
        elif ctrl.unit_call_sign:
            target["unit_call_sign"] = ctrl.unit_call_sign

        if ctrl.siren_active is not None:
            target["siren_active"] = ctrl.siren_active
        if ctrl.green_corridor is not None:
            target["green_corridor"] = ctrl.green_corridor
        if ctrl.traffic is not None:
            target["traffic"] = ctrl.traffic
        if ctrl.ed_status is not None:
            target["ed_status"] = ctrl.ed_status

        if ctrl.action == "approve_dispatch":
            target["permission_granted"] = True
            target["is_running"] = True
            if target["status"] in ("pending", "cancelled", "rejected_fraud"):
                target["progress"] = max(0.05, float(target.get("progress", 0.0)))
                target["status"] = "dispatched"
                target["fraud_flagged"] = False
                target["fraud_reason"] = None
            target["speed_kmh"] = _compute_speed(
                target["traffic"], target["green_corridor"], target["siren_active"]
            )
            if not ctrl.ed_status:
                target["ed_status"] = "ED Pre-Alerted · Ambulance Dispatched"
        elif ctrl.action == "pause":
            target["is_running"] = False
            target["speed_kmh"] = 0
        elif ctrl.action == "resume":
            if target["status"] in ("dispatched", "en_route", "approaching"):
                target["is_running"] = True
                target["speed_kmh"] = _compute_speed(
                    target["traffic"], target["green_corridor"], target["siren_active"]
                )
        elif ctrl.action == "reset":
            total_km = max(1.2, float(target.get("distance_km", 3.5)))
            target["permission_granted"] = True
            target["progress"] = 0.05
            target["status"] = "dispatched"
            target["is_running"] = True
            target["distance_remaining_km"] = round(total_km * 0.95, 2)
            target["speed_kmh"] = _compute_speed(
                target["traffic"], target["green_corridor"], target["siren_active"]
            )
            target["eta_minutes"] = max(1, math.ceil((target["distance_remaining_km"] / max(18, target["speed_kmh"])) * 60))
            target["ed_status"] = "ED Pre-Alerted · Route Restarted"
        elif ctrl.action == "mark_arrived":
            target["permission_granted"] = True
            target["progress"] = 1.0
            target["distance_remaining_km"] = 0.0
            target["eta_minutes"] = 0
            target["speed_kmh"] = 0
            target["is_running"] = False
            target["status"] = "arrived"
            target["ed_status"] = "Arrived at ED · Handover Ready"

        target["last_tick_at"] = now_iso
        target["updated_at"] = now_iso
        _save_unlocked(records)
        return dict(target)


def mark_fraud_and_remove(dispatch_id: str, reason: Optional[str]) -> Optional[dict]:
    """Flag an emergency request as fraudulent and remove it from active hospital queue."""
    now_iso = _now_iso()
    with _dispatch_lock:
        records = _load_unlocked()
        target = next((r for r in records if r.get("id") == dispatch_id), None)
        if target is None:
            return None
        target["status"] = "rejected_fraud"
        target["permission_granted"] = False
        target["is_running"] = False
        target["speed_kmh"] = 0
        target["fraud_flagged"] = True
        target["fraud_reason"] = (
            reason.strip()
            if reason and reason.strip()
            else "Flagged and removed as fraudulent/invalid emergency request by Hospital Admin."
        )
        target["ed_status"] = "Removed (Fraudulent Request)"
        target["updated_at"] = now_iso
        target["last_tick_at"] = now_iso
        _save_unlocked(records)
        return dict(target)


def delete_dispatch_permanently(dispatch_id: str) -> bool:
    """Permanently delete a dispatch record (e.g., fraud/spam cleanup by Hospital Admin)."""
    with _dispatch_lock:
        records = _load_unlocked()
        remaining = [r for r in records if r.get("id") != dispatch_id]
        if len(remaining) == len(records):
            return False
        _save_unlocked(remaining)
        return True


def cancel_dispatch(dispatch_id: str, user: dict) -> Optional[dict]:
    """Allow a customer to cancel their own pending request, or admin to cancel any."""
    now_iso = _now_iso()
    with _dispatch_lock:
        records = _load_unlocked()
        target = next((r for r in records if r.get("id") == dispatch_id), None)
        if target is None:
            return None
        if user["role"] != "admin":
            if target.get("customer_id") != user["id"]:
                raise PermissionError("Not authorized to cancel this dispatch")
            if target.get("status") != "pending":
                raise ValueError("Only pending requests can be cancelled by the customer")

        target["status"] = "cancelled"
        target["is_running"] = False
        target["speed_kmh"] = 0
        target["ed_status"] = "Cancelled"
        target["updated_at"] = now_iso
        target["last_tick_at"] = now_iso
        _save_unlocked(records)
        return dict(target)


def dismiss_customer_dispatch(dispatch_id: str, customer_id: str) -> bool:
    """Allow customer to dismiss a finished/cancelled/fraud-rejected card to start a new request."""
    with _dispatch_lock:
        records = _load_unlocked()
        target = next((r for r in records if r.get("id") == dispatch_id), None)
        if target is None:
            return False
        if target.get("customer_id") != customer_id:
            raise PermissionError("Not authorized to dismiss this dispatch")
        target["dismissed_by_customer"] = True
        target["updated_at"] = _now_iso()
        _save_unlocked(records)
        return True
