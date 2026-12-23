"""Redis carries opaque delivery IDs. PostgreSQL fences duplicate delivery."""

import os

from celery import Celery

from . import runner

app = Celery("tracker", broker=os.getenv("REDIS_URL", "redis://127.0.0.1:6379/0"))
app.conf.update(
    accept_content=["json"],
    task_serializer="json",
    task_ignore_result=True,
    task_default_queue="chess-analysis",
    worker_prefetch_multiplier=1,
    worker_concurrency=1,
    task_time_limit=3660,
    broker_transport_options={"socket_connect_timeout": 3, "socket_timeout": 5},
)


@app.task(name="tracker.analyze")
def analyze(job_id):
    runner.run(job_id)
