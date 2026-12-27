"""Offline preflight for the default public Worker. Never print configuration values."""
from pathlib import Path
import tomllib


def check(config):
    bindings = [r for r in config.get("ratelimits", []) if r.get("name") == "RATE_LIMITER"]
    if len(bindings) != 1 or not bindings[0].get("namespace_id"):
        raise ValueError
    policy = bindings[0].get("simple", {})
    if policy.get("period") != 60 or type(policy.get("limit")) is not int or not 1 <= policy["limit"] <= 20:
        raise ValueError
    crons = config.get("triggers", {}).get("crons", [])
    if not isinstance(crons, list) or "* * * * *" not in crons:
        raise ValueError


if __name__ == "__main__":
    try:
        with (Path(__file__).resolve().parents[1] / "push-service/wrangler.toml").open("rb") as file:
            check(tomllib.load(file))
    except (OSError, ValueError, TypeError, AttributeError):
        raise SystemExit("Controlla wrangler.toml, RATE_LIMITER (1–20 al minuto) e il cron ogni minuto.") from None
    print("Configurazione locale del Worker verificata per limite e cron.")
