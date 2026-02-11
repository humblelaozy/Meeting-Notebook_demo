import { useEffect, useState, useMemo, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  Tabs, Empty, Button, Select, Space, message, Drawer, Input, Alert, Tooltip, Skeleton,
  Progress, Result,
} from 'antd'
import {
  DownloadOutlined, ReloadOutlined, PlayCircleOutlined, PauseCircleOutlined,
  LockOutlined, SaveOutlined, SyncOutlined, CloseCircleOutlined, CheckCircleFilled,
} from '@ant-design/icons'
import {
  getMinutesById, getMinutesList, getMinutesStatus,
  updateMinutesContent, classifyMinutes, regenerateMinutes, exportMinutes,
} from '@/api/minutes'
import type { Minutes, ClassificationLevel, DialogueSegment } from '@/types'
import { ROUTES, CLASSIFICATION_LABELS, TOKEN_KEY } from '@/utils/constants'
import { RichTextEditor } from '@/components/RichTextEditor'
import styles from './MinutesDetail.module.css'

const { TextArea } = Input

/** 未完成的状态集合 */
const PENDING_STATUSES = new Set(['processing', 'transcribing', 'generating'])

const STATUS_MSG: Record<string, string> = {
  processing: '正在上传并处理音频...',
  transcribing: '正在进行语音转写...',
  generating: '正在生成会议纪要...',
}

