"""
DeepSeek 大语言模型调用封装 (兼容 OpenAI SDK)
"""

import re
import time
import logging
from typing import Optional

from openai import OpenAI

from config import DeepSeekConfig, PromptsConfig

logger = logging.getLogger(__name__)

_client: Optional[OpenAI] = None


def _get_client() -> OpenAI:
    global _client
    if _client is None:
        _client = OpenAI(
            api_key=DeepSeekConfig.api_key,
            base_url=DeepSeekConfig.base_url,
            timeout=DeepSeekConfig.request_timeout,
            max_retries=DeepSeekConfig.max_retries,
        )
    return _client


def _call_llm(system_prompt: str, user_content: str) -> str:
    """底层 LLM 调用，带重试"""
    client = _get_client()
    cfg = DeepSeekConfig

    for attempt in range(cfg.max_retries):
        try:
            response = client.chat.completions.create(
                model=cfg.model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_content},
                ],
                temperature=cfg.temperature,
                top_p=cfg.top_p,
                max_tokens=cfg.max_tokens,
                frequency_penalty=cfg.frequency_penalty,
                presence_penalty=cfg.presence_penalty,
                stream=False,
            )
            content = response.choices[0].message.content or ""
            logger.info(
                f"LLM 调用成功, tokens: "
                f"in={response.usage.prompt_tokens}, "
                f"out={response.usage.completion_tokens}"
            )
            return content.strip()

        except Exception as e:
            logger.warning(f"LLM 调用失败 (第{attempt+1}次): {e}")
            if attempt < cfg.max_retries - 1:
                delay = cfg.retry_base_delay * (2 ** attempt)
                time.sleep(delay)
            else:
                raise RuntimeError(f"LLM 调用失败，已重试{cfg.max_retries}次: {e}")


def _extract_title(content: str) -> str:
    """从 LLM 输出中提取标题 (取第一行 # 后的内容)"""
    for line in content.split("\n"):
        line = line.strip()
        if line.startswith("# "):
            return line[2:].strip()
    return "未命名纪要"


def _md_to_html(md_text: str) -> str:
    """将 Markdown 转为 HTML (供富文本编辑器使用)"""
    try:
        import markdown
        return markdown.markdown(md_text, extensions=["tables", "fenced_code"])
    except ImportError:
        # 简单回退：保留原文
        return f"<pre>{md_text}</pre>"


def generate_minutes(dialogue_text: str) -> tuple:
    """
    首次纪要生成

    Args:
        dialogue_text: 格式化后的对话文本字符串

    Returns:
        (title, html_content)
    """
    logger.info("开始首次纪要生成")
    system_prompt = PromptsConfig.generate_system
    md_content = _call_llm(system_prompt, dialogue_text)
    title = _extract_title(md_content)
    html_content = _md_to_html(md_content)
    return title, html_content


def regenerate_minutes(dialogue_text: str, user_prompt: Optional[str] = None) -> tuple:
    """
    重新生成纪要

    Args:
        dialogue_text: 格式化后的对话文本字符串
        user_prompt: 用户自定义 Prompt (可为空)

    Returns:
        (title, html_content)
    """
    logger.info(f"重新生成纪要, user_prompt={'有' if user_prompt else '无'}")
    system_prompt = PromptsConfig.regenerate_system

    if user_prompt:
        user_content = (
            PromptsConfig.regenerate_user_prefix
            + user_prompt
            + "\n\n---\n\n以下是会议对话文本：\n\n"
            + dialogue_text
        )
    else:
        user_content = dialogue_text

    md_content = _call_llm(system_prompt, user_content)
    title = _extract_title(md_content)
    html_content = _md_to_html(md_content)
    return title, html_content
