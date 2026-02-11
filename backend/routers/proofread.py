"""
内容校对路由 (V1.5)
"""

import asyncio
import json
import logging

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query, BackgroundTasks
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from database import get_db
from models import ProofreadRecord
from routers.auth import get_current_user_id
from schemas import (
    ProofreadListItem, ProofreadDetail,
    StartProofreadFromMinutes, SaveCorrectedText,
    CreateProofreadResponse, SuccessResponse,
)
from services import proofread_service, export_service
from config import StorageConfig

import os

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/proofread", tags=["内容校对"])


# ============ 获取校对记录列表 ============

@router.get("", response_model=list[ProofreadListItem])
def list_proofread(
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    records = (
        db.query(ProofreadRecord)
        .filter(ProofreadRecord.user_id == user_id)
        .order_by(ProofreadRecord.created_at.desc())
        .all()
    )
    return [ProofreadListItem.model_validate(r) for r in records]


# ============ 获取校对详情 ============

@router.get("/{record_id}", response_model=ProofreadDetail)
def get_proofread(
    record_id: int,
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    record = db.query(ProofreadRecord).filter(
        ProofreadRecord.id == record_id,
        ProofreadRecord.user_id == user_id,
    ).first()
    if not record:
        raise HTTPException(404, "校对记录不存在")

    detail = ProofreadDetail.model_validate(record)
    # 将 JSON 字符串解析为对象
    if record.proofread_result:
        try:
            detail.proofread_result = json.loads(record.proofread_result)
        except (json.JSONDecodeError, TypeError):
            detail.proofread_result = []
    else:
        detail.proofread_result = []

    return detail


# ============ 查询校对状态 ============

@router.get("/{record_id}/status")
def get_proofread_status(
    record_id: int,
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    record = db.query(ProofreadRecord).filter(
        ProofreadRecord.id == record_id,
        ProofreadRecord.user_id == user_id,
    ).first()
    if not record:
        raise HTTPException(404, "校对记录不存在")

    return {"status": record.status}


# ============ 从纪要开始校对 ============

@router.post("/from-minutes", response_model=CreateProofreadResponse)
def start_from_minutes(
    req: StartProofreadFromMinutes,
    background_tasks: BackgroundTasks,
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    try:
        record = proofread_service.start_proofread_from_minutes(db, user_id, req.minutes_id)
    except ValueError as e:
        raise HTTPException(400, str(e))

    # 后台执行校对
    background_tasks.add_task(_run_proofread, record.id)

    return CreateProofreadResponse(proofread_id=record.id, status="processing")


# ============ 上传文档开始校对 ============

@router.post("/from-upload", response_model=CreateProofreadResponse)
async def start_from_upload(
    background_tasks: BackgroundTasks,
    doc_file: UploadFile = File(...),
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    filename = doc_file.filename or "未命名文档"
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""

    if ext not in ("doc", "docx", "txt"):
        raise HTTPException(400, f"不支持的文档格式: .{ext}，支持: doc, docx, txt")

    content_bytes = await doc_file.read()

    # 从文件中提取文本
    text_content = ""
    if ext == "txt":
        text_content = content_bytes.decode("utf-8", errors="replace")
    elif ext in ("doc", "docx"):
        try:
            import docx
            import io
            doc = docx.Document(io.BytesIO(content_bytes))
            paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]
            text_content = "\n\n".join(paragraphs)
        except Exception as e:
            logger.error(f"解析 Word 文档失败: {e}")
            raise HTTPException(400, f"无法解析文档: {e}")

    if not text_content.strip():
        raise HTTPException(400, "文档内容为空")

    record = proofread_service.start_proofread_from_upload(db, user_id, filename, text_content)

    # 后台执行校对
    background_tasks.add_task(_run_proofread, record.id)

    return CreateProofreadResponse(proofread_id=record.id, status="processing")


# ============ 保存修正文本 ============

@router.put("/{record_id}", response_model=SuccessResponse)
def save_corrected(
    record_id: int,
    req: SaveCorrectedText,
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    record = db.query(ProofreadRecord).filter(
        ProofreadRecord.id == record_id,
        ProofreadRecord.user_id == user_id,
    ).first()
    if not record:
        raise HTTPException(404, "校对记录不存在")

    record.corrected_text = req.corrected_text
    db.commit()
    return SuccessResponse()


# ============ 导出校对结果 ============

@router.get("/{record_id}/export")
def export_proofread(
    record_id: int,
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    record = db.query(ProofreadRecord).filter(
        ProofreadRecord.id == record_id,
        ProofreadRecord.user_id == user_id,
    ).first()
    if not record:
        raise HTTPException(404, "校对记录不存在")

    if record.status != "completed":
        raise HTTPException(400, "校对尚未完成，无法导出")

    # 导出为 Word
    user_dir = os.path.join(StorageConfig.export_dir, str(user_id))
    os.makedirs(user_dir, exist_ok=True)
    filename = f"proofread_{record.id}.docx"
    output_path = os.path.join(user_dir, filename)

    text = record.corrected_text or record.original_text
    export_service.export_proofread_content(record.title, text, output_path)

    download_name = f"{record.title}.docx"
    return FileResponse(
        output_path,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        filename=download_name,
    )


# ============ 后台任务辅助 ============

def _run_proofread(record_id: int):
    """在后台线程中执行校对"""
    from database import SessionLocal
    db = SessionLocal()
    try:
        proofread_service.process_proofread(db, record_id)
    finally:
        db.close()
