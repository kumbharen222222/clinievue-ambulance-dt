from typing import Literal, Optional
from pydantic import BaseModel, Field

DispatchStatus = Literal[
    "pending",
    "dispatched",
    "en_route",
    "approaching",
    "arrived",
    "cancelled",
    "rejected_fraud",
]
TrafficLevel = Literal["clear", "moderate", "heavy"]


class CreateDispatchRequest(BaseModel):
    hospital_id: str
    hospital_name: str
    hospital_city: str = "Nagpur"
    distance_km: float = 3.5
    nabh: bool = True
    price_tier: Optional[str] = "mid"
    specialty: Optional[str] = None
    pickup_label: str = Field(default="Sitabuldi / Zero Mile Pickup", min_length=2, max_length=120)
    emergency_type: str = Field(default="Cardiac / Medical Emergency", min_length=2, max_length=120)
    patient_name: Optional[str] = None
    patient_phone: Optional[str] = None
    notes: Optional[str] = None


class HospitalControlUpdate(BaseModel):
    action: Optional[Literal["approve_dispatch", "pause", "resume", "reset", "mark_arrived"]] = None
    unit_id: Optional[str] = None
    unit_call_sign: Optional[str] = None
    siren_active: Optional[bool] = None
    green_corridor: Optional[bool] = None
    traffic: Optional[TrafficLevel] = None
    ed_status: Optional[str] = None


class FraudRemovalRequest(BaseModel):
    reason: Optional[str] = Field(
        default="Flagged and removed as fraudulent/invalid emergency request by Hospital Admin.",
        max_length=240,
    )


class DispatchRecord(BaseModel):
    id: str
    customer_id: str
    customer_name: str
    customer_email: str
    hospital_id: str
    hospital_name: str
    hospital_city: str
    distance_km: float
    nabh: bool
    price_tier: Optional[str] = "mid"
    specialty: Optional[str] = None
    pickup_label: str
    emergency_type: str
    patient_name: str
    patient_phone: str
    notes: str
    status: DispatchStatus
    permission_granted: bool
    unit_id: str
    unit_call_sign: str
    is_running: bool
    siren_active: bool
    green_corridor: bool
    traffic: TrafficLevel
    ed_status: str
    progress: float
    speed_kmh: int
    distance_remaining_km: float
    eta_minutes: int
    fraud_flagged: bool = False
    fraud_reason: Optional[str] = None
    dismissed_by_customer: bool = False
    created_at: str
    updated_at: str
    last_tick_at: str
