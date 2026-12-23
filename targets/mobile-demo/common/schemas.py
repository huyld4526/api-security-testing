"""Version-neutral request/response contract shared by both API variants."""
from pydantic import BaseModel, ConfigDict, Field


class Credentials(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str = Field(description="Synthetic lab username")
    password: str = Field(description="Synthetic lab password")


class ProfileUpdate(BaseModel):
    """Shared writable shape; v2 rejects privileged property changes."""

    model_config = ConfigDict(extra="forbid")

    email: str | None = None
    role: str | None = None
    is_admin: bool | None = None


class UserResponse(BaseModel):
    """Common response schema; sensitive fields are only emitted by v1."""

    id: int
    username: str
    email: str
    role: str | None = Field(default=None, description="Present in the vulnerable demo response")
    is_admin: bool | None = Field(default=None, description="Present in the vulnerable demo response")
    password: str | None = Field(default=None, description="Deliberately exposed by v1; omitted by v2")


class OrderResponse(BaseModel):
    id: str
    item: str
    total: float
    owner_id: int | None = Field(default=None, description="Present in the vulnerable demo response")


class UserCreated(BaseModel):
    id: int
    username: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class HealthResponse(BaseModel):
    status: str = "ok"


class ErrorResponse(BaseModel):
    detail: str
