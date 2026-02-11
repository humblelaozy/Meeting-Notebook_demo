import { useState, useRef, useEffect } from 'react'
import { Modal, Button, message, Space } from 'antd'
import { AudioOutlined, PauseCircleOutlined, PlayCircleOutlined, CheckCircleOutlined } from '@ant-design/icons'
import styles from './AudioRecorder.module.css'

interface AudioRecorderProps {
  visible: boolean
  onClose: () => void
  onFinish: (file: File, duration: number) => void
}

export function AudioRecorder({ visible, onClose, onFinish }: AudioRecorderProps) {
  const [status, setStatus] = useState<'idle' | 'recording' | 'paused'>('idle')
  const [duration, setDuration] = useState(0)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    if (!visible) {
      stopRecording()
      setDuration(0)
      setStatus('idle')
    }
    return () => stopRecording()
  }, [visible])

  const startTimer = () => {
    timerRef.current = window.setInterval(() => {
      setDuration((prev) => prev + 1)
    }, 1000)
  }

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
  }

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mediaRecorder = new MediaRecorder(stream)
      mediaRecorderRef.current = mediaRecorder
      chunksRef.current = []

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }

      mediaRecorder.start()
      setStatus('recording')
      startTimer()
    } catch (err) {
      console.error(err)
      message.error('无法访问麦克风，请检查权限设置')
    }
  }

  const pauseRecording = () => {
    if (mediaRecorderRef.current && status === 'recording') {
      mediaRecorderRef.current.pause()
      setStatus('paused')
      stopTimer()
    }
  }

  const resumeRecording = () => {
    if (mediaRecorderRef.current && status === 'paused') {
      mediaRecorderRef.current.resume()
      setStatus('recording')
      startTimer()
    }
  }

  const stopRecording = () => {
    stopTimer()
    if (mediaRecorderRef.current) {
      // 停止所有轨道以释放麦克风
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop())
      mediaRecorderRef.current = null
    }
  }

  const handleFinish = () => {
    if (mediaRecorderRef.current) {
      // 监听 stop 事件获取最后的数据
      mediaRecorderRef.current.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' })
        const file = new File([blob], `recording_${Date.now()}.webm`, { type: 'audio/webm' })
        onFinish(file, duration)
        onClose()
      }
      mediaRecorderRef.current.stop()
      stopTimer()
    }
  }

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0')
    const s = (seconds % 60).toString().padStart(2, '0')
    return `${m}:${s}`
  }

  return (
    <Modal
      title="在线录音"
      open={visible}
      onCancel={onClose}
      footer={null}
      width={400}
      centered
      maskClosable={false}
    >
      <div className={styles.container}>
        <div className={`${styles.visualizer} ${status === 'recording' ? styles.active : ''}`}>
          <div className={styles.wave}></div>
          <div className={styles.wave}></div>
          <div className={styles.wave}></div>
        </div>
        
        <div className={styles.timer}>{formatTime(duration)}</div>
        
        <div className={styles.statusText}>
          {status === 'idle' && '准备就绪'}
          {status === 'recording' && '正在录音...'}
          {status === 'paused' && '录音暂停'}
        </div>

        <Space size="large" className={styles.controls}>
          {status === 'idle' ? (
            <Button 
              type="primary" 
              shape="circle" 
              size="large" 
              icon={<AudioOutlined />} 
              className={styles.mainBtn}
              onClick={startRecording}
              aria-label="开始录音"
            />
          ) : (
            <>
              {status === 'recording' ? (
                <Button 
                  shape="circle" 
                  size="large" 
                  icon={<PauseCircleOutlined />} 
                  onClick={pauseRecording}
                  aria-label="暂停录音"
                />
              ) : (
                <Button 
                  shape="circle" 
                  size="large" 
                  icon={<PlayCircleOutlined />} 
                  onClick={resumeRecording}
                  aria-label="继续录音"
                />
              )}
              
              <Button 
                type="primary" 
                shape="circle" 
                size="large" 
                icon={<CheckCircleOutlined />} 
                className={styles.finishBtn}
                onClick={handleFinish}
                aria-label="完成录音"
              />
            </>
          )}
        </Space>
      </div>
    </Modal>
  )
}
