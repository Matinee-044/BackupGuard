
import {
  ShieldCheck,
  LayoutDashboard,
  Server,
  ClipboardCheck,
  CalendarDays,
  History,
  Activity,
  FileBarChart,
  Settings,
  LogOut
} from 'lucide-react'
import { useLanguage } from '../i18n/language-context'

const menus = [
  { name: 'Dashboard', icon: LayoutDashboard },
  { name: 'Backup Sources', icon: Server },
  { name: 'Backup Checklist', icon: ClipboardCheck },
  { name: 'Backup Schedule', icon: CalendarDays },
  { name: 'Backup History', icon: History },
  { name: 'Size Monitoring', icon: Activity },
  { name: 'Restore Verification', icon: ShieldCheck },
  { name: 'Reports', icon: FileBarChart }
]

export default function Sidebar({
  activeMenu,
  onNavigate,
  onSignOut,
  mobileMenuOpen,
  collapsed = false,
}) {
  const { localizeTree } = useLanguage()

  return localizeTree(
    <aside
      className={`sidebar ${mobileMenuOpen ? 'sidebar-open' : ''} ${collapsed ? 'sidebar-is-collapsed' : ''}`}
      style={mobileMenuOpen ? { display: 'flex' } : undefined}
    >

      <div className="sidebar-brand">
        <div className="brand-icon">
          <ShieldCheck size={24} />
        </div>

        <div>
          <h2>BackupGuard</h2>
          <p>BACKUP MONITORING</p>
        </div>
      </div>

      <div className="sidebar-menu">
        <p className="menu-heading">MAIN MENU</p>

        {menus.map(item => {
          const Icon = item.icon

          return (
            <button
              type="button"
              key={item.name}
              className={`sidebar-item ${
                activeMenu === item.name ? 'active' : ''
              }`}
              onClick={() => onNavigate(item.name)}
            >
              <Icon size={19} />
              <span>{item.name}</span>
            </button>
          )
        })}

        <p className="menu-heading system-heading">SYSTEM</p>

        <button
          type="button"
          className={`sidebar-item ${
            activeMenu === 'Settings' ? 'active' : ''
          }`}
          onClick={() => onNavigate('Settings')}
        >
          <Settings size={19} />
          <span>Settings</span>
        </button>
      </div>

      <div className="sidebar-bottom">
        <div className="sidebar-company">
          <div className="company-avatar">SR</div>
          <div>
            <strong>Southland Rubber</strong>
            <span>IT Department</span>
          </div>
        </div>

        <button
          type="button"
          className="sidebar-logout"
          onClick={onSignOut}
        >
          <LogOut size={17} />
          <span>Sign Out</span>
        </button>
      </div>

    </aside>
  )
}
