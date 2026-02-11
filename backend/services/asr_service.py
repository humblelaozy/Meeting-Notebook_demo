"""
讯飞实时语音转写大模型 WebSocket 服务封装
适配 office-api-ast-dx.iflyaisol.com 接口
"""

import asyncio
import base64
import hashlib
import hmac
import json
import time
import uuid as uuid_lib
import logging
from datetime import datetime, timezone, timedelta
from typing import List, Dict, Any
from urllib.parse import quote

import websockets
from pydub import AudioSegment

from config import XfyunASRConfig, AudioConfig

logger = logging.getLogger(__name__)


# ============ 鉴权 ============

def _generate_utc_string() -> str:
    """生成讯飞要求的 UTC 时间字符串，格式: 2025-09-04T15:38:07+0800"""
    tz = timezone(timedelta(hours=8))
    now = datetime.now(tz)
    return now.strftime("%Y-%m-%dT%H:%M:%S+0800")


def _generate_signature(params: dict, api_secret: str) -> str:
    """
    生成签名:
    1. 将所有参数按参数名升序排序
    2. 对键和值分别 URL 编码
    3. 按 key=value& 拼接，去掉最后的 &
    4. 用 api_secret 做 HMAC-SHA1，再 Base64 编码
    """
    # 按 key 升序排序
    sorted_keys = sorted(params.keys())
    parts = []
    for key in sorted_keys:
        encoded_key = quote(str(key), safe='')
        encoded_value = quote(str(params[key]), safe='')
        parts.append(f"{encoded_key}={encoded_value}")
    base_string = "&".join(parts)

    # HMAC-SHA1 签名
    signature = hmac.new(
        api_secret.encode("utf-8"),
        base_string.encode("utf-8"),
        hashlib.sha1,
    ).digest()

    return base64.b64encode(signature).decode("utf-8")


def _build_ws_url() -> str:
    """构建带鉴权参数的 WebSocket URL（大模型版）"""
    cfg = XfyunASRConfig

    utc_str = _generate_utc_string()
    req_uuid = str(uuid_lib.uuid4())

    # 基础参数（不含 signature）
    params = {
        "appId": cfg.appid,
        "accessKeyId": cfg.api_key,
        "utc": utc_str,
        "uuid": req_uuid,
        "lang": "autodialect",
        "audio_encode": "pcm_s16le",
        "samplerate": str(AudioConfig.pcm_sample_rate),
    }

    # 可选参数
    if cfg.role_type:
        params["role_type"] = str(cfg.role_type)
    if cfg.pd:
        params["pd"] = cfg.pd
    if cfg.vad_mdn:
        params["eng_vad_mdn"] = str(cfg.vad_mdn)

    # 生成签名
    signature = _generate_signature(params, cfg.api_secret)

    # 将 signature 加入参数
    params["signature"] = signature

    # 构建 URL（所有参数都需要 URL 编码）
    query_parts = []
    for key, value in params.items():
        query_parts.append(f"{quote(key, safe='')}={quote(str(value), safe='')}")
    query = "&".join(query_parts)

    base_url = cfg.ws_url.rstrip("/")
    # 确保使用正确的路径
    if "/ast/communicate/v1" not in base_url:
        base_url = base_url.rsplit("/v1", 1)[0] + "/ast/communicate/v1"

    return f"{base_url}?{query}"


# ============ 音频处理 ============

def convert_to_pcm(audio_path: str) -> bytes:
    """将任意音频格式转换为讯飞要求的 PCM 格式"""
    audio = AudioSegment.from_file(audio_path)
    audio = audio.set_frame_rate(AudioConfig.pcm_sample_rate)
    audio = audio.set_sample_width(AudioConfig.pcm_sample_width)
    audio = audio.set_channels(AudioConfig.pcm_channels)
    return audio.raw_data


def get_audio_duration(audio_path: str) -> int:
    """获取音频时长(秒)"""
    try:
        audio = AudioSegment.from_file(audio_path)
        return int(len(audio) / 1000)
    except Exception:
        return 0


# ============ 结果解析 ============

def _parse_result(data: dict) -> List[Dict[str, Any]]:
    """
    解析大模型版转写结果
    
    大模型版的结果结构:
    - data.cn.st.type: "0" = 最终确定结果, "1" = 中间结果
    - data.cn.st.bg / ed: 开始/结束时间
    - data.cn.st.rt[].ws[].cw[].w: 词文本
    - data.cn.st.rt[].ws[].cw[].rl: 角色标识 (role_type=2 时)
    """
    results = []

    if not data or not isinstance(data, dict):
        return results

    cn = data.get("cn", {})
    st = cn.get("st", {})

    # 只取最终确定结果 (type="0" 在大模型版中)
    result_type = str(st.get("type", "1"))
    if result_type != "0":
        return results

    bg = int(st.get("bg", 0))
    ed = int(st.get("ed", 0))

    # 拼接文本，同时收集角色信息
    text_parts = []
    current_speaker = "0"

    for rt in st.get("rt", []):
        for ws in rt.get("ws", []):
            for cw in ws.get("cw", []):
                word = cw.get("w", "")
                rl = cw.get("rl", 0)
                wp = cw.get("wp", "n")

                # 角色切换：rl > 0 表示切换到新说话人
                if rl and int(rl) > 0:
                    current_speaker = str(rl)

                # 跳过顺滑词(s)和分段标识(g)，保留普通词(n)和标点(p)
                if wp in ("n", "p"):
                    text_parts.append(word)

    text = "".join(text_parts).strip()
    if not text:
        return results

    results.append({
        "speaker": f"Speaker{int(current_speaker) if current_speaker != '0' else 1}",
        "start_time": bg,
        "end_time": ed,
        "text": text,
    })

    return results


