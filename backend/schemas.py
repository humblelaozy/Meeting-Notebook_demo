"""
Pydantic 请求/响应模型
"""

from datetime import datetime
from typing import Optional, List, Any
from pydantic import BaseModel


# ============ Auth ============

class LoginRequest(BaseModel):
    username: str
    password: str


class UserOut(BaseModel):
    id: int
    username: str

    class Config:
        from_attributes = True


class LoginResponse(BaseModel):
    token: str
    user: UserOut


# ============ Minutes ============

class MinutesListItem(BaseModel):
    id: int
    title: str
    duration: int
    status: str
    classification_level: str
    classification_confirmed: bool
    created_at: datetime

    class Config:
        from_attributes = True


class PaginatedMinutes(BaseModel):
    items: List[MinutesListItem]
    total: int
    page: int
    page_size: int


class MinutesDetail(BaseModel):
    id: int
    user_id: int
    title: str
    audio_file_path: str
    dialogue_text: Any  # JSON string or parsed object
    minutes_content: str
    classification_level: str
    classification_confirmed: bool
    duration: int
    status: str
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class MinutesStatusResponse(BaseModel):
    status: str
    progress_msg: Optional[str] = None


class UpdateContentRequest(BaseModel):
    minutes_content: str


class ClassifyRequest(BaseModel):
    level: str
    confirmed: bool


class RegenerateRequest(BaseModel):
    prompt: Optional[str] = None


class RegenerateResponse(BaseModel):
    minutes_content: str
    title: str


class SuccessResponse(BaseModel):
    success: bool = True


class CreateMinutesResponse(BaseModel):
    minutes_id: int
    status: str


# ============ Proofread ============

class ProofreadListItem(BaseModel):
    id: int
    title: str
    source_type: str
    status: str
    created_at: datetime

    class Config:
        from_attributes = True


class ProofreadDetail(BaseModel):
    id: int
    user_id: int
    source_type: str
    source_id: Optional[int] = None
    title: str
    original_text: str
    proofread_result: Any          # JSON: list of paragraph suggestions
    corrected_text: str
    status: str
    created_at: datetime

    class Config:
        from_attributes = True


class StartProofreadFromMinutes(BaseModel):
    minutes_id: int


class SaveCorrectedText(BaseModel):
    corrected_text: str


class CreateProofreadResponse(BaseModel):
    proofread_id: int
    status: str
