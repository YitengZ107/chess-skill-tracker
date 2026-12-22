FROM python:3.14-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt ./
RUN python -m pip install --no-cache-dir -r requirements.txt
COPY alembic.ini ./
COPY migrations ./migrations
COPY tracker ./tracker
USER 10001:10001
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "tracker.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
