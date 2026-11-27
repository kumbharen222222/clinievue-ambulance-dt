from typing import Literal, Optional
from pydantic import BaseModel, Field

UserRole = Literal["customer", "admin"]


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    email: str = Field(..., min_length=3, max_length=120)
    password: str = Field(..., min_length=6, max_length=128)
    role: UserRole = "customer"
    hospital_id: Optional[str] = None
    hospital_name: Optional[str] = None


class LoginRequest(BaseModel):
    email: str
    password: str


class UserPublic(BaseModel):
    id: str
    name: str
    email: str
    role: UserRole
    hospital_id: Optional[str] = None
    hospital_name: Optional[str] = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserPublic


class DemoAccountInfo(BaseModel):
    label: str
    email: str
    password: str
    role: UserRole
    hospital_name: Optional[str] = None