# ============ 主流程 ============

async def transcribe_audio(audio_path: str) -> List[Dict[str, Any]]:
    """
    执行完整的音频转写流程:
    1. 将音频转为 PCM
    2. 通过 WebSocket 发送至讯飞大模型
    3. 收集并返回转写结果

    Returns:
        segments 列表: [{"speaker": "Speaker1", "start_time": 820, "end_time": 3120, "text": "..."}]
    """
    cfg = XfyunASRConfig
    logger.info(f"开始转写音频: {audio_path}")

    # 1. 转 PCM
    try:
        pcm_data = convert_to_pcm(audio_path)
        logger.info(f"PCM 转换完成, 大小: {len(pcm_data)} bytes")
    except Exception as e:
        logger.error(f"音频转 PCM 失败: {e}")
        raise RuntimeError(f"音频格式转换失败: {e}")

    # 2. 构建 URL 并连接 WebSocket
    ws_url = _build_ws_url()
    logger.info(f"连接讯飞大模型 ASR WebSocket...")

    segments: List[Dict] = []
    session_id = str(uuid_lib.uuid4())

    try:
        async with websockets.connect(
            ws_url,
            close_timeout=cfg.connect_timeout,
            max_size=10 * 1024 * 1024,  # 10MB
        ) as ws:
            # 检查握手结果
            greeting = await asyncio.wait_for(ws.recv(), timeout=15)
            greeting_data = json.loads(greeting)

            # 大模型版握手成功返回 action: "started"
            action = greeting_data.get("action", "")
            code = greeting_data.get("code", "")

            if action == "error" or (code and code != "0"):
                raise RuntimeError(f"讯飞 WebSocket 握手失败: {greeting_data}")

            logger.info(f"讯飞大模型 WebSocket 连接成功, sid: {greeting_data.get('sid', 'N/A')}")

            # 3. 按帧发送 PCM 数据
            frame_size = cfg.frame_size
            interval = cfg.frame_interval / 1000.0
            offset = 0
            total = len(pcm_data)

            async def send_audio():
                nonlocal offset
                while offset < total:
                    end = min(offset + frame_size, total)
                    await ws.send(pcm_data[offset:end])
                    offset = end
                    await asyncio.sleep(interval)
                # 发送结束标识（大模型版需带 sessionId）
                end_msg = json.dumps({"end": True, "sessionId": session_id})
                await ws.send(end_msg)
                logger.info("音频数据发送完毕")

            async def recv_results():
                while True:
                    try:
                        msg = await asyncio.wait_for(ws.recv(), timeout=60)
                        result = json.loads(msg)

                        msg_type = result.get("msg_type", result.get("action", ""))

                        if msg_type == "error" or result.get("action") == "error":
                            logger.error(f"讯飞转写错误: {result}")
                            break

                        if msg_type == "result" or result.get("action") == "result":
                            # 大模型版: data 直接是对象
                            data = result.get("data", {})
                            if isinstance(data, str):
                                try:
                                    data = json.loads(data)
                                except json.JSONDecodeError:
                                    continue

                            parsed = _parse_result(data)
                            segments.extend(parsed)

                            # 检查是否为最后一帧
                            if data.get("ls") is True:
                                logger.info("收到最后一帧结果")
                                break

                    except asyncio.TimeoutError:
                        logger.warning("接收超时，结束接收")
                        break
                    except websockets.ConnectionClosed:
                        logger.info("WebSocket 连接已关闭")
                        break

            # 并发执行发送和接收
            await asyncio.gather(send_audio(), recv_results())

    except websockets.exceptions.InvalidStatusCode as e:
        logger.error(f"讯飞 WebSocket 连接被拒绝 (HTTP {e.status_code}): {e}")
        raise RuntimeError(f"语音转写服务连接失败 (HTTP {e.status_code})")
    except Exception as e:
        logger.error(f"讯飞 ASR 调用异常: {e}")
        raise RuntimeError(f"语音转写服务异常: {e}")

    # 按开始时间排序
    segments.sort(key=lambda x: x["start_time"])
    logger.info(f"转写完成，共 {len(segments)} 个段落")
    return segments
