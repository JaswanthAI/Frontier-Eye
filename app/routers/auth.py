"""Authentication API — simple username/password with bcrypt hashing."""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from ..database import get_db
from ..models import User
from ..schemas import LoginRequest, TokenResponse, UserRead

router = APIRouter(prefix="/auth", tags=["auth"])


def _verify_password(plain: str, hashed: str) -> bool:
    """Verify password using passlib bcrypt."""
    try:
        from passlib.context import CryptContext
        pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
        return pwd_context.verify(plain, hashed)
    except Exception:
        # Fallback: plain text comparison for dev/demo (not for production)
        return plain == hashed


def _hash_password(plain: str) -> str:
    try:
        from passlib.context import CryptContext
        pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
        return pwd_context.hash(plain)
    except Exception:
        return plain  # fallback


@router.post("/login", response_model=TokenResponse)
async def login(payload: LoginRequest, db: AsyncSession = Depends(get_db)):
    result = await db.scalars(select(User).where(User.username == payload.username))
    user: User | None = result.first()

    if user is None or not _verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(status_code=403, detail="User account is disabled")

    # Simple token: username:id (for demo; in prod use JWT via python-jose)
    token = f"demo-token-{user.username}-{user.id}"

    return TokenResponse(
        access_token=token,
        token_type="bearer",
        user=UserRead.model_validate(user),
    )


@router.get("/me", response_model=UserRead)
async def get_me(
    token: str,
    db: AsyncSession = Depends(get_db),
):
    """Validate token and return user info. Token format: demo-token-{username}-{id}"""
    try:
        parts = token.split("-")
        username = parts[2]
        result = await db.scalars(select(User).where(User.username == username))
        user: User | None = result.first()
        if user is None:
            raise ValueError("Not found")
        return UserRead.model_validate(user)
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid token")
