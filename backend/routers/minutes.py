"""
纪要路由: CRUD + 生成 + 重新生成 + 定密 + 导出
"""

import asyncio
import json
import os
import logging
from typing import Optional
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query, BackgroundTasks
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from database import get_db
from models import Minutes
from routers.auth import get_current_user_id
from schemas import (
    MinutesListItem, PaginatedMinutes, MinutesDetail,
    MinutesStatusResponse, UpdateContentRequest, ClassifyRequest,
    RegenerateRequest, RegenerateResponse, SuccessResponse,
    CreateMinutesResponse,
)
from config import StorageConfig, AudioConfig
from services import minutes_service, export_service
from services.asr_service import get_audio_duration

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/minutes", tags=["纪要"])


# ============ 创建纪要 (上传音频) ============

@router.post("", response_model=CreateMinutesResponse)
async def create_minutes(
    background_tasks: BackgroundTasks,
    audio_file: UploadFile = File(...),
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    # 校验文件格式
    ext = (audio_file.filename or "").rsplit(".", 1)[-1].lower() if audio_file.filename else ""
    if ext not in AudioConfig.allowed_formats:
        raise HTTPException(400, f"不支持的音频格式: .{ext}，支持: {AudioConfig.allowed_formats}")

    # 创建数据库记录
    record = Minutes(
        user_id=user_id,
        title="处理中...",
        status="processing",
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    # 保存音频文件
    user_dir = os.path.join(StorageConfig.audio_dir, str(user_id))
    os.makedirs(user_dir, exist_ok=True)
    audio_path = os.path.join(user_dir, f"{record.id}.{ext}")

    content = await audio_file.read()
    with open(audio_path, "wb") as f:
        f.write(content)

    record.audio_file_path = audio_path

    # 先快速获取时长
    duration = get_audio_duration(audio_path)
    if duration > 0:
        record.duration = duration

    db.commit()
    logger.info(f"音频已保存: {audio_path}, 时长: {duration}s, 创建纪要: {record.id}")

    # 后台启动 ASR + LLM 流水线
    background_tasks.add_task(_run_pipeline, record.id, audio_path)

    return CreateMinutesResponse(minutes_id=record.id, status="processing")


def _run_pipeline(minutes_id: int, audio_path: str):
    """在后台线程中运行异步流水线"""
    from database import SessionLocal
    db = SessionLocal()
    try:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        loop.run_until_complete(minutes_service.process_audio_pipeline(db, minutes_id, audio_path))
        loop.close()
    finally:
        db.close()


# ============ 纪要列表 ============

@router.get("", response_model=PaginatedMinutes)
def list_minutes(
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=50),
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    query = db.query(Minutes).filter(Minutes.user_id == user_id)
    total = query.count()
    items = (
        query
        .order_by(Minutes.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return PaginatedMinutes(
        items=[MinutesListItem.model_validate(i) for i in items],
        total=total,
        page=page,
        page_size=page_size,
    )


# ============ 纪要详情 ============

@router.get("/{minutes_id}", response_model=MinutesDetail)
def get_minutes(
    minutes_id: int,
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    record = db.query(Minutes).filter(
        Minutes.id == minutes_id, Minutes.user_id == user_id
    ).first()
    if not record:
        raise HTTPException(404, "纪要不存在")

    detail = MinutesDetail.model_validate(record)

    # 尝试将 dialogue_text 从 JSON 字符串解析为对象
    if record.dialogue_text:
        try:
            detail.dialogue_text = json.loads(record.dialogue_text)
        except (json.JSONDecodeError, TypeError):
            detail.dialogue_text = record.dialogue_text

    return detail


# ============ 查询生成状态 ============

@router.get("/{minutes_id}/status", response_model=MinutesStatusResponse)
def get_status(
    minutes_id: int,
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    record = db.query(Minutes).filter(
        Minutes.id == minutes_id, Minutes.user_id == user_id
    ).first()
    if not record:
        raise HTTPException(404, "纪要不存在")

    msg_map = {
        "processing": "正在上传音频...",
        "transcribing": "正在转写音频...",
        "generating": "正在生成纪要...",
        "completed": "生成完成",
        "failed": "生成失败，请重试",
    }
    return MinutesStatusResponse(
        status=record.status,
        progress_msg=msg_map.get(record.status, ""),
    )


# ============ 保存编辑 ============

@router.put("/{minutes_id}", response_model=SuccessResponse)
def update_content(
    minutes_id: int,
    req: UpdateContentRequest,
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    record = db.query(Minutes).filter(
        Minutes.id == minutes_id, Minutes.user_id == user_id
    ).first()
    if not record:
        raise HTTPException(404, "纪要不存在")

    record.minutes_content = req.minutes_content
    record.updated_at = datetime.utcnow()
    db.commit()
    return SuccessResponse()


# ============ 定密 ============

VALID_LEVELS = {"unset", "secret_1", "secret_2", "secret_3", "non_secret"}

@router.put("/{minutes_id}/classify", response_model=SuccessResponse)
def classify(
    minutes_id: int,
    req: ClassifyRequest,
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    if req.level not in VALID_LEVELS:
        raise HTTPException(400, f"无效密级: {req.level}")

    record = db.query(Minutes).filter(
        Minutes.id == minutes_id, Minutes.user_id == user_id
    ).first()
    if not record:
        raise HTTPException(404, "纪要不存在")

    record.classification_level = req.level
    record.classification_confirmed = req.confirmed
    record.updated_at = datetime.utcnow()
    db.commit()
    return SuccessResponse()


# ============ 重新生成 ============

@router.post("/{minutes_id}/regenerate", response_model=RegenerateResponse)
def regenerate(
    minutes_id: int,
    req: RegenerateRequest,
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    record = db.query(Minutes).filter(
        Minutes.id == minutes_id, Minutes.user_id == user_id
    ).first()
    if not record:
        raise HTTPException(404, "纪要不存在")

    try:
        title, html_content = minutes_service.regenerate(db, minutes_id, req.prompt)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except RuntimeError as e:
        raise HTTPException(502, f"AI服务异常: {e}")

    return RegenerateResponse(minutes_content=html_content, title=title)


# ============ 导出 Word ============

@router.get("/{minutes_id}/export")
def export_word(
    minutes_id: int,
    type: str = Query(..., regex="^(minutes|dialogue)$"),
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    record = db.query(Minutes).filter(
        Minutes.id == minutes_id, Minutes.user_id == user_id
    ).first()
    if not record:
        raise HTTPException(404, "纪要不存在")

    if not record.classification_confirmed:
        raise HTTPException(403, "请先完成定密后再下载")

    # 生成 Word 文件
    user_dir = os.path.join(StorageConfig.export_dir, str(user_id))
    os.makedirs(user_dir, exist_ok=True)
    filename = f"{record.id}_{type}.docx"
    output_path = os.path.join(user_dir, filename)

    if type == "minutes":
        export_service.export_minutes_content(record.title, record.minutes_content, output_path)
    else:
        export_service.export_dialogue_text(record.title, record.dialogue_text, output_path)

    download_name = f"{record.title}_{('纪要内容' if type == 'minutes' else '对话文本')}.docx"
    return FileResponse(
        output_path,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        filename=download_name,
    )
