import { NavLink } from 'react-router-dom';
import { useAuthStore } from '../../store/auth.store';
import { clsx } from 'clsx';

interface NavItem {
  label: string;
  to: string;
  icon: string;
  permission?: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const navGroups: NavGroup[] = [
  {
    label: '',
    items: [{ label: 'Dashboard', to: '/app', icon: '⬛' }],
  },
  {
    label: 'Operations',
    items: [
      { label: 'Retail POS', to: '/app/pos', icon: '🛒', permission: 'sales:create' },
      { label: 'Sales History', to: '/app/pos/sales', icon: '🧾', permission: 'sales:read' },
      { label: 'Online Orders', to: '/app/online-orders', icon: '🛍', permission: 'online-orders:read' },
      { label: 'Online Customers', to: '/app/online-customers', icon: '👥', permission: 'online-orders:read' },
      { label: 'Wholesale', to: '/app/wholesale', icon: '📦', permission: 'wholesale:read' },
      { label: 'Repair & Service', to: '/app/repair', icon: '🔧', permission: 'repair:read' },
    ],
  },
  {
    label: 'Inventory',
    items: [
      { label: 'Stock Overview', to: '/app/inventory', icon: '📊', permission: 'inventory:read' },
      { label: 'Stock Counts', to: '/app/inventory/counts', icon: '📋', permission: 'inventory:count' },
      { label: 'Stock Transfers', to: '/app/inventory/transfers', icon: '🔁', permission: 'inventory:transfer' },
    ],
  },
  {
    label: 'Purchasing',
    items: [
      { label: 'Purchase Orders', to: '/app/purchasing', icon: '🛍', permission: 'purchasing:read' },
      { label: 'Suppliers', to: '/app/suppliers', icon: '🏭', permission: 'suppliers:read' },
    ],
  },
  {
    label: 'Catalog',
    items: [
      { label: 'Products', to: '/app/products', icon: '📱', permission: 'products:read' },
      { label: 'Price Lists', to: '/app/products/prices', icon: '💰', permission: 'price-lists:read' },
      { label: 'Customers', to: '/app/customers', icon: '👤', permission: 'customers:read' },
    ],
  },
  {
    label: 'Reports',
    items: [
      { label: 'Sales Reports', to: '/app/reports/sales', icon: '📈', permission: 'reports:read' },
      { label: 'Audit Log', to: '/app/reports/audit', icon: '🔍', permission: 'reports:audit' },
    ],
  },
  {
    label: 'Administration',
    items: [
      { label: 'Users & Roles', to: '/app/admin/users', icon: '👥', permission: 'users:read' },
      { label: 'Settings', to: '/app/admin/settings', icon: '⚙', permission: 'settings:read' },
    ],
  },
];

interface SidebarProps {
  collapsed: boolean;
}

export function Sidebar({ collapsed }: SidebarProps) {
  const hasPermission = useAuthStore((s) => s.hasPermission);

  return (
    <aside
      className={clsx(
        'flex flex-col bg-slate-800 transition-all duration-200',
        collapsed ? 'w-14' : 'w-56',
      )}
    >
      {/* Logo */}
      <div className="border-b border-slate-700 px-4 py-5">
        {collapsed ? (
          <span className="text-lg font-bold text-white">EI</span>
        ) : (
          <>
            <div className="text-lg font-bold text-white">
              EI<span className="text-blue-400">MS</span>
            </div>
            <div className="mt-0.5 text-xs text-slate-500">
              Electronics Management
            </div>
          </>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-2">
        {navGroups.map((group) => {
          const visibleItems = group.items.filter(
            (item) => !item.permission || hasPermission(item.permission),
          );
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.label || 'home'}>
              {group.label && !collapsed && (
                <div className="px-4 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                  {group.label}
                </div>
              )}
              {visibleItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end
                  className={({ isActive }) =>
                    clsx(
                      'flex items-center gap-2.5 border-l-[3px] px-4 py-2 text-[13px] transition-colors',
                      isActive
                        ? 'border-blue-400 bg-blue-900/20 text-blue-300'
                        : 'border-transparent text-slate-400 hover:bg-slate-700 hover:text-white',
                    )
                  }
                >
                  <span className="w-4 text-center text-sm">{item.icon}</span>
                  {!collapsed && <span>{item.label}</span>}
                </NavLink>
              ))}
            </div>
          );
        })}
      </nav>

      {/* Footer */}
      {!collapsed && (
        <div className="border-t border-slate-700 px-4 py-2.5 text-[10px] text-slate-600">
          v1.0 · EIMS
        </div>
      )}
    </aside>
  );
}
