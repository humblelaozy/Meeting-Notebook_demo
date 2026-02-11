"""
智能纪要系统 - 后端入口
FastAPI + Uvicorn
"""

import logging
import os
import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import ensure_dirs
from database import init_db, SessionLocal
from routers import auth, minutes, files, proofread

# ============ 日志配置 ============
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)

# ============ 创建 FastAPI 实例 ============
app = FastAPI(
    title="智能纪要系统 API",
    description="AI驱动的会议纪要生成系统",
    version="1.0.0",
)

# ============ CORS 中间件 ============
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ============ 注册路由 ============
# 所有路由统一添加 /api 前缀
app.include_router(auth.router,    prefix="/api")
app.include_router(minutes.router, prefix="/api")
app.include_router(files.router,      prefix="/api")
app.include_router(proofread.router,  prefix="/api")


# ============ 启动事件 ============
@app.on_event("startup")
def on_startup():
    logger.info("========================================")
    logger.info("  智能纪要系统 后端启动中...")
    logger.info("========================================")

    # 1. 确保存储目录存在
    ensure_dirs()
    logger.info("存储目录已就绪")

    # 2. 初始化数据库
    init_db()
    logger.info("数据库初始化完成")

    # 3. 预置 admin 测试账号
    db = SessionLocal()
    try:
        auth.ensure_admin_user(db)
        logger.info("管理员账号已就绪 (admin / 123456)")
    finally:
        db.close()

    logger.info("========================================")
    logger.info("  后端启动完成!")
    logger.info("  API 文档: http://localhost:8000/docs")
    logger.info("========================================")


# ============ 健康检查 ============
@app.get("/api/health")
def health():
    return {"status": "ok", "service": "smart-minutes-backend"}


# ============ 入口 ============
if __name__ == "__main__":
    port = int(os.getenv("PORT", "8001"))
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=port,
        reload=True,
        log_level="info",
    )
