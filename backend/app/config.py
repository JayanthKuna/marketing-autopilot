from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT / "data"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / "backend" / ".env", extra="ignore")

    supabase_url: str = ""
    supabase_service_role_key: str = ""
    supabase_storage_bucket: str = "post-images"

    gemini_api_key: str = ""
    gemini_text_model: str = "gemini-3.5-flash-lite"
    gemini_fallback_model: str = "gemini-2.5-flash-lite"   # used when the main model is overloaded or limited

    cloudflare_account_id: str = ""
    cloudflare_api_token: str = ""
    cloudflare_image_model: str = "@cf/black-forest-labs/flux-1-schnell"

    telegram_bot_token: str = ""
    telegram_channel_id: str = ""
    telegram_founder_chat_id: str = ""
    telegram_channel_invite_url: str = ""   # optional; otherwise asked from Telegram
    linkedin_profile_url: str = ""          # optional, shown on the reviewer page

    linkedin_client_id: str = ""
    linkedin_client_secret: str = ""
    linkedin_visibility: str = "CONNECTIONS"   # or PUBLIC

    brevo_api_key: str = ""
    brevo_sender_email: str = ""
    brevo_sender_name: str = "Millet Mama"
    brevo_webhook_token: str = ""
    alert_email: str = ""
    test_subscriber_emails: str = ""

    public_backend_url: str = "http://localhost:8000"
    shop_url: str = "https://millet-mama-test.vercel.app/shop"
    frontend_origin: str = "https://millet-mama-test.vercel.app"
    app_api_key: str = ""
    internal_tick_secret: str = ""
    tz_display: str = "Asia/Kolkata"

    # worker tuning
    enable_worker: bool = True     # false on a laptop that shares the database with the deployed server
    tick_seconds: int = 30
    retry_backoff_minutes: str = "1,5,15"   # after attempt 1, 2, 3
    stale_lock_minutes: int = 5


@lru_cache
def get_settings() -> Settings:
    return Settings()
