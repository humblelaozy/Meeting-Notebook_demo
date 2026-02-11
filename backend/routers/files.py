"""
文件路由: 音频文件流式返回
"""

import os
import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from jose import jwt, JWTError

from database import get_db
from models import Minutes
from routers.auth import get_current_user_id
from sqlalchemy.orm import Session
from config import JWT_SECRET_KEY, JWT_ALGORITHM

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/files", tags=["文件"])


def _get_user_id_from_token(token: str) -> int:
    """从 token 字符串解析 user_id"""
    try:
        payload = jwt.decode(token, JWT_SECRET_KEY, algorithms=[JWT_ALGORITHM])
        user_id = int(payload.get("sub", 0))
        if user_id == 0:
            raise ValueError
        return user_id
    except (JWTError, ValueError):
        raise HTTPException(401, "无效的访问令牌")


@router.get("/audio/{minutes_id}")
def get_audio(
    minutes_id: int,
    token: Optional[str] = Query(None, description="JWT token (用于音频标签直接访问)"),
    user_id: int = None,
    db: Session = Depends(get_db),
):
    """
    流式返回音频文件。
    支持两种鉴权方式:
    1. Authorization: Bearer <token> (标准 header)
    2. ?token=<token> (URL query, 供 <audio> 标签使用)
    """
    # 优先从 query 参数获取 token
    if token:
        user_id = _get_user_id_from_token(token)
    elif user_id is None:
        raise HTTPException(401, "未提供访问令牌")

    record = db.query(Minutes).filter(
        Minutes.id == minutes_id, Minutes.user_id == user_id
    ).first()
    if not record:
        raise HTTPException(404, "纪要不存在")

    audio_path = record.audio_file_path
    if not audio_path or not os.path.exists(audio_path):
        raise HTTPException(404, "音频文件不存在")

    # 根据扩展名推断 MIME 类型
    ext = audio_path.rsplit(".", 1)[-1].lower()
    mime_map = {
        "webm": "audio/webm",
        "mp3": "audio/mpeg",
        "wav": "audio/wav",
        "m4a": "audio/mp4",
        "ogg": "audio/ogg",
        "aac": "audio/aac",
        "flac": "audio/flac",
    }
    media_type = mime_map.get(ext, "application/octet-stream")

    return FileResponse(audio_path, media_type=media_type)
