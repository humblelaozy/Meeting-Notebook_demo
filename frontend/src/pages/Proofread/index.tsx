import { useEffect, useState, useRef, useCallback } from 'react'
import {
  Button, Upload, message, Progress, Empty, Skeleton,
  List, Tag, Tooltip, Modal, Divider,
} from 'antd'
import {
  UploadOutlined, FileTextOutlined, DownloadOutlined,
  CheckCircleFilled, ExclamationCircleFilled, CheckOutlined,
  FileWordOutlined, HistoryOutlined, RightOutlined,
  SyncOutlined, CloseCircleOutlined, EditOutlined,
} from '@ant-design/icons'
import type { UploadProps } from 'antd'
import dayjs from 'dayjs'

import {
  getProofreadList,
  getProofreadById,
  getProofreadStatus,
  startProofreadFromMinutes,
  startProofreadFromUpload,
  saveCorrectedText,
  exportProofread,
} from '@/api/proofread'
import { getMinutesList } from '@/api/minutes'
import type {
  ProofreadListItem,
  ProofreadDetail,
  ProofreadParagraph,
  MinutesListItem,
} from '@/types'
import styles from './Proofread.module.css'

type PageView = 'select' | 'processing' | 'result'

export function ProofreadPage() {
  // ===== 状态 =====
  const [view, setView] = useState<PageView>('select')
  const [loading, setLoading] = useState(false)

  // 校对记录
  const [proofreadList, setProofreadList] = useState<ProofreadListItem[]>([])
  const [minutesList, setMinutesList] = useState<MinutesListItem[]>([])
  const [listLoading, setListLoading] = useState(true)

  // 进度
  const [progress, setProgress] = useState(0)
  const [progressText, setProgressText] = useState('')
  const progressTimer = useRef<number | null>(null)

  // 校对结果
  const [detail, setDetail] = useState<ProofreadDetail | null>(null)
  const [paragraphs, setParagraphs] = useState<ProofreadParagraph[]>([])
  const [editedTexts, setEditedTexts] = useState<string[]>([])
  const [activeParagraph, setActiveParagraph] = useState<number>(0)
  const [saving, setSaving] = useState(false)
  const [exporting, setExporting] = useState(false)

  // ===== 初始化 =====
  useEffect(() => {
    loadLists()
  }, [])

  async function loadLists() {
    setListLoading(true)
    try {
      const [prRes, mRes] = await Promise.all([
        getProofreadList(),
        getMinutesList({ page: 1, page_size: 50 }),
      ])
      setProofreadList(prRes.data || [])
      const minutesItems = mRes.data?.items || []
      // 只展示已完成的纪要
      setMinutesList(minutesItems.filter((m: MinutesListItem) => m.status === 'completed'))
    } catch {
      message.error('加载列表失败')
    } finally {
      setListLoading(false)
    }
  }

  // ===== 从纪要开始校对 =====
  async function handleStartFromMinutes(minutesId: number) {
    Modal.confirm({
      title: '开始校对',
      content: '将对该纪要内容进行逐段审校分析，是否继续？',
      okText: '开始校对',
      cancelText: '取消',
      onOk: async () => {
        try {
          setLoading(true)
          const res = await startProofreadFromMinutes(minutesId)
          const proofreadId = res.data.proofread_id
          startProgressPolling(proofreadId)
        } catch {
          message.error('启动校对失败')
          setLoading(false)
        }
      },
    })
  }

  // ===== 上传文档校对 =====
  const uploadProps: UploadProps = {
    accept: '.doc,.docx,.txt',
    showUploadList: false,
    beforeUpload: (file) => {
      const maxSize = 10 * 1024 * 1024
      if (file.size > maxSize) {
        message.error('文件大小不能超过 10MB')
        return false
      }
      handleUploadFile(file)
      return false
    },
  }

  async function handleUploadFile(file: File) {
    try {
      setLoading(true)
      const res = await startProofreadFromUpload(file)
      const proofreadId = res.data.proofread_id
      startProgressPolling(proofreadId)
    } catch {
      message.error('上传文档失败')
      setLoading(false)
    }
  }

  // ===== 进度轮询 =====
  function startProgressPolling(proofreadId: number) {
    setView('processing')
    setProgress(0)
    setProgressText('正在分析文档...')

    // 模拟进度递增
    let fakeProgress = 0
    progressTimer.current = window.setInterval(() => {
      fakeProgress += Math.random() * 8 + 2
      if (fakeProgress > 90) fakeProgress = 90
      setProgress(Math.round(fakeProgress))
    }, 800)

    // 真实轮询
    const poll = async () => {
      try {
        const res = await getProofreadStatus(proofreadId)
        const { status } = res.data

        if (status === 'completed') {
          clearProgressTimer()
          setProgress(100)
          setProgressText('校对完成！')
          await loadProofreadResult(proofreadId)
          return
        }
        if (status === 'failed') {
          clearProgressTimer()
          setProgress(0)
          setProgressText('校对失败，请重试')
          message.error('校对处理失败')
          setTimeout(() => {
            setView('select')
            setLoading(false)
          }, 2000)
          return
        }

        if (status === 'processing') {
          setProgressText('AI 正在逐段分析中...')
        }

        setTimeout(poll, 2000)
      } catch {
        clearProgressTimer()
        message.error('状态查询失败')
        setView('select')
        setLoading(false)
      }
    }
    setTimeout(poll, 1500)
  }

  function clearProgressTimer() {
    if (progressTimer.current) {
      clearInterval(progressTimer.current)
      progressTimer.current = null
    }
  }

  // ===== 加载校对结果 =====
  async function loadProofreadResult(proofreadId: number) {
    try {
      const res = await getProofreadById(proofreadId)
      const data: ProofreadDetail = res.data
      setDetail(data)
      const result = data.proofread_result || []
      setParagraphs(result)
      setEditedTexts(result.map((p: ProofreadParagraph) => p.original))
      setActiveParagraph(0)
      setView('result')
    } catch {
      message.error('加载校对结果失败')
      setView('select')
    } finally {
      setLoading(false)
    }
  }

  // ===== 查看已有校对记录 =====
  async function handleViewRecord(recordId: number) {
    setLoading(true)
    setView('processing')
    setProgress(80)
    setProgressText('加载中...')
    await loadProofreadResult(recordId)
    setProgress(100)
  }

  // ===== 段落操作 =====
  const handleAccept = useCallback((index: number) => {
    setEditedTexts(prev => {
      const next = [...prev]
      next[index] = paragraphs[index]?.corrected || prev[index]
      return next
    })
    message.success(`第 ${index + 1} 段建议已采纳`)
  }, [paragraphs])

  const handleAcceptAll = useCallback(() => {
    setEditedTexts(paragraphs.map(p => p.corrected))
    message.success('已一键采纳所有建议')
  }, [paragraphs])

  const handleTextChange = useCallback((index: number, value: string) => {
    setEditedTexts(prev => {
      const next = [...prev]
      next[index] = value
      return next
    })
  }, [])

  // ===== 保存 =====
  async function handleSave() {
    if (!detail) return
    setSaving(true)
    try {
      const corrected = editedTexts.join('\n\n')
      await saveCorrectedText(detail.id, corrected)
      message.success('保存成功')
    } catch {
      message.error('保存失败')
    } finally {
      setSaving(false)
    }
  }

  // ===== 导出 =====
  async function handleExport() {
    if (!detail) return
    setExporting(true)
    try {
      const res = await exportProofread(detail.id)
      const url = window.URL.createObjectURL(new Blob([res.data]))
      const a = document.createElement('a')
      a.href = url
      a.download = `${detail.title}.docx`
      a.click()
      window.URL.revokeObjectURL(url)
      message.success('导出成功')
    } catch {
      message.error('导出失败')
    } finally {
      setExporting(false)
    }
  }

  // ===== 返回选择 =====
  function handleBack() {
    setView('select')
    setDetail(null)
    setParagraphs([])
    setEditedTexts([])
    loadLists()
  }

  // ===== 统计 =====
  const issueCount = paragraphs.filter(p => p.has_issues).length
  const totalCount = paragraphs.length

  // ============ 渲染 ============

  // --- 选择视图 ---
  function renderSelectView() {
    return (
      <div className={`${styles.selectView} fade-in`}>
        {/* 操作区 */}
        <div className={styles.actionSection}>
          <div className={styles.actionCard}>
            <div className={styles.actionIcon}>
              <FileWordOutlined />
            </div>
            <div className={styles.actionTitle}>上传文档校对</div>
            <div className={styles.actionDesc}>支持 .doc .docx .txt 格式</div>
            <Upload {...uploadProps}>
              <Button type="primary" icon={<UploadOutlined />} size="large" className={styles.actionBtn}>
                选择文件
              </Button>
            </Upload>
          </div>

          <div className={styles.dividerVertical} />

          <div className={styles.actionCard}>
            <div className={styles.actionIcon}>
              <FileTextOutlined />
            </div>
            <div className={styles.actionTitle}>选择纪要校对</div>
            <div className={styles.actionDesc}>从已生成的纪要中选择</div>
            <div className={styles.actionHint}>请在下方列表中选择</div>
          </div>
        </div>

        {/* 纪要列表 */}
        <div className={styles.listSection}>
          <div className={styles.sectionHeader}>
            <div className={styles.sectionTitle}>
              <FileTextOutlined className={styles.sectionIcon} />
              已生成纪要
            </div>
          </div>
          {listLoading ? (
            <div className={styles.skeletonList}>
              {[1, 2, 3].map(i => (
                <div key={i} className={styles.skeletonItem}>
                  <Skeleton active paragraph={{ rows: 1 }} />
                </div>
              ))}
            </div>
          ) : minutesList.length === 0 ? (
            <Empty description="暂无已完成的纪要" />
          ) : (
            <List
              dataSource={minutesList}
              renderItem={(item) => (
                <div
                  className={styles.listItem}
                  onClick={() => handleStartFromMinutes(item.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && handleStartFromMinutes(item.id)}
                >
                  <div className={styles.itemMain}>
                    <div className={styles.itemTitle}>{item.title}</div>
                    <div className={styles.itemMeta}>
                      <span>{dayjs(item.created_at).format('YYYY-MM-DD HH:mm')}</span>
                      <span>·</span>
                      <span>{Math.floor(item.duration / 60)} 分钟</span>
                    </div>
                  </div>
                  <div className={styles.itemAction}>
                    <span className={styles.startLabel}>开始校对</span>
                    <RightOutlined className={styles.itemArrow} />
                  </div>
                </div>
              )}
            />
          )}
        </div>

        {/* 历史校对记录 */}
        {proofreadList.length > 0 && (
          <div className={styles.listSection}>
            <div className={styles.sectionHeader}>
              <div className={styles.sectionTitle}>
                <HistoryOutlined className={styles.sectionIcon} />
                校对历史
              </div>
            </div>
            <List
              dataSource={proofreadList}
              renderItem={(item) => (
                <div
                  className={styles.listItem}
                  onClick={() => item.status === 'completed' ? handleViewRecord(item.id) : undefined}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) =>
                    e.key === 'Enter' && item.status === 'completed' && handleViewRecord(item.id)
                  }
                  style={{ cursor: item.status === 'completed' ? 'pointer' : 'default' }}
                >
                  <div className={styles.itemMain}>
                    <div className={styles.itemTitle}>
                      {item.title}
                      <Tag
                        color={item.source_type === 'minutes' ? 'blue' : 'green'}
                        className={styles.sourceTag}
                      >
                        {item.source_type === 'minutes' ? '纪要' : '上传'}
                      </Tag>
                    </div>
                    <div className={styles.itemMeta}>
                      <span>{dayjs(item.created_at).format('YYYY-MM-DD HH:mm')}</span>
                      <span>·</span>
                      {item.status === 'completed' && (
                        <Tag icon={<CheckCircleFilled />} color="success">已完成</Tag>
                      )}
                      {item.status === 'processing' && (
                        <Tag icon={<SyncOutlined spin />} color="processing">处理中</Tag>
                      )}
                      {item.status === 'failed' && (
                        <Tag icon={<CloseCircleOutlined />} color="error">失败</Tag>
                      )}
                    </div>
                  </div>
                  {item.status === 'completed' && (
                    <div className={styles.itemAction}>
                      <span className={styles.startLabel}>查看结果</span>
                      <RightOutlined className={styles.itemArrow} />
                    </div>
                  )}
                </div>
              )}
            />
          </div>
        )}
      </div>
    )
  }

  // --- 处理中视图 ---
  function renderProcessingView() {
    return (
      <div className={`${styles.processingView} fade-in`}>
        <div className={styles.processingCard}>
          <div className={styles.processingIcon}>
            <SyncOutlined spin style={{ fontSize: 48, color: 'var(--primary)' }} />
          </div>
          <h2 className={styles.processingTitle}>{progressText}</h2>
          <Progress
            percent={progress}
            strokeColor={{
              '0%': '#2f54eb',
              '100%': '#597ef7',
            }}
            strokeWidth={12}
            className={styles.progressBar}
          />
          <p className={styles.processingHint}>
            AI 正在从内容表述、遣词造句、格式规范等维度进行逐段分析
          </p>
        </div>
      </div>
    )
  }

  // --- 结果视图 ---
  function renderResultView() {
    if (!detail) return null

    const currentParagraph = paragraphs[activeParagraph]

    return (
      <div className={`${styles.resultView} fade-in`}>
        {/* 顶部工具栏 */}
        <div className={styles.toolbar}>
          <div className={styles.toolbarLeft}>
            <Button onClick={handleBack} type="text">
              ← 返回
            </Button>
            <Divider type="vertical" />
            <span className={styles.toolbarTitle}>{detail.title}</span>
            <div className={styles.statsBar}>
              <Tag color={issueCount > 0 ? 'orange' : 'green'}>
                {issueCount > 0
                  ? `${issueCount}/${totalCount} 段有建议`
                  : '全文无问题'
                }
              </Tag>
            </div>
          </div>
          <div className={styles.toolbarRight}>
            <Tooltip title="一键采纳所有建议">
              <Button
                icon={<CheckOutlined />}
                onClick={handleAcceptAll}
                disabled={issueCount === 0}
              >
                一键采纳
              </Button>
            </Tooltip>
            <Button
              onClick={handleSave}
              loading={saving}
              icon={<EditOutlined />}
            >
              保存
            </Button>
            <Button
              type="primary"
              icon={<DownloadOutlined />}
              onClick={handleExport}
              loading={exporting}
            >
              下载文档
            </Button>
          </div>
        </div>

        {/* 主体区域：左侧文本 + 右侧建议 */}
        <div className={styles.resultBody}>
          {/* 左侧：可编辑文本 */}
          <div className={styles.textPanel}>
            <div className={styles.panelHeader}>
              <span>文本内容</span>
              <span className={styles.panelHint}>点击段落可查看右侧审校建议</span>
            </div>
            <div className={styles.paragraphList}>
              {editedTexts.map((text, index) => {
                const para = paragraphs[index]
                const isActive = activeParagraph === index
                const hasIssues = para?.has_issues

                return (
                  <div
                    key={index}
                    className={`${styles.paragraphItem} ${isActive ? styles.paragraphActive : ''} ${hasIssues ? styles.paragraphWithIssue : ''}`}
                    onClick={() => setActiveParagraph(index)}
                  >
                    <div className={styles.paragraphIndex}>
                      <span className={styles.indexNum}>{index + 1}</span>
                      {hasIssues ? (
                        <ExclamationCircleFilled className={styles.issueIcon} />
                      ) : (
                        <CheckCircleFilled className={styles.okIcon} />
                      )}
                    </div>
                    <textarea
                      className={styles.paragraphTextarea}
                      value={text}
                      onChange={(e) => handleTextChange(index, e.target.value)}
                      rows={Math.max(2, Math.ceil(text.length / 40))}
                    />
                  </div>
                )
              })}
            </div>
          </div>

          {/* 右侧：建议面板 */}
          <div className={styles.suggestionPanel}>
            <div className={styles.panelHeader}>
              <span>审校建议</span>
              <Tag color="blue">第 {activeParagraph + 1} 段</Tag>
            </div>

            {currentParagraph ? (
              <div className={styles.suggestionContent}>
                {!currentParagraph.has_issues ? (
                  <div className={styles.noIssue}>
                    <CheckCircleFilled style={{ fontSize: 32, color: '#52c41a' }} />
                    <p>本段无问题</p>
                  </div>
                ) : (
                  <>
                    {/* 建议列表 */}
                    <div className={styles.suggestionList}>
                      {currentParagraph.suggestions.map((s, i) => (
                        <div key={i} className={styles.suggestionItem}>
                          <div className={styles.suggestionHeader}>
                            <Tag color={
                              s.type === '表述' ? 'orange' :
                              s.type === '遣词造句' ? 'blue' : 'purple'
                            }>
                              {s.type}
                            </Tag>
                          </div>
                          <div className={styles.suggestionDesc}>
                            <span className={styles.descLabel}>问题：</span>
                            {s.description}
                          </div>
                          <div className={styles.suggestionAdvice}>
                            <span className={styles.descLabel}>建议：</span>
                            {s.suggestion}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* 修正预览 */}
                    <div className={styles.correctedPreview}>
                      <div className={styles.correctedHeader}>
                        <span>修正后文本</span>
                        <Button
                          type="primary"
                          size="small"
                          icon={<CheckOutlined />}
                          onClick={() => handleAccept(activeParagraph)}
                        >
                          采纳
                        </Button>
                      </div>
                      <div className={styles.correctedText}>
                        {currentParagraph.corrected}
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <Empty description="请选择段落" />
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.wrapper}>
      {view === 'select' && renderSelectView()}
      {view === 'processing' && renderProcessingView()}
      {view === 'result' && renderResultView()}
    </div>
  )
}
