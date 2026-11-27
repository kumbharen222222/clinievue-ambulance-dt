from typing import List
from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.security import get_current_user, require_role
from app.schemas.dispatch import (
    CreateDispatchRequest,
    DispatchRecord,
    FraudRemovalRequest,
    HospitalControlUpdate,
)
from app.services.dispatch_service import (
    apply_hospital_control,
    cancel_dispatch,
    create_dispatch_request,
    delete_dispatch_permanently,
    dismiss_customer_dispatch,
    get_customer_active_dispatch,
    list_hospital_dispatches,
    mark_fraud_and_remove,
)

router = APIRouter()


@router.post("/request", response_model=DispatchRecord, status_code=201)
def request_ambulance(
    request: CreateDispatchRequest,
    current_user: dict = Depends(get_current_user),
):
    """Customer (or admin) submits an emergency ambulance dispatch request to a hospital."""
    return create_dispatch_request(current_user, request)


@router.get("/my-active", response_model=DispatchRecord | None)
def get_my_active(current_user: dict = Depends(get_current_user)):
    """Return the signed-in customer's active/latest emergency dispatch."""
    return get_customer_active_dispatch(current_user["id"])


@router.get("/hospital-queue", response_model=List[DispatchRecord])
def get_hospital_queue(
    include_removed: bool = Query(default=False),
    _admin: dict = Depends(require_role("admin")),
):
    """Hospital Admin only: list incoming, active, and completed ambulance dispatches."""
    return list_hospital_dispatches(include_removed=include_removed)


@router.patch("/{dispatch_id}/control", response_model=DispatchRecord)
def control_dispatch(
    dispatch_id: str,
    ctrl: HospitalControlUpdate,
    _admin: dict = Depends(require_role("admin")),
):
    """Hospital Admin only: grant permission to go, assign unit, toggle siren/green corridor/traffic."""
    updated = apply_hospital_control(dispatch_id, ctrl)
    if updated is None:
        raise HTTPException(status_code=404, detail="Dispatch request not found.")
    return updated


@router.post("/{dispatch_id}/fraud", response_model=DispatchRecord)
def flag_fraud_request(
    dispatch_id: str,
    payload: FraudRemovalRequest,
    _admin: dict = Depends(require_role("admin")),
):
    """Hospital Admin only: flag a fraudulent user request and remove it from active dispatch queue."""
    updated = mark_fraud_and_remove(dispatch_id, payload.reason)
    if updated is None:
        raise HTTPException(status_code=404, detail="Dispatch request not found.")
    return updated


@router.delete("/{dispatch_id}")
def delete_dispatch(
    dispatch_id: str,
    _admin: dict = Depends(require_role("admin")),
):
    """Hospital Admin only: permanently delete a fraudulent or obsolete dispatch record."""
    ok = delete_dispatch_permanently(dispatch_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Dispatch request not found.")
    return {"status": "deleted", "dispatch_id": dispatch_id}


@router.post("/{dispatch_id}/cancel", response_model=DispatchRecord)
def cancel_dispatch_endpoint(
    dispatch_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Cancel a pending dispatch (customer) or any dispatch (admin)."""
    try:
        updated = cancel_dispatch(dispatch_id, current_user)
    except PermissionError as err:
        raise HTTPException(status_code=403, detail=str(err))
    except ValueError as err:
        raise HTTPException(status_code=400, detail=str(err))

    if updated is None:
        raise HTTPException(status_code=404, detail="Dispatch request not found.")
    return updated


@router.post("/{dispatch_id}/dismiss")
def dismiss_dispatch_endpoint(
    dispatch_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Customer dismisses a finished/cancelled/fraud-flagged card to submit a new request."""
    try:
        ok = dismiss_customer_dispatch(dispatch_id, current_user["id"])
    except PermissionError as err:
        raise HTTPException(status_code=403, detail=str(err))
    if not ok:
        raise HTTPException(status_code=404, detail="Dispatch request not found.")
    return {"status": "dismissed", "dispatch_id": dispatch_id}
