"""
纪要业务逻辑: 编排 ASR + LLM 的完整流水线
"""

import json
import logging
from typing import Optional, List, Dict
from sqlalchemy.orm import Session

from models import Minutes
from services import asr_service, llm_service

logger = logging.getLogger(__name__)


def format_dialogue_for_llm(segments: List[Dict]) -> str:
    """将 ASR 转写结果格式化为 LLM 可读的对话文本"""
    lines = []
    for seg in segments:
        speaker = seg.get("speaker_name") or seg.get("speaker", "Unknown")
        start_ms = seg.get("start_time", 0)
        minutes = start_ms // 60000
        seconds = (start_ms % 60000) // 1000
        timestamp = f"{minutes:02d}:{seconds:02d}"
        text = seg.get("text", "")
        lines.append(f"[{timestamp}] {speaker}: {text}")
    return "\n".join(lines)


async def process_audio_pipeline(db: Session, minutes_id: int, audio_path: str):
    """
    完整的音频处理流水线:
    1. ASR 转写
    2. LLM 生成纪要
    3. 更新数据库

    此函数设计为后台任务调用
    """
    record = db.query(Minutes).filter(Minutes.id == minutes_id).first()
    if not record:
        logger.error(f"纪要记录不存在: {minutes_id}")
        return

    try:
        # ===== 阶段1: ASR 转写 =====
        record.status = "transcribing"
        db.commit()
        logger.info(f"[{minutes_id}] 开始 ASR 转写")

        segments = await asr_service.transcribe_audio(audio_path)
        dialogue_data = {"segments": segments}
        record.dialogue_text = json.dumps(dialogue_data, ensure_ascii=False)

        # 获取音频时长
        duration = asr_service.get_audio_duration(audio_path)
        if duration > 0:
            record.duration = duration

        db.commit()
        logger.info(f"[{minutes_id}] ASR 转写完成, {len(segments)} 段")

        # ===== 阶段2: LLM 生成纪要 =====
        record.status = "generating"
        db.commit()
        logger.info(f"[{minutes_id}] 开始 LLM 纪要生成")

        dialogue_text_str = format_dialogue_for_llm(segments)
        title, html_content = llm_service.generate_minutes(dialogue_text_str)

        record.title = title
        record.minutes_content = html_content
        record.status = "completed"
        db.commit()
        logger.info(f"[{minutes_id}] 纪要生成完成: {title}")

    except Exception as e:
        logger.error(f"[{minutes_id}] 处理失败: {e}")
        record.status = "failed"
        db.commit()


def regenerate(db: Session, minutes_id: int, user_prompt: Optional[str] = None) -> tuple:
    """
    重新生成纪要 (同步调用, 因为对话文本已经存在, 只需调 LLM)
    Returns: (title, html_content)
    """
    record = db.query(Minutes).filter(Minutes.id == minutes_id).first()
    if not record:
        raise ValueError("纪要记录不存在")

    # 解析已有对话文本
    try:
        dialogue_data = json.loads(record.dialogue_text) if record.dialogue_text else {}
    except json.JSONDecodeError:
        dialogue_data = {}

    segments = dialogue_data.get("segments", [])
    if not segments:
        raise ValueError("该纪要无对话文本，无法重新生成")

    dialogue_text_str = format_dialogue_for_llm(segments)
    title, html_content = llm_service.regenerate_minutes(dialogue_text_str, user_prompt)

    # 更新数据库
    record.title = title
    record.minutes_content = html_content
    db.commit()

    return title, html_content
