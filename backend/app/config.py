from functools import lru_cache

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Kali Cosmetics API"
    api_prefix: str = "/api/v1"
    database_url: str = "sqlite:///./kali.db"
    secret_key: str = "development-only-change-me"
    access_token_minutes: int = 1440
    frontend_origins: str = "http://localhost:3000"
    environment: str = "development"
    stripe_secret_key: str = ""
    stripe_publishable_key: str = ""
    stripe_webhook_secret: str = ""
    easypost_api_key: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from: str = "Kali Cosmetics <orders@example.com>"
    # Optional second mailbox for account, staff, and customer-care mail. When both
    # Namecheap mailboxes share a password, leave SUPPORT_SMTP_PASSWORD unset.
    support_smtp_username: str = ""
    support_smtp_password: str = ""
    support_smtp_from: str = ""
    admin_email: str = ""
    admin_password: str = ""
    public_url: str = "http://localhost:3000"
    allowed_hosts: str = "localhost,127.0.0.1,testserver"
    rate_limit_per_minute: int = 120
    media_dir: str = "./media"
    media_url_base: str = ""
    max_upload_mb: int = 5
    # AI beauty advisor. The Anthropic SDK also reads ANTHROPIC_API_KEY from the environment directly.
    anthropic_api_key: str = ""
    advisor_model: str = "claude-opus-5"
    advisor_effort: str = "medium"
    advisor_messages_per_10_min: int = 20
    # Background jobs (cart recovery, Ritual reminders) run in-process every `jobs_interval_minutes`.
    jobs_enabled: bool = True
    jobs_interval_minutes: int = 15
    # Expo push service; an access token is optional (enable "enhanced security" in Expo to require it).
    expo_push_url: str = "https://exp.host/--/api/v2/push/send"
    expo_access_token: str = ""
    # Broadcast announcements (new offers, new products, admin messages) push to every opted-in device.
    broadcast_push_enabled: bool = True
    # WhatsApp Cloud API (whatsapp.py), from the store's app at developers.facebook.com: a permanent access token,
    # the phone number ID, a verify token you choose (typed into Meta's webhook form) and the app secret (which
    # signs every webhook call). Replies and order updates stay off until all four are set; the chat button needs
    # none of them, only the number in Settings.
    whatsapp_token: str = ""
    whatsapp_phone_id: str = ""
    whatsapp_verify_token: str = ""
    whatsapp_app_secret: str = ""
    whatsapp_api_url: str = "https://graph.facebook.com/v22.0"
    # AI try-on for bags and jewellery (ai_tryon.py), through Leonardo AI's image API. The feature stays hidden until
    # the key is set. Each try-on spends API credits on the Leonardo account that owns the key.
    # Ad pixels (marketing.py): the access tokens that let the server report purchases itself, to Meta's
    # Conversions API and TikTok's Events API. The pixel ids are not secrets and live in Settings > Ad pixels.
    meta_capi_token: str = Field(default="", validation_alias=AliasChoices("meta_capi_token", "meta_conversions_api_token"))
    tiktok_events_token: str = Field(default="", validation_alias=AliasChoices("tiktok_events_token", "tiktok_events_api_token"))
    meta_graph_url: str = "https://graph.facebook.com/v22.0"
    tiktok_events_url: str = "https://business-api.tiktok.com/open_api/v1.3/event/track/"
    leonardo_api_key: str = ""
    leonardo_api_url: str = "https://cloud.leonardo.ai/api/rest/v1"
    # Sign in with Google: OAuth client IDs from Google Cloud Console (APIs & Services > Credentials). The web
    # client ID is required (the website and both apps ask Google for tokens addressed to it); the iOS and
    # Android IDs are accepted as token audiences too. Google sign-in stays hidden until the web ID is set.
    # GOOGLE_CLIENT_ID is accepted too (the name Google Cloud Console's download uses).
    google_web_client_id: str = Field(default="", validation_alias=AliasChoices("google_web_client_id", "google_client_id"))
    google_ios_client_id: str = ""
    google_android_client_id: str = ""
    # Confidential web client credential, used only by the server's browser OAuth code exchange.
    google_client_secret: str = ""

    @property
    def google_client_ids(self) -> list[str]:
        return [value.strip() for value in (self.google_web_client_id, self.google_ios_client_id, self.google_android_client_id) if value.strip()]

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.frontend_origins.split(",") if origin.strip()]

    @property
    def host_list(self) -> list[str]:
        return [host.strip() for host in self.allowed_hosts.split(",") if host.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
