from pathlib import Path
from typing import Optional, List
from pydantic_settings import BaseSettings

_ENV_PATH = Path(__file__).resolve().parents[2] / ".env"

class Settings(BaseSettings):
    PROJECT_NAME: str = "Clinivue"
    API_V1_STR: str = "/api/v1"
    DATABASE_URL: str = "postgresql://postgres:password@localhost/medassist"
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"
    GROQ_API_KEY: Optional[str] = None
    GROQ_CHAT_MODEL: str = "openai/gpt-oss-120b"
    GROQ_FALLBACK_MODEL: str = "qwen/qwen3.8-27b"
    GROQ_PROMPT_GUARD_MODEL: str = "meta-llama/llama-prompt-guard-2-22m"
    OCR_SPACE_API_KEY: Optional[str] = None
    BACKEND_CORS_ORIGINS: List[str] = ["*"]
    JWT_SECRET_KEY: str = "clinivue-local-dev-secret-change-in-prod"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440

    class Config:
        env_file = str(_ENV_PATH)
        extra = "ignore"

settings = Settings()

