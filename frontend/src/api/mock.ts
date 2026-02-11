import type { LoginResult, Minutes, MinutesListItem, MinutesStatusResponse, ProofreadListItem, ProofreadDetail, ProofreadParagraph } from '@/types'

// 模拟用户
export const MOCK_USER = {
  id: 1,
  username: 'admin',
}

// 模拟 Token
export const MOCK_TOKEN = 'mock_jwt_token_123456'

// 模拟历史纪要列表
export const MOCK_MINUTES_LIST: MinutesListItem[] = [
  {
    id: 101,
    title: 'Q1 产品规划与目标对齐会',
    duration: 2700, // 45min
    status: 'completed',
    classification_level: 'secret_2',
    classification_confirmed: true,
    created_at: '2026-02-07T14:00:00Z',
  },
  {
    id: 102,
    title: '用户增长策略头脑风暴',
    duration: 1920, // 32min
    status: 'completed',
    classification_level: 'non_secret',
    classification_confirmed: true,
    created_at: '2026-02-06T10:30:00Z',
  },
  {
    id: 103,
    title: '技术架构评审 - 网关升级',
    duration: 3600, // 60min
    status: 'failed',
    classification_level: 'unset',
    classification_confirmed: false,
    created_at: '2026-02-05T16:00:00Z',
  },
  {
    id: 104,
    title: '新入职员工培训纪要',
    duration: 7200, // 120min
    status: 'transcribing',
    classification_level: 'unset',
    classification_confirmed: false,
    created_at: '2026-02-08T09:00:00Z',
  },
]

// 模拟纪要详情内容
export const MOCK_MINUTES_DETAIL: Record<number, Minutes> = {
  101: {
    id: 101,
    user_id: 1,
    title: 'Q1 产品规划与目标对齐会',
    audio_file_path: '/mock/audio/101.webm',
    duration: 2700,
    status: 'completed',
    classification_level: 'secret_2',
    classification_confirmed: true,
    created_at: '2026-02-07T14:00:00Z',
    updated_at: '2026-02-07T15:00:00Z',
    minutes_content: `
      <h2>一、会议基本信息</h2>
      <ul>
        <li><strong>时间</strong>: 2026年2月7日 14:00-14:45</li>
        <li><strong>参会人</strong>: 张三 (产品总监)、李四 (运营)、王五 (开发)、赵六 (设计)</li>
        <li><strong>主持人</strong>: 张三</li>
      </ul>
      <h2>二、会议概要</h2>
      <p>本次会议主要对齐了Q1的核心产品目标，确认了“智能纪要”系统的MVP功能范围，并制定了详细的上线时间表。</p>
      <h2>三、议题讨论</h2>
      <h3>1. MVP功能范围界定</h3>
      <ul>
        <li><strong>讨论要点</strong>: 
          <ul>
            <li>确认V1版本仅包含核心的录音转写和纪要生成功能。</li>
            <li>内容校对功能移至V1.5版本。</li>
          </ul>
        </li>
        <li><strong>结论</strong>: 锁定MVP需求，下周进入开发。</li>
      </ul>
      <h3>2. 运营推广计划</h3>
      <ul>
        <li><strong>讨论要点</strong>: 李四提出通过内部邮件和企业微信进行首批种子用户招募。</li>
        <li><strong>结论</strong>: 同意该方案，预计招募50名内部测试用户。</li>
      </ul>
      <h2>四、待办事项</h2>
      <ul>
        <li>[ ] <strong>王五</strong>: 完成后端API接口定义 (截止: 02-10)</li>
        <li>[ ] <strong>赵六</strong>: 输出高保真UI设计稿 (截止: 02-09)</li>
      </ul>
    `,
    dialogue_text: {
      segments: [
        { speaker: 'Speaker1', speaker_name: '张三', start_time: 0, end_time: 5000, text: '好，人到齐了，我们开始今天的会议。主要两个事，一个是MVP范围，一个是推广。' },
        { speaker: 'Speaker2', speaker_name: '李四', start_time: 5200, end_time: 12000, text: '关于推广，我觉得可以先在内部小范围跑一下，不要一下子铺开。' },
        { speaker: 'Speaker3', speaker_name: '王五', start_time: 12500, end_time: 20000, text: '技术这边没问题，只要需求定了，我们很快能出Demo。' },
      ]
    }
  }
}

