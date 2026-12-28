import { useParams, Navigate, Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { allModules } from '../../config/sidebarModules';
import DashboardBoxes from '../../components/ui/DashboardBoxes';
import DepartmentInsights from './DepartmentInsights';
import './MainDashboard.css';

// The landing page of a menu module that is not a department (Sales CRM, Operations SRM): its dashboard on
// top (client, 28 Dec: "activate the dashboard for all departments / modules"), then every page in it.
export default function ModulePage() {
  const { slug } = useParams();
  const mod = allModules().find((m) => m.path === `/module/${slug}`);
  if (!mod) return <Navigate to="/main-dashboard" replace />;
  const Icon = mod.icon;
  const boxes = (mod.items || []).filter((it) => !it.heading).map((it) => ({
    key: it.id, icon: mod.icon, path: it.path, color: '#6366f1', noValue: true,
    label: it.label, desc: it.soon ? 'Coming soon' : 'Open',
  }));

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Icon size={28} style={{ color: '#6366f1' }} /> {mod.label}
          </h1>
          <p className="page-subtitle">{boxes.length} pages in this module.</p>
        </div>
        <Link to="/main-dashboard" className="main-dash__bar-btn" style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <ArrowLeft size={14} /> Main Dashboard
        </Link>
      </div>

      <DepartmentInsights slug={slug} />

      <section style={{ marginTop: 24 }}>
        <h2 style={{ fontSize: '0.8rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--color-text-secondary, #6b7280)', margin: 0 }}>
          Pages <span style={{ opacity: 0.6 }}>({boxes.length})</span>
        </h2>
        <DashboardBoxes boxes={boxes} />
      </section>
    </div>
  );
}
