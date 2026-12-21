import React, { Component, type ReactNode, useState } from 'react';
import { AdminLayout } from './components/AdminLayout';
import { AdminLogin, ChopLogoMark } from './components/AdminLogin';
import { ToastStack } from './components/ui/DataPrimitives';
import { AdminProvider, useAdmin } from './context/AdminContext';
import { AnalyticsReportsView } from './components/modules/AnalyticsReportsView';
import { AuditLogsView } from './components/modules/AuditLogsView';
import { CategoriesView } from './components/modules/CategoriesView';
import { CommissionsView } from './components/modules/CommissionsView';
import { DashboardView } from './components/modules/DashboardView';
import { NotificationsView } from './components/modules/NotificationsView';
import { OrdersView } from './components/modules/OrdersView';
import { PaymentsView } from './components/modules/PaymentsView';
import { ProductsView } from './components/modules/ProductsView';
import { ReportsClaimsView } from './components/modules/ReportsClaimsView';
import { SettingsView } from './components/modules/SettingsView';
import { ShopsView } from './components/modules/ShopsView';
import { SubscriptionsView } from './components/modules/SubscriptionsView';
import { UsersModule } from './components/modules/UsersModule';
import { ValidationsView } from './components/modules/ValidationsView';
import type { AdminModuleId } from './types/admin';

class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; message: string }> {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Erreur inattendue dans la console.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
          <div className="max-w-md w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center">
            <h1 className="text-base font-semibold">Une erreur d’affichage est survenue</h1>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium cursor-pointer"
            >
              Recharger la console
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AdminWorkspace() {
  const { authLoading, admin, toasts, dismissToast } = useAdmin();
  const [activeModule, setActiveModule] = useState<AdminModuleId>('dashboard');

  if (authLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-600 dark:text-slate-300">
        <ChopLogoMark className="w-10 h-10" />
        <div className="text-xs font-medium tracking-wide">Vérification de session administrateur…</div>
      </div>
    );
  }

  if (!admin) {
    return (
      <>
        <AdminLogin />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const renderModule = () => {
    switch (activeModule) {
      case 'dashboard':
        return <DashboardView onNavigate={setActiveModule} />;
      case 'users':
        return <UsersModule mode="all" />;
      case 'clients':
        return <UsersModule mode="client" />;
      case 'merchants':
        return <UsersModule mode="merchant" />;
      case 'couriers':
        return <UsersModule mode="courier" />;
      case 'validations':
        return <ValidationsView />;
      case 'shops':
        return <ShopsView />;
      case 'products':
        return <ProductsView />;
      case 'categories':
        return <CategoriesView />;
      case 'orders':
        return <OrdersView mode="orders" />;
      case 'deliveries':
        return <OrdersView mode="deliveries" />;
      case 'payments':
        return <PaymentsView />;
      case 'commissions':
        return <CommissionsView />;
      case 'subscriptions':
        return <SubscriptionsView />;
      case 'reports':
        return <ReportsClaimsView />;
      case 'notifications':
        return <NotificationsView />;
      case 'analytics':
        return <AnalyticsReportsView />;
      case 'audit':
        return <AuditLogsView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DashboardView onNavigate={setActiveModule} />;
    }
  };

  return (
    <>
      <AdminLayout activeModule={activeModule} onSelectModule={setActiveModule}>
        {renderModule()}
      </AdminLayout>
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AdminProvider>
        <AdminWorkspace />
      </AdminProvider>
    </ErrorBoundary>
  );
}
