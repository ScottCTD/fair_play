"""
Ping Pong Pro Backend - FastAPI application
Provides authentication and data persistence APIs
"""

from fastapi import FastAPI, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, Field
from typing import Optional
import uvicorn
import secrets
import hashlib
from datetime import datetime, timedelta

app = FastAPI(
    title="Ping Pong Pro API",
    description="Table Tennis Tournament Manager Backend",
    version="1.0.0",
)

# CORS for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory storage (use database in production)
tokens = {}  # token -> user mapping
users = {}  # email -> user data
tournament_data = {}  # email -> tournament state
security = HTTPBearer(auto_error=False)


# ===== Models =====
class UserLogin(BaseModel):
    """User login request"""

    email: str = Field(..., min_length=3, max_length=100)
    password: str = Field(..., min_length=1, max_length=100)


class UserResponse(BaseModel):
    """User data response"""

    email: str
    name: str


class AuthResponse(BaseModel):
    """Authentication response"""

    token: str
    user: UserResponse


class TournamentData(BaseModel):
    """Tournament state data"""

    players: list[str] = []
    schedule: list[dict] = []
    currentMatchIndex: int = 0
    round: int = 1
    standings: dict = {}
    sessionStarted: bool = False


class TournamentSaveRequest(BaseModel):
    """Tournament save request"""

    players: list[str] = []
    schedule: list[dict] = []
    currentMatchIndex: int = 0
    round: int = 1
    standings: dict = {}
    sessionStarted: bool = False


# ===== Helper Functions =====
def hash_password(password: str) -> str:
    """Simple password hash (use bcrypt in production)"""
    return hashlib.sha256(password.encode()).hexdigest()[:32]


def create_token() -> str:
    """Generate secure random token"""
    return secrets.token_urlsafe(32)


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> Optional[dict]:
    """Validate token and return user"""
    if not credentials:
        return None
    token = credentials.credentials
    return tokens.get(token)


# ===== Auth Routes =====
@app.post("/api/auth/login", response_model=AuthResponse)
async def login(data: UserLogin):
    """
    Authenticate user and return token

    CALLING SPEC:
        POST /api/auth/login
        Body: { "email": string, "password": string }
        Response: { "token": string, "user": { "email": string, "name": string } }
    """
    # Demo mode: accept any credentials
    name = data.email.split("@")[0] if "@" in data.email else data.email

    user = {"email": data.email, "name": name.capitalize()}

    token = create_token()
    tokens[token] = user
    users[data.email] = user

    return AuthResponse(token=token, user=UserResponse(**user))


@app.post("/api/auth/logout")
async def logout(credentials: HTTPAuthorizationCredentials = Depends(security)):
    """Invalidate user token"""
    if credentials and credentials.credentials in tokens:
        del tokens[credentials.credentials]
    return {"message": "Logged out"}


@app.get("/api/auth/me", response_model=UserResponse)
async def get_me(user: Optional[dict] = Depends(get_current_user)):
    """Get current user info"""
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return UserResponse(**user)


# ===== Health Check =====
@app.get("/api/health")
async def health():
    """Health check endpoint"""
    return {"status": "healthy", "timestamp": datetime.now().isoformat()}


# ===== Tournament Routes =====
@app.post("/api/tournament/save")
async def save_tournament(
    data: TournamentSaveRequest,
    user: Optional[dict] = Depends(get_current_user),
):
    """Save tournament state for authenticated user"""
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    tournament_data[user["email"]] = data.model_dump()
    return {"message": "Saved"}


@app.get("/api/tournament/load")
async def load_tournament(user: Optional[dict] = Depends(get_current_user)):
    """Load tournament state for authenticated user"""
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    data = tournament_data.get(user["email"])
    if not data:
        return TournamentData().model_dump()
    return data


# ===== Main Entry =====
if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)
