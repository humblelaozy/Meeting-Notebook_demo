"""
SQLAlchemy ORM 模型定义
"""

from datetime import datetime
from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, ForeignKey
from database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, autoincrement=True)
    username = Column(String(50), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class Minutes(Base):
    __tablename__ = "minutes"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    title = Column(String(200), nullable=False, default="未命名纪要")
    audio_file_path = Column(String(500), nullable=False, default="")
    dialogue_text = Column(Text, default="")           # JSON 字符串
    minutes_content = Column(Text, default="")          # 富文本 HTML
    classification_level = Column(String(20), default="unset")
    classification_confirmed = Column(Boolean, default=False)
    duration = Column(Integer, default=0)                # 音频时长(秒)
    status = Column(String(20), default="processing")    # processing/transcribing/generating/completed/failed
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)


class ProofreadRecord(Base):
    __tablename__ = "proofreading_records"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    source_type = Column(String(20), nullable=False)          # minutes / upload
    source_id = Column(Integer, nullable=True)                 # 关联纪要ID（source_type=minutes时）
    title = Column(String(200), default="未命名校对")
    original_text = Column(Text, default="")                   # 原始文本
    proofread_result = Column(Text, default="")                # 校对结果 JSON
    corrected_text = Column(Text, default="")                  # 用户修正后的文本
    status = Column(String(20), default="pending")             # pending/processing/completed/failed
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
