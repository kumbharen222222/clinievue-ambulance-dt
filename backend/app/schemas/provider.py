from typing import List, Optional
from pydantic import BaseModel, Field
from .intent import ConfidenceEnvelope

class ScoreBreakdown(BaseModel):
    clinical_match: float
    reputation: float
    distance_km: float
    affordability: float
    capacity: float

class ProviderOutput(BaseModel):
    hospital_id: str
    name: str
    city: str
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lng: Optional[float] = Field(default=None, ge=-180, le=180)
    rank: int
    score: float
    score_breakdown: ScoreBreakdown
    nabh_accredited: bool
    price_tier: str
    why_this_hospital: str
    contact: str

class ProviderRequest(BaseModel):
    procedure: str
    location: str
    budget_inr: Optional[int] = None
    location_lat: Optional[float] = Field(default=None, ge=-90, le=90)
    location_lng: Optional[float] = Field(default=None, ge=-180, le=180)
    location_accuracy_m: Optional[float] = Field(default=None, ge=0)

class ProviderListResponse(BaseModel):
    providers: List[ProviderOutput]
    confidence: ConfidenceEnvelope
