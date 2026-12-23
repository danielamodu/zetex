from __future__ import annotations

from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    openrouter_api_key: str = ""
    llm_base_url: str = "https://openrouter.ai/api/v1"
    llm_primary_model: str = "nvidia/nemotron-3.5-lightning:free"
    llm_fallback_models: str = (
        "openrouter/free,"
        "nvidia/nemotron-3.5-super-vl:free,"
        "google/gemma-4-31b-it:free"
    )

    github_token: str = ""

    zetex_host: str = "127.0.0.1"
    zetex_port: int = 8800
    zetex_db_path: str = "zetex.db"
    zetex_sandbox_driver: str = "auto"
    zetex_max_concurrent_sandboxes: int = 2
    zetex_sandbox_timeout_s: int = 20

    zetex_max_tokens_per_run: int = 25000
    zetex_daily_token_cap: int = 500000
    zetex_rate_limit_per_ip_hour: int = 5

    @property
    def model_chain(self) -> list[str]:
        models = [self.llm_primary_model.strip()]
        for m in self.llm_fallback_models.split(","):
            m_clean = m.strip()
            if m_clean and m_clean not in models:
                models.append(m_clean)
        return [m for m in models if m]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
