"""Brings the database to the current schema at startup.

`Base.metadata.create_all` only ever creates missing *tables*, so an existing database silently
kept its old columns and the API crashed on the first query that touched a new one. This runs
Alembic instead, and handles the three states a database can be in:

* empty: create everything from the models, then stamp it as current;
* created before Alembic was wired in (no `alembic_version` table): stamp the revision its
  tables correspond to, then upgrade;
* already versioned: upgrade.
"""
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import Engine, inspect

from .database import Base

BACKEND = Path(__file__).resolve().parent.parent


def alembic_config(engine: Engine) -> Config:
    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "migrations"))
    config.set_main_option("sqlalchemy.url", engine.url.render_as_string(hide_password=False).replace("%", "%%"))
    # Leave the host process's logging alone (uvicorn's loggers would otherwise be disabled).
    config.attributes["configure_logging"] = False
    return config


def ensure_schema(engine: Engine) -> None:
    from . import models  # noqa: F401  -- register every table on Base.metadata

    config = alembic_config(engine)
    tables = set(inspect(engine).get_table_names())
    if not tables - {"alembic_version"}:
        Base.metadata.create_all(engine)
        command.stamp(config, "head")
        return
    if "alembic_version" not in tables:
        # 0002 added the content tables; a database without them predates it.
        command.stamp(config, "0002" if "banners" in tables else "0001")
    command.upgrade(config, "head")
    # Tables added to the models without a migration yet (never columns) are still created.
    Base.metadata.create_all(engine)
