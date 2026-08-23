from typing import Optional, List
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    PROJECT_NAME: str = "Clinivue"
    API_V1_STR: str = "/api/v1"
    DATABASE_URL: str = "postgresql://postgres:password@localhost/medassist"
    GEMINI_API_KEY: str = ""
    GROQ_API_KEY: Optional[str] = None
    OCR_SPACE_API_KEY: Optional[str] = None
    BACKEND_CORS_ORIGINS: List[str] = ["*"]

    class Config:
        env_file = ".env"
        extra = "ignore"

settings = Settings()

