import { useEffect, useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, List, Pagination, Skeleton, Empty, Modal, message } from 'antd'
import { SoundOutlined, UploadOutlined, ExclamationCircleOutlined } from '@ant-design/icons'
import { getMinutesList, uploadAudio } from '@/api/minutes'
import type { MinutesListItem } from '@/types'
import { ROUTES } from '@/utils/constants'
import { AudioRecorder } from '@/components/AudioRecorder'
import styles from './Home.module.css'

function formatDuration(seconds: number) {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}min${s ? ` ${s}s` : ''}`
}

function formatDate(str: string) {
  try {
    const d = new Date(str)
    return d.toLocaleDateString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    })
  } catch {
    return str
  }
}

export function HomePage() {
  const navigate = useNavigate()
  const [list, setList] = useState<MinutesListItem[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [recorderVisible, setRecorderVisible] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const pageSize = 10

  const loadList = async () => {
    setLoading(true)
    try {
      const { data } = await getMinutesList({ page, page_size: pageSize })
      setList(data.items)
      setTotal(data.total)
    } catch {
      setList([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadList()
  }, [page])

  const handleAudioSubmit = (file: File) => {
    Modal.confirm({
      title: '音频就绪',
      icon: <ExclamationCircleOutlined />,
      content: `已获取音频 "${file.name}" (${(file.size / 1024 / 1024).toFixed(2)}MB)，是否立即开始生成纪要？`,
      okText: '确认生成',
      cancelText: '暂不生成',
      onOk: async () => {
        const hide = message.loading('正在上传音频并启动转写...', 0)
        try {
          const { data } = await uploadAudio(file)
          hide()
          message.success('任务创建成功，正在生成中...')
          // 在 Mock 模式下，我们直接跳到详情页
          // 真实场景可能需要轮询状态，或跳转后在详情页展示Loading
          navigate(ROUTES.MINUTES_DETAIL_BY_ID(data.minutes_id))
        } catch (e) {
          hide()
          message.error('上传失败，请重试')
        }
      }
    })
  }

  const onUploadClick = () => {
    fileInputRef.current?.click()
  }

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      handleAudioSubmit(file)
    }
    // 重置 input 以便允许重复上传同一文件
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const renderSkeletonList = () => (
    <div className={styles.skeletonList}>
      {Array.from({ length: 4 }).map((_, idx) => (
        <div key={idx} className={styles.skeletonItem}>
          <Skeleton active title={false} paragraph={{ rows: 2, width: ['60%', '40%'] }} />
        </div>
      ))}
    </div>
  )

  return (
    <div className={`${styles.home} fade-in`}>
      <input 
        type="file" 
        ref={fileInputRef} 
        style={{ display: 'none' }} 
        accept="audio/*" 
        onChange={onFileChange}
      />
      
      <AudioRecorder 
        visible={recorderVisible}
        onClose={() => setRecorderVisible(false)}
        onFinish={(file) => handleAudioSubmit(file)}
      />

      <div className={styles.uploadSection}>
        <Card className={styles.uploadCard} bordered={false}>
          <div className={styles.uploadTitle}>新建纪要</div>
          <div className={styles.uploadActions}>
            <Card
              size="small" 
              className={styles.actionCard} 
              hoverable
              onClick={() => setRecorderVisible(true)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && setRecorderVisible(true)}
            >
              <SoundOutlined className={styles.actionIcon} />
              <div>开始录音</div>
            </Card>
            <Card
              size="small" 
              className={styles.actionCard} 
              hoverable
              onClick={onUploadClick}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && onUploadClick()}
            >
              <UploadOutlined className={styles.actionIcon} />
              <div>上传音频</div>
            </Card>
          </div>
        </Card>
      </div>

      <div className={styles.historySection}>
        <div className={styles.sectionTitle}>历史纪要</div>
        {loading ? (
          renderSkeletonList()
        ) : list.length === 0 ? (
            <Empty description="暂无纪要，录音或上传音频生成第一条" />
        ) : (
          <>
            <List
              dataSource={list}
              renderItem={(item) => (
                <List.Item
                  className={styles.listItem}
                  onClick={() => navigate(ROUTES.MINUTES_DETAIL_BY_ID(item.id))}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) =>
                    e.key === 'Enter' && navigate(ROUTES.MINUTES_DETAIL_BY_ID(item.id))
                  }
                >
                  <div className={styles.itemMain}>
                    <span className={styles.itemTitle}>{item.title}</span>
                    <span className={styles.itemMeta}>
                      {formatDate(item.created_at)} · {formatDuration(item.duration || 0)}
                      {item.status === 'transcribing' && <span className={styles.tagProcessing}> · 生成中...</span>}
                    </span>
                  </div>
                  <span className={styles.itemArrow}>→</span>
                </List.Item>
              )}
            />
            {total > pageSize && (
              <div className={styles.pagination}>
                <Pagination
                  current={page}
                  total={total}
                  pageSize={pageSize}
                  onChange={setPage}
                  showSizeChanger={false}
                />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
