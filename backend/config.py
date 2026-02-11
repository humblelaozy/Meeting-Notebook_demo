"""
全局配置：从 model_config.yaml 和 prompts_config.yaml 加载配置
"""

import os
import yaml

BASE_DIR = os.path.dirname(os.path.abspath(__file__))


def _load_yaml(filename: str) -> dict:
    path = os.path.join(BASE_DIR, filename)
    with open(path, "r", encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


# 加载配置
_model_cfg = _load_yaml("model_config.yaml")
_prompts_cfg = _load_yaml("prompts_config.yaml")


# ============ DeepSeek LLM ============
class DeepSeekConfig:
    api_key: str = _model_cfg.get("deepseek", {}).get("api_key", "")
    base_url: str = _model_cfg.get("deepseek", {}).get("base_url", "https://api.deepseek.com")
    model: str = _model_cfg.get("deepseek", {}).get("model", "deepseek-chat")
    temperature: float = _model_cfg.get("deepseek", {}).get("temperature", 0.3)
    top_p: float = _model_cfg.get("deepseek", {}).get("top_p", 0.9)
    max_tokens: int = _model_cfg.get("deepseek", {}).get("max_tokens", 8192)
    frequency_penalty: float = _model_cfg.get("deepseek", {}).get("frequency_penalty", 0.3)
    presence_penalty: float = _model_cfg.get("deepseek", {}).get("presence_penalty", 0.1)
    stream: bool = _model_cfg.get("deepseek", {}).get("stream", False)
    request_timeout: int = _model_cfg.get("deepseek", {}).get("request_timeout", 120)
    max_retries: int = _model_cfg.get("deepseek", {}).get("max_retries", 3)
    retry_base_delay: int = _model_cfg.get("deepseek", {}).get("retry_base_delay", 2)


# ============ 讯飞 ASR ============
class XfyunASRConfig:
    appid: str = _model_cfg.get("xfyun_asr", {}).get("appid", "")
    api_key: str = _model_cfg.get("xfyun_asr", {}).get("api_key", "")
    api_secret: str = _model_cfg.get("xfyun_asr", {}).get("api_secret", "")
    ws_url: str = _model_cfg.get("xfyun_asr", {}).get("ws_url", "wss://office-api-ast-dx.iflyaisol.com/v1/ws")
    lang: str = _model_cfg.get("xfyun_asr", {}).get("lang", "cn")
    punc: str = _model_cfg.get("xfyun_asr", {}).get("punc", "1")
    role_type: int = _model_cfg.get("xfyun_asr", {}).get("role_type", 2)
    vad_mdn: int = _model_cfg.get("xfyun_asr", {}).get("vad_mdn", 2)
    pd: str = _model_cfg.get("xfyun_asr", {}).get("pd", "")
    frame_size: int = _model_cfg.get("xfyun_asr", {}).get("frame_size", 1280)
    frame_interval: int = _model_cfg.get("xfyun_asr", {}).get("frame_interval", 40)
    connect_timeout: int = _model_cfg.get("xfyun_asr", {}).get("connect_timeout", 10)
    max_reconnect: int = _model_cfg.get("xfyun_asr", {}).get("max_reconnect", 1)


# ============ 音频 ============
class AudioConfig:
    allowed_formats: list = _model_cfg.get("audio", {}).get("allowed_formats", ["mp3", "wav", "webm"])
    max_file_size_mb: int = _model_cfg.get("audio", {}).get("max_file_size_mb", 500)
    pcm_sample_rate: int = _model_cfg.get("audio", {}).get("pcm_sample_rate", 16000)
    pcm_sample_width: int = _model_cfg.get("audio", {}).get("pcm_sample_width", 2)
    pcm_channels: int = _model_cfg.get("audio", {}).get("pcm_channels", 1)


# ============ 存储路径 ============
class StorageConfig:
    audio_dir: str = os.path.join(BASE_DIR, _model_cfg.get("storage", {}).get("audio_dir", "data/audio"))
    upload_dir: str = os.path.join(BASE_DIR, _model_cfg.get("storage", {}).get("upload_dir", "data/uploads"))
    export_dir: str = os.path.join(BASE_DIR, _model_cfg.get("storage", {}).get("export_dir", "data/exports"))
    database_path: str = os.path.join(BASE_DIR, _model_cfg.get("storage", {}).get("database_path", "data/smart_minutes.db"))


# ============ Prompts ============
class PromptsConfig:
    generate_system: str = _prompts_cfg.get("generate", {}).get("system_prompt", "")
    regenerate_system: str = _prompts_cfg.get("regenerate", {}).get("system_prompt", "")
    regenerate_user_prefix: str = _prompts_cfg.get("regenerate", {}).get("user_prefix", "")
    title_system: str = _prompts_cfg.get("title", {}).get("system_prompt", "")
    proofread_system: str = _prompts_cfg.get("proofread", {}).get("system_prompt", "")


# ============ JWT ============
JWT_SECRET_KEY = "smart-minutes-secret-key-change-in-production"
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_HOURS = 8


def ensure_dirs():
    """确保所有存储目录存在"""
    for d in [StorageConfig.audio_dir, StorageConfig.upload_dir, StorageConfig.export_dir]:
        os.makedirs(d, exist_ok=True)
    # 确保数据库目录存在
    os.makedirs(os.path.dirname(StorageConfig.database_path), exist_ok=True)
