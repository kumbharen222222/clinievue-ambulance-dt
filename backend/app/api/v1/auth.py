from typing import List
from fastapi import APIRouter, Depends, HTTPException, status

from app.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.schemas.auth import (
    DemoAccountInfo,
    LoginRequest,
    RegisterRequest,
    TokenResponse,
    UserPublic,
)
from app.services.auth_service import (
    create_user,
    get_demo_accounts_info,
    get_user_by_email,
    to_public_user,
)

router = APIRouter()


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(request: RegisterRequest):
    """Register a new Customer or Hospital Admin account."""
    if "@" not in request.email:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")

    if request.role == "admin" and not request.hospital_name:
        request.hospital_name = "Central Hospital Command"

    try:
        user = create_user(
            name=request.name,
            email=request.email,
            password_hash=hash_password(request.password),
            role=request.role,
            hospital_id=request.hospital_id,
            hospital_name=request.hospital_name,
        )
    except ValueError as err:
        raise HTTPException(status_code=409, detail=str(err))

    token = create_access_token(subject=user["id"], role=user["role"])
    return TokenResponse(access_token=token, user=UserPublic(**to_public_user(user)))


@router.post("/login", response_model=TokenResponse)
def login(request: LoginRequest):
    """Authenticate an existing Customer or Hospital Admin."""
    user = get_user_by_email(request.email)
    if not user or not verify_password(request.password, user.get("password_hash", "")):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    token = create_access_token(subject=user["id"], role=user["role"])
    return TokenResponse(access_token=token, user=UserPublic(**to_public_user(user)))


@router.get("/me", response_model=UserPublic)
def get_me(current_user: dict = Depends(get_current_user)):
    """Return the currently authenticated user profile."""
    return UserPublic(**to_public_user(current_user))


@router.get("/demo-accounts", response_model=List[DemoAccountInfo])
def list_demo_accounts():
    """Return seeded demo credentials for quick Customer/Hospital testing."""
    return get_demo_accounts_info()
