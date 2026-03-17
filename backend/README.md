# Ping Pong Pro Backend

FastAPI backend for the Table Tennis Tournament Manager.

## Setup

```bash
cd backend
pip install -e .
```

## Running

```bash
python main.py
```

Or with uvicorn directly:

```bash
uvicorn main:app --reload --port 8000
```

## API Endpoints

- `POST /api/auth/login` - Authenticate user
- `POST /api/auth/logout` - Logout user
- `GET /api/auth/me` - Get current user
- `GET /api/health` - Health check

## Development

The backend runs in "demo mode" and accepts any credentials for easy testing.
