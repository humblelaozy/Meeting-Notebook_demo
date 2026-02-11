"""
内容校对服务 (V1.5)
调用 LLM 对文本逐段进行审校分析
"""

import json
import logging
from typing import List, Optional

from sqlalchemy.orm import Session

from config import PromptsConfig
from models import ProofreadRecord, Minutes
from services.llm_service import _call_llm

logger = logging.getLogger(__name__)


def _split_paragraphs(text: str) -> List[str]:
    """将文本按段落拆分（双换行或单换行非空行）"""
    # 先按双换行拆，如果只有一段再按单换行拆
    paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
    if len(paragraphs) <= 1 and "\n" in text:
        paragraphs = [p.strip() for p in text.split("\n") if p.strip()]
    return paragraphs


def _strip_html(html_content: str) -> str:
    """简单去除 HTML 标签，提取纯文本"""
    import re
    text = re.sub(r"<br\s*/?>", "\n", html_content)
    text = re.sub(r"</p>|</div>|</li>|</h[1-6]>", "\n", text)
    text = re.sub(r"<[^>]+>", "", text)
    text = re.sub(r"&nbsp;", " ", text)
    text = re.sub(r"&amp;", "&", text)
    text = re.sub(r"&lt;", "<", text)
    text = re.sub(r"&gt;", ">", text)
    # 清理多余空行
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _build_proofread_input(paragraphs: List[str]) -> str:
    """构建送入 LLM 的校对输入文本"""
    lines = []
    for i, p in enumerate(paragraphs):
        lines.append(f"【第{i + 1}段】\n{p}")
    return "\n\n".join(lines)


def _parse_proofread_result(raw: str) -> list:
    """解析 LLM 输出的 JSON 结果"""
    # 去掉可能存在的 markdown 代码块标记
    text = raw.strip()
    if text.startswith("```"):
        # 去掉首行和末行
        lines = text.split("\n")
        if lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        text = "\n".join(lines)

    try:
        result = json.loads(text)
        if isinstance(result, list):
            return result
    except json.JSONDecodeError:
        logger.warning(f"校对结果 JSON 解析失败, 尝试修复...")
        # 尝试提取 [ ... ] 部分
        import re
        match = re.search(r"\[.*\]", text, re.DOTALL)
        if match:
            try:
                return json.loads(match.group())
            except json.JSONDecodeError:
                pass

    logger.error("校对结果无法解析为有效 JSON")
    return []


def proofread_text(text: str) -> list:
    """
    对文本进行逐段校对

    Args:
        text: 待校对的纯文本

    Returns:
        list: 校对结果 JSON 数组
    """
    paragraphs = _split_paragraphs(text)
    if not paragraphs:
        return []

    logger.info(f"开始内容校对, 共 {len(paragraphs)} 段")
    user_content = _build_proofread_input(paragraphs)
    system_prompt = PromptsConfig.proofread_system

    raw_result = _call_llm(system_prompt, user_content)
    result = _parse_proofread_result(raw_result)

    # 确保每段都有对应结果
    if len(result) < len(paragraphs):
        for i in range(len(result), len(paragraphs)):
            result.append({
                "paragraph_index": i,
                "original": paragraphs[i],
                "has_issues": False,
                "suggestions": [],
                "corrected": paragraphs[i],
            })

    logger.info(f"校对完成, 有问题段落: {sum(1 for r in result if r.get('has_issues'))}/{len(result)}")
    return result


def start_proofread_from_minutes(db: Session, user_id: int, minutes_id: int) -> ProofreadRecord:
    """从已有纪要开始校对"""
    minutes = db.query(Minutes).filter(
        Minutes.id == minutes_id,
        Minutes.user_id == user_id,
    ).first()
    if not minutes:
        raise ValueError("纪要不存在")

    # 提取纪要内容纯文本
    original_text = _strip_html(minutes.minutes_content or "")
    if not original_text:
        raise ValueError("纪要内容为空，无法校对")

    record = ProofreadRecord(
        user_id=user_id,
        source_type="minutes",
        source_id=minutes_id,
        title=f"{minutes.title} - 校对",
        original_text=original_text,
        status="processing",
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


def start_proofread_from_upload(db: Session, user_id: int, filename: str, text_content: str) -> ProofreadRecord:
    """从上传文档开始校对"""
    title = filename.rsplit(".", 1)[0] if "." in filename else filename
    record = ProofreadRecord(
        user_id=user_id,
        source_type="upload",
        title=f"{title} - 校对",
        original_text=text_content,
        status="processing",
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


def process_proofread(db: Session, record_id: int):
    """执行校对任务（在后台线程中运行）"""
    record = db.query(ProofreadRecord).filter(ProofreadRecord.id == record_id).first()
    if not record:
        logger.error(f"校对记录 {record_id} 不存在")
        return

    try:
        record.status = "processing"
        db.commit()

        result = proofread_text(record.original_text)
        record.proofread_result = json.dumps(result, ensure_ascii=False)

        # 自动生成修正后文本（将所有 corrected 段落拼接）
        corrected_parts = []
        for item in result:
            corrected_parts.append(item.get("corrected", item.get("original", "")))
        record.corrected_text = "\n\n".join(corrected_parts)

        record.status = "completed"
        db.commit()
        logger.info(f"校对记录 {record_id} 处理完成")

    except Exception as e:
        logger.error(f"校对记录 {record_id} 处理失败: {e}")
        record.status = "failed"
        db.commit()
