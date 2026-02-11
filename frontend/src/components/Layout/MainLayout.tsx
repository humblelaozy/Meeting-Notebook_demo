import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import { Layout as AntLayout, Menu, Dropdown, Space, Avatar } from 'antd'
import type { MenuProps } from 'antd'
import { HomeFilled, FileTextFilled, EditFilled, UserOutlined, LogoutOutlined } from '@ant-design/icons'
import { useAuthStore } from '@/stores/useAuthStore'
import { ROUTES } from '@/utils/constants'
import styles from './MainLayout.module.css'

const { Header, Content } = AntLayout

const navItems: { key: string; path: string; label: string; icon: React.ReactNode }[] = [
  { key: 'home', path: ROUTES.HOME, label: '首页', icon: <HomeFilled /> },
  { key: 'minutes', path: ROUTES.MINUTES_DETAIL_BY_ID('latest'), label: '纪要详情', icon: <FileTextFilled /> },
  { key: 'proofread', path: ROUTES.PROOFREAD, label: '内容校对', icon: <EditFilled /> },
]

export function MainLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, clearAuth } = useAuthStore()

  const currentKey =
    location.pathname === ROUTES.HOME
      ? 'home'
      : location.pathname.startsWith('/minutes/')
        ? 'minutes'
        : location.pathname === ROUTES.PROOFREAD
          ? 'proofread'
          : 'home'

  const onMenuClick = ({ key }: { key: string }) => {
    const item = navItems.find((i) => i.key === key)
    if (!item) return
    navigate(item.path)
  }

  const userMenuItems: MenuProps['items'] = [
    {
      key: 'logout',
      label: '退出登录',
      icon: <LogoutOutlined />,
      onClick: () => {
        clearAuth()
        navigate(ROUTES.LOGIN)
      },
    },
  ]

  return (
    <AntLayout className={styles.layout}>
      <Header className={styles.header}>
        <div className={styles.logo}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect width="24" height="24" rx="6" fill="#2F54EB"/>
            <path d="M7 12L10 15L17 8" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          智能纪要
        </div>
        <Menu
          mode="horizontal"
          selectedKeys={[currentKey]}
          items={navItems.map(({ key, label, icon }) => ({
            key,
            label,
            icon,
            onClick: () => onMenuClick({ key }),
          }))}
          className={styles.menu}
        />
        <Dropdown menu={{ items: userMenuItems }} placement="bottomRight">
          <Space className={styles.user}>
            <Avatar size="small" icon={<UserOutlined />} style={{ backgroundColor: '#2f54eb' }} />
            <span>{user?.username ?? '用户'}</span>
          </Space>
        </Dropdown>
      </Header>
      <Content className={styles.content}>
        <div className={styles.contentInner}>
          <Outlet />
        </div>
      </Content>
    </AntLayout>
  )
}
