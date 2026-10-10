from logging.config import fileConfig
from alembic import context
from sqlalchemy import engine_from_config, pool
from app.config import get_settings
from app.database import Base
from app import models  # noqa: F401

config = context.config
# Run from the CLI: take the URL from app settings and configure logging from alembic.ini.
# Run by app.migrate.ensure_schema(): it supplies its engine's URL and owns logging already.
in_app = config.attributes.get("configure_logging", True) is False
if not in_app:
    config.set_main_option("sqlalchemy.url", get_settings().database_url)
    if config.config_file_name: fileConfig(config.config_file_name, disable_existing_loggers=False)
target_metadata = Base.metadata

def run_migrations_offline():
    context.configure(url=config.get_main_option("sqlalchemy.url"), target_metadata=target_metadata, literal_binds=True)
    with context.begin_transaction(): context.run_migrations()

def run_migrations_online():
    connectable = engine_from_config(config.get_section(config.config_ini_section), prefix="sqlalchemy.", poolclass=pool.NullPool)
    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata, render_as_batch=True)
        with context.begin_transaction(): context.run_migrations()

run_migrations_offline() if context.is_offline_mode() else run_migrations_online()