// ============ V1.5 校对 Mock 数据 ============

export const MOCK_PROOFREAD_LIST: ProofreadListItem[] = [
  {
    id: 201,
    title: 'Q1 产品规划与目标对齐会 - 校对',
    source_type: 'minutes',
    status: 'completed',
    created_at: '2026-02-07T16:00:00Z',
  },
  {
    id: 202,
    title: '项目进度报告 - 校对',
    source_type: 'upload',
    status: 'completed',
    created_at: '2026-02-08T10:00:00Z',
  },
]

const MOCK_PROOFREAD_RESULT: ProofreadParagraph[] = [
  {
    paragraph_index: 0,
    original: '本次会议主要对齐了Q1的核心产品目标，确认了"智能纪要"系统的MVP功能范围。',
    has_issues: false,
    suggestions: [],
    corrected: '本次会议主要对齐了Q1的核心产品目标，确认了"智能纪要"系统的MVP功能范围。',
  },
  {
    paragraph_index: 1,
    original: '张三说的这个方案非常好，我们可以搞一下，之后在来看看效果。',
    has_issues: true,
    suggestions: [
      { type: '遣词造句', description: '"搞一下"过于口语化', suggestion: '建议改为"尝试实施"' },
      { type: '遣词造句', description: '"在"应为"再"', suggestion: '"之后再来看看效果"' },
    ],
    corrected: '张三提出的方案非常好，我们可以尝试实施，之后再来看看效果。',
  },
  {
    paragraph_index: 2,
    original: '待办事项：王五完成后端API接口定义截止02-10，赵六输出高保真UI设计稿截止02-09',
    has_issues: true,
    suggestions: [
      { type: '格式规范', description: '待办事项缺少列表格式和标点分隔', suggestion: '建议使用编号列表，添加冒号和分号分隔' },
    ],
    corrected: '待办事项：\n1. 王五：完成后端API接口定义（截止：02-10）；\n2. 赵六：输出高保真UI设计稿（截止：02-09）。',
  },
  {
    paragraph_index: 3,
    original: '李四提出通过内部邮件和企业微信进行首批种子用户招募，预计招募50名内部测试用户。',
    has_issues: false,
    suggestions: [],
    corrected: '李四提出通过内部邮件和企业微信进行首批种子用户招募，预计招募50名内部测试用户。',
  },
]

export const MOCK_PROOFREAD_DETAIL: Record<number, ProofreadDetail> = {
  201: {
    id: 201,
    user_id: 1,
    source_type: 'minutes',
    source_id: 101,
    title: 'Q1 产品规划与目标对齐会 - 校对',
    original_text: '本次会议主要对齐了Q1的核心产品目标，确认了"智能纪要"系统的MVP功能范围。\n\n张三说的这个方案非常好，我们可以搞一下，之后在来看看效果。\n\n待办事项：王五完成后端API接口定义截止02-10，赵六输出高保真UI设计稿截止02-09\n\n李四提出通过内部邮件和企业微信进行首批种子用户招募，预计招募50名内部测试用户。',
    proofread_result: MOCK_PROOFREAD_RESULT,
    corrected_text: MOCK_PROOFREAD_RESULT.map(p => p.corrected).join('\n\n'),
    status: 'completed',
    created_at: '2026-02-07T16:00:00Z',
  },
  202: {
    id: 202,
    user_id: 1,
    source_type: 'upload',
    title: '项目进度报告 - 校对',
    original_text: '项目进度报告的模拟文本内容...',
    proofread_result: MOCK_PROOFREAD_RESULT.slice(0, 2),
    corrected_text: MOCK_PROOFREAD_RESULT.slice(0, 2).map(p => p.corrected).join('\n\n'),
    status: 'completed',
    created_at: '2026-02-08T10:00:00Z',
  },
}

// 模拟延迟函数
export const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