export function MinutesDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [minutes, setMinutes] = useState<Minutes | null>(null)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<'content' | 'dialogue'>('content')

  // 状态管理
  const [saving, setSaving] = useState(false)
  const [classifying, setClassifying] = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  const [drawerVisible, setDrawerVisible] = useState(false)
  const [prompt, setPrompt] = useState('')
  const [tempLevel, setTempLevel] = useState<ClassificationLevel>('unset')

  // 编辑器内容
  const [editorContent, setEditorContent] = useState('')

  // ===== 音频播放器 =====
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const progressBarRef = useRef<HTMLDivElement | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [audioDuration, setAudioDuration] = useState(0)
  const [playbackRate, setPlaybackRate] = useState(1.0)
  const [audioReady, setAudioReady] = useState(false)

  // 格式化时间 mm:ss
  const formatTime = useCallback((seconds: number) => {
    if (!seconds || !isFinite(seconds)) return '00:00'
    const m = Math.floor(seconds / 60)
    const s = Math.floor(seconds % 60)
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }, [])

  // 初始化音频
  useEffect(() => {
    if (!minutes?.audio_file_path) return

    const audio = new Audio()
    // 构建音频 URL，带上 JWT token 供后端鉴权
    const storedToken = localStorage.getItem(TOKEN_KEY)
    const audioUrl = `/api/files/audio/${minutes.id}${storedToken ? `?token=${encodeURIComponent(storedToken)}` : ''}`
    audio.src = audioUrl
    audio.preload = 'metadata'

    audio.addEventListener('loadedmetadata', () => {
      setAudioDuration(audio.duration)
      setAudioReady(true)
    })

    audio.addEventListener('timeupdate', () => {
      setCurrentTime(audio.currentTime)
    })

    audio.addEventListener('ended', () => {
      setIsPlaying(false)
      setCurrentTime(0)
    })

    audio.addEventListener('error', () => {
      // 音频加载失败时使用纪要记录的 duration
      if (minutes.duration > 0) {
        setAudioDuration(minutes.duration)
      }
      setAudioReady(false)
    })

    audioRef.current = audio

    return () => {
      audio.pause()
      audio.src = ''
      audioRef.current = null
      setIsPlaying(false)
      setAudioReady(false)
    }
  }, [minutes?.id, minutes?.audio_file_path, minutes?.duration])

  // 播放/暂停
  const togglePlay = useCallback(() => {
    const audio = audioRef.current
    if (!audio || !audioReady) {
      message.info('音频加载中或不可用')
      return
    }
    if (isPlaying) {
      audio.pause()
      setIsPlaying(false)
    } else {
      audio.play().then(() => setIsPlaying(true)).catch(() => {
        message.error('音频播放失败')
      })
    }
  }, [isPlaying, audioReady])

  // 变速
  const handleRateChange = useCallback((rate: string) => {
    const r = parseFloat(rate)
    setPlaybackRate(r)
    if (audioRef.current) {
      audioRef.current.playbackRate = r
    }
  }, [])

  // 点击进度条跳转
  const handleProgressClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const bar = progressBarRef.current
    const audio = audioRef.current
    if (!bar || !audio || !audioReady || !audioDuration) return

    const rect = bar.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const newTime = ratio * audioDuration
    audio.currentTime = newTime
    setCurrentTime(newTime)
  }, [audioReady, audioDuration])

  // 跳转到指定时间（对话文本的播放按钮用）
  const seekTo = useCallback((timeMs: number) => {
    const audio = audioRef.current
    if (!audio || !audioReady) {
      message.info('音频加载中或不可用')
      return
    }
    const timeSec = timeMs / 1000
    audio.currentTime = timeSec
    setCurrentTime(timeSec)
    if (!isPlaying) {
      audio.play().then(() => setIsPlaying(true)).catch(() => {})
    }
  }, [audioReady, isPlaying])

  // 进度百分比
  const progressPercent = audioDuration > 0 ? (currentTime / audioDuration) * 100 : 0

  // ===== 状态轮询 =====
  const [pollProgress, setPollProgress] = useState(0)
  const [pollMsg, setPollMsg] = useState('')
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const progressTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const isMountedRef = useRef(true)

  // 清理定时器
  const clearAllTimers = useCallback(() => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current)
      pollTimerRef.current = null
    }
    if (progressTimerRef.current) {
      clearInterval(progressTimerRef.current)
      progressTimerRef.current = null
    }
  }, [])

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      clearAllTimers()
    }
  }, [clearAllTimers])

  // ===== 加载纪要 =====
  const loadMinutes = useCallback(async (minutesId: string) => {
    setLoading(true)
    try {
      const { data } = await getMinutesById(minutesId)
      if (!isMountedRef.current) return
      setMinutes(data)
      setEditorContent(data.minutes_content || '')
      setTempLevel(data.classification_level)

      // 如果还在处理中，启动轮询
      if (PENDING_STATUSES.has(data.status)) {
        startPolling(minutesId, data.status)
      }
    } catch {
      if (isMountedRef.current) setMinutes(null)
    } finally {
      if (isMountedRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!id) return
    clearAllTimers()

    if (id === 'latest') {
      const loadLatest = async () => {
        setLoading(true)
        try {
          const { data } = await getMinutesList({ page: 1, page_size: 1 })
          if (data.items.length > 0) {
            navigate(ROUTES.MINUTES_DETAIL_BY_ID(data.items[0].id), { replace: true })
            return
          }
          setMinutes(null)
        } catch {
          setMinutes(null)
        } finally {
          setLoading(false)
        }
      }
      loadLatest()
    } else {
      loadMinutes(id)
    }

    return () => clearAllTimers()
  }, [id, navigate, loadMinutes, clearAllTimers])

  // ===== 轮询逻辑 =====
  function startPolling(minutesId: string, initialStatus: string) {
    setPollMsg(STATUS_MSG[initialStatus] || '处理中...')
    setPollProgress(0)

    // 模拟进度条递增
    let fakeProgress = 0
    progressTimerRef.current = setInterval(() => {
      fakeProgress += Math.random() * 6 + 2
      if (fakeProgress > 92) fakeProgress = 92
      if (isMountedRef.current) setPollProgress(Math.round(fakeProgress))
    }, 1000)

    // 真实轮询
    const poll = async () => {
      if (!isMountedRef.current) return
      try {
        const { data } = await getMinutesStatus(minutesId)
        if (!isMountedRef.current) return

        const { status, progress_msg } = data
        setPollMsg(progress_msg || STATUS_MSG[status] || '处理中...')

        if (status === 'completed') {
          clearAllTimers()
          setPollProgress(100)
          setPollMsg('生成完成！正在加载...')
          // 1秒后重新加载完整数据
          setTimeout(() => {
            if (isMountedRef.current) {
              loadMinutes(minutesId)
            }
          }, 800)
          return
        }

        if (status === 'failed') {
          clearAllTimers()
          setPollProgress(0)
          setPollMsg('处理失败')
          // 更新本地状态
          setMinutes(prev => prev ? { ...prev, status: 'failed' } : null)
          return
        }

        // 继续轮询
        pollTimerRef.current = setTimeout(poll, 2500)
      } catch {
        // 网络错误时继续轮询
        if (isMountedRef.current) {
          pollTimerRef.current = setTimeout(poll, 5000)
        }
      }
    }

    pollTimerRef.current = setTimeout(poll, 2000)
  }

  // ===== 业务操作 =====
  const handleSave = async () => {
    if (!minutes) return
    setSaving(true)
    try {
      await updateMinutesContent(minutes.id, editorContent)
      message.success('保存成功')
      setMinutes(prev => prev ? { ...prev, minutes_content: editorContent } : null)
    } finally {
      setSaving(false)
    }
  }

  const handleClassify = async () => {
    if (!minutes) return
    if (tempLevel === 'unset') {
      message.warning('请先选择密级')
      return
    }
    setClassifying(true)
    try {
      await classifyMinutes(minutes.id, { level: tempLevel, confirmed: true })
      message.success('定密成功，下载权限已解锁')
      setMinutes(prev => prev ? { ...prev, classification_level: tempLevel, classification_confirmed: true } : null)
    } finally {
      setClassifying(false)
    }
  }

  const handleRegenerate = async () => {
    if (!minutes) return
    setRegenerating(true)
    try {
      const { data } = await regenerateMinutes(minutes.id, prompt)
      setEditorContent(data.minutes_content)
      setMinutes(prev => prev ? { ...prev, minutes_content: data.minutes_content, title: data.title } : null)
      message.success('重新生成成功')
      setDrawerVisible(false)
    } finally {
      setRegenerating(false)
    }
  }

  const handleDownload = async (type: 'minutes' | 'dialogue') => {
    if (!minutes) return
    try {
      const { data } = await exportMinutes(minutes.id, type)
      const url = window.URL.createObjectURL(new Blob([data]))
      const link = document.createElement('a')
      link.href = url
      link.setAttribute('download', `${minutes.title}_${type}.docx`)
      document.body.appendChild(link)
      link.click()
      link.remove()
    } catch {
      message.error('下载失败')
    }
  }

  const dialogueSegments = useMemo(() => {
    if (!minutes?.dialogue_text) return []
    if (typeof minutes.dialogue_text === 'string') return []
    return (minutes.dialogue_text as { segments: DialogueSegment[] }).segments || []
  }, [minutes])

  // ============ 渲染 ============

  if (loading) {
    return (
      <div className={styles.loading}>
        <Skeleton active paragraph={{ rows: 6 }} />
      </div>
    )
  }

  if (!minutes) {
    return <Empty description="暂无纪要或该纪要不存在" className={styles.empty} />
  }

  // ===== 处理中状态 =====
  if (PENDING_STATUSES.has(minutes.status)) {
    return (
      <div className={`${styles.processingWrapper} fade-in`}>
        <div className={styles.processingCard}>
          <SyncOutlined spin className={styles.processingIcon} />
          <h2 className={styles.processingTitle}>{pollMsg || '处理中...'}</h2>
          <Progress
            percent={pollProgress}
            strokeColor={{ '0%': '#2f54eb', '100%': '#597ef7' }}
            strokeWidth={10}
            style={{ maxWidth: 400, margin: '0 auto 20px' }}
          />
          <p className={styles.processingHint}>
            音频正在通过 ASR 转写并由 AI 生成纪要，请耐心等待
          </p>
          <Button type="link" onClick={() => navigate(ROUTES.HOME)}>
            返回首页（后台继续处理）
          </Button>
        </div>
      </div>
    )
  }

  // ===== 失败状态 =====
  if (minutes.status === 'failed') {
    return (
      <div className={`${styles.processingWrapper} fade-in`}>
        <Result
          status="error"
          title="纪要生成失败"
          subTitle="音频处理过程中出现异常，请检查后端日志或重新上传音频。"
          extra={[
            <Button key="home" onClick={() => navigate(ROUTES.HOME)}>
              返回首页
            </Button>,
            <Button key="retry" type="primary" onClick={() => navigate(ROUTES.HOME)}>
              重新上传
            </Button>,
          ]}
        />
      </div>
    )
  }

  const canDownload = minutes.classification_confirmed && minutes.classification_level !== 'unset'

  return (
    <div className={styles.detail}>
      {/* 顶部工具栏 */}
      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft}>
          <Space>
            <LockOutlined />
            <span>定密：</span>
            <Select
              value={tempLevel}
              onChange={setTempLevel}
              style={{ width: 140 }}
              options={Object.entries(CLASSIFICATION_LABELS).map(([value, label]) => ({ value, label }))}
              disabled={minutes.classification_confirmed}
            />
            {!minutes.classification_confirmed ? (
              <Button type="primary" size="small" onClick={handleClassify} loading={classifying}>
                确定
              </Button>
            ) : (
              <Button type="link" size="small" onClick={() => {
                setMinutes(prev => prev ? { ...prev, classification_confirmed: false } : null)
                message.info('已进入修改状态，请重新选择密级')
              }}>
                修改
              </Button>
            )}
          </Space>
        </div>
        <div className={styles.toolbarRight}>
          <Space>
            {activeTab === 'content' && (
              <Button icon={<SaveOutlined />} onClick={handleSave} loading={saving}>
                保存
              </Button>
            )}
            <Tooltip title={!canDownload ? "请先完成定密" : ""}>
              <Button
                icon={<DownloadOutlined />}
                disabled={!canDownload}
                onClick={() => handleDownload(activeTab === 'content' ? 'minutes' : 'dialogue')}
                aria-label="下载当前内容"
              >
                下载{activeTab === 'content' ? '纪要' : '对话'}
              </Button>
            </Tooltip>
            <Button icon={<ReloadOutlined />} onClick={() => setDrawerVisible(true)} aria-label="重新生成纪要">
              重新生成
            </Button>
          </Space>
        </div>
      </div>

      {/* 标题 */}
      <div className={styles.header}>
        <h1 className={styles.title}>{minutes.title}</h1>
        <div className={styles.meta}>
          <span>{new Date(minutes.created_at).toLocaleString()}</span>
          <span className={styles.dot}>·</span>
          <span>{Math.round(minutes.duration / 60)}分钟</span>
          {minutes.status === 'completed' && (
            <>
              <span className={styles.dot}>·</span>
              <span style={{ color: '#52c41a' }}><CheckCircleFilled /> 已完成</span>
            </>
          )}
        </div>
      </div>

      {/* 内容区域 */}
      <div className={styles.mainContent}>
        <Tabs
          activeKey={activeTab}
          onChange={(k) => setActiveTab(k as 'content' | 'dialogue')}
          items={[
            {
              key: 'content',
              label: '纪要内容',
              children: (
                <div className={styles.editorWrapper}>
                  <RichTextEditor
                    content={editorContent}
                    onChange={setEditorContent}
                  />
                </div>
              ),
            },
            {
              key: 'dialogue',
              label: '对话文本',
              children: (
                <div className={styles.dialogueList}>
                  {dialogueSegments.length > 0 ? (
                    dialogueSegments.map((seg, idx) => (
                      <div key={idx} className={styles.dialogueItem}>
                        <div className={styles.dialogueMeta}>
                          <span className={styles.speaker}>{seg.speaker_name || seg.speaker}</span>
                          <span className={styles.time}>{Math.floor(seg.start_time / 1000 / 60)}:{String(Math.floor(seg.start_time / 1000 % 60)).padStart(2, '0')}</span>
                          <Button
                            type="text"
                            size="small"
                            icon={<PlayCircleOutlined />}
                            className={styles.playBtn}
                            onClick={() => seekTo(seg.start_time)}
                            aria-label={`播放 ${seg.speaker_name || seg.speaker} ${Math.floor(seg.start_time / 1000 / 60)}:${String(Math.floor(seg.start_time / 1000 % 60)).padStart(2, '0')}`}
                          />
                        </div>
                        <div className={styles.dialogueText}>{seg.text}</div>
                      </div>
                    ))
                  ) : (
                    <Empty description="暂无对话文本" />
                  )}
                </div>
              ),
            },
          ]}
        />
      </div>

      {/* 底部播放条 */}
      <div className={styles.audioBar}>
        <div className={styles.audioControls}>
          <Button
            shape="circle"
            icon={isPlaying ? <PauseCircleOutlined /> : <PlayCircleOutlined />}
            size="large"
            onClick={togglePlay}
            disabled={!audioReady}
            aria-label={isPlaying ? '暂停音频' : '播放音频'}
            className={audioReady ? styles.playBtnActive : ''}
          />
          <div
            className={styles.progressBar}
            ref={progressBarRef}
            onClick={handleProgressClick}
            role="slider"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progressPercent)}
            tabIndex={0}
          >
            <div
              className={styles.progressInner}
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <span className={styles.timeInfo}>
            {formatTime(currentTime)} / {formatTime(audioDuration || minutes.duration)}
          </span>
          <Select
            value={`${playbackRate}x`}
            size="small"
            style={{ width: 70 }}
            onChange={handleRateChange}
            options={[
              { value: '0.5', label: '0.5x' },
              { value: '1', label: '1.0x' },
              { value: '1.5', label: '1.5x' },
              { value: '2', label: '2.0x' },
            ]}
          />
        </div>
      </div>

      {/* 重新生成抽屉 */}
      <Drawer
        title="智能重新生成"
        placement="right"
        onClose={() => setDrawerVisible(false)}
        open={drawerVisible}
        width={400}
      >
        <div className={styles.drawerContent}>
          <Alert
            message="重新生成将覆盖当前纪要内容，且不可撤销。"
            type="warning"
            showIcon
            style={{ marginBottom: 24 }}
          />
          <div className={styles.field}>
            <div className={styles.label}>自定义 Prompt (可选)</div>
            <TextArea
              rows={6}
              placeholder="请输入您对纪要生成的特殊要求，例如：'请重点关注产品运营部分的讨论'..."
              value={prompt}
              onChange={e => setPrompt(e.target.value)}
            />
          </div>
          <div className={styles.footer}>
            <Button onClick={() => setDrawerVisible(false)} style={{ marginRight: 8 }}>
              取消
            </Button>
            <Button type="primary" onClick={handleRegenerate} loading={regenerating}>
              确认重新生成
            </Button>
          </div>
        </div>
      </Drawer>
    </div>
  )
}
