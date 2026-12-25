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
    nvidia_api_key: str = ""
    groq_api_key: str = ""
    cerebras_api_key: str = ""

    llm_base_url: str = "https://openrouter.ai/api/v1"
    llm_primary_model: str = "openai/gpt-oss-120b"
    llm_fallback_models: str = ""

    # Documented free-tier RPM limits; router enforces ~90% by default (configurable)
    zetex_nvidia_rpm: int = 36     # 90% of 40 RPM
    zetex_groq_rpm: int = 27       # 90% of 30 RPM
    zetex_cerebras_rpm: int = 27   # 90% of 30 RPM
    zetex_cooldown_429_s: float = 60.0
    zetex_cooldown_5xx_s: float = 30.0

    # Optional per-role model overrides (default: bench-of-record openai/gpt-oss-120b)
    zetex_author_model: str = ""
    zetex_adversary_model: str = ""
    zetex_judge_model: str = ""

    # Optional flag-gated embedding retrieval for regression corpus
    zetex_corpus_embedding_retrieval: bool = False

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
