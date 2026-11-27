from fastapi import APIRouter
from app.api.v1 import auth, chat, cost, dispatch, history, providers, report

api_router = APIRouter()
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(dispatch.router, prefix="/dispatch", tags=["dispatch"])
api_router.include_router(chat.router, prefix="/chat", tags=["chat"])
api_router.include_router(providers.router, prefix="/providers", tags=["providers"])
api_router.include_router(cost.router, prefix="/cost-estimate", tags=["cost-estimate"])
api_router.include_router(report.router, prefix="/report", tags=["report"])
api_router.include_router(history.router, prefix="/history", tags=["history"])
