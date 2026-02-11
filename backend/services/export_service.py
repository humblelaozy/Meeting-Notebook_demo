"""
Word 文档导出服务: 将纪要内容或对话文本导出为 .docx
"""

import json
import os
import re
import logging
from typing import List, Dict

from docx import Document
from docx.shared import Pt, Inches, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH

from config import StorageConfig

logger = logging.getLogger(__name__)


def _strip_html(html: str) -> str:
    """简单地将 HTML 标签去除, 保留纯文本"""
    text = re.sub(r"<br\s*/?>", "\n", html)
    text = re.sub(r"</p>|</div>|</li>|</h[1-6]>", "\n", text)
    text = re.sub(r"<[^>]+>", "", text)
    text = re.sub(r"&nbsp;", " ", text)
    text = re.sub(r"&amp;", "&", text)
    text = re.sub(r"&lt;", "<", text)
    text = re.sub(r"&gt;", ">", text)
    # 合并多余空行
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _add_html_to_doc(doc: Document, html_content: str):
    """将 HTML 内容以纯文本段落方式写入 Word (MVP简化版)"""
    text = _strip_html(html_content)
    for line in text.split("\n"):
        line = line.strip()
        if not line:
            continue
        # 判断标题级别
        if line.startswith("# "):
            p = doc.add_heading(line[2:], level=1)
        elif line.startswith("## "):
            p = doc.add_heading(line[3:], level=2)
        elif line.startswith("### "):
            p = doc.add_heading(line[4:], level=3)
        elif line.startswith("- ") or line.startswith("• "):
            doc.add_paragraph(line[2:], style="List Bullet")
        else:
            doc.add_paragraph(line)


def export_minutes_content(title: str, html_content: str, output_path: str):
    """导出纪要内容为 Word 文档"""
    doc = Document()

    # 标题
    heading = doc.add_heading(title, level=0)
    heading.alignment = WD_ALIGN_PARAGRAPH.CENTER

    doc.add_paragraph("")  # 空行

    # 正文
    _add_html_to_doc(doc, html_content)

    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    doc.save(output_path)
    logger.info(f"纪要 Word 导出完成: {output_path}")


def export_dialogue_text(title: str, dialogue_json: str, output_path: str):
    """导出对话文本为 Word 文档"""
    doc = Document()

    heading = doc.add_heading(f"{title} - 对话文本", level=0)
    heading.alignment = WD_ALIGN_PARAGRAPH.CENTER

    doc.add_paragraph("")

    # 解析对话 JSON
    try:
        data = json.loads(dialogue_json) if isinstance(dialogue_json, str) else dialogue_json
        segments = data.get("segments", [])
    except (json.JSONDecodeError, AttributeError):
        segments = []

    if not segments:
        doc.add_paragraph("（暂无对话文本）")
    else:
        for seg in segments:
            speaker = seg.get("speaker_name") or seg.get("speaker", "Unknown")
            start_ms = seg.get("start_time", 0)
            minutes = start_ms // 60000
            seconds = (start_ms % 60000) // 1000
            timestamp = f"{minutes:02d}:{seconds:02d}"
            text = seg.get("text", "")

            # 时间戳 + 说话人
            p = doc.add_paragraph()
            run = p.add_run(f"[{timestamp}] {speaker}")
            run.bold = True
            run.font.size = Pt(10)
            run.font.color.rgb = None  # 默认颜色

            # 文本内容
            doc.add_paragraph(text)

    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    doc.save(output_path)
    logger.info(f"对话文本 Word 导出完成: {output_path}")


def export_proofread_content(title: str, text_content: str, output_path: str):
    """导出校对后的文本为 Word 文档"""
    doc = Document()

    heading = doc.add_heading(title, level=0)
    heading.alignment = WD_ALIGN_PARAGRAPH.CENTER

    doc.add_paragraph("")

    # 按段落写入
    for line in text_content.split("\n"):
        line = line.strip()
        if not line:
            continue
        doc.add_paragraph(line)

    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    doc.save(output_path)
    logger.info(f"校对文档 Word 导出完成: {output_path}")
