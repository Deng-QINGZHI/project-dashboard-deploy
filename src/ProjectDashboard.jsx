import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Calendar, AlertCircle, CheckCircle2, Clock, Trash2, Edit3, X, Flag, TrendingUp, Target, Zap, Circle, Bell, BellRing, Link2, FileText, Package, Settings, Send, ChevronDown, ChevronRight, Layers, BarChart3, CalendarDays, StickyNote, ExternalLink } from 'lucide-react';

export default function ProjectDashboard() {
  const [projects, setProjects] = useState([]);
  const [settings, setSettings] = useState({ serverChanKey: '', notificationEnabled: false, lastCheckDate: '' });
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [editingProject, setEditingProject] = useState(null);
  const [selectedProject, setSelectedProject] = useState(null);
  const [filterPriority, setFilterPriority] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [view, setView] = useState('list');
  const [now, setNow] = useState(new Date());
  const [pushStatus, setPushStatus] = useState(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      const pData = localStorage.getItem('projects_data_v2');
      if (pData) setProjects(JSON.parse(pData));
      else {
        // 从 v1 迁移
        const v1Data = localStorage.getItem('projects_data');
        if (v1Data) {
          const migrated = JSON.parse(v1Data).map(p => ({
            ...p,
            phases: p.phases || [],
            links: p.links || [],
            notes: p.notes || '',
            reminderDays: p.reminderDays || [7, 3, 1, 0]
          }));
          setProjects(migrated);
        }
      }
    } catch (err) {
      console.error('Load projects failed:', err);
    }
    try {
      const sData = localStorage.getItem('dashboard_settings');
      if (sData) setSettings(JSON.parse(sData));
    } catch (err) {}
    setLoading(false);
  }, []);

  useEffect(() => {
    if (loading || projects.length === 0) return;
    const today = now.toISOString().split('T')[0];
    if (settings.lastCheckDate === today) return;
    
    const reminders = collectReminders(projects);
    if (reminders.length > 0) {
      if (settings.notificationEnabled && 'Notification' in window) {
        if (Notification.permission === 'granted') {
          reminders.forEach(r => {
            new Notification(`项目提醒：${r.project.name}`, {
              body: r.message,
              tag: r.project.id
            });
          });
        }
      }
      if (settings.serverChanKey) {
        pushToServerChan(reminders, settings.serverChanKey);
      }
    }
    saveSettings({ ...settings, lastCheckDate: today });
  }, [loading, projects.length]);

  const saveProjects = (newProjects) => {
    setProjects(newProjects);
    try {
      localStorage.setItem('projects_data_v2', JSON.stringify(newProjects));
    } catch (err) {
      console.error('Save failed:', err);
    }
  };

  const saveSettings = (newSettings) => {
    setSettings(newSettings);
    try {
      localStorage.setItem('dashboard_settings', JSON.stringify(newSettings));
    } catch (err) {}
  };

  const collectReminders = (projs) => {
    const reminders = [];
    projs.forEach(p => {
      if (getProgress(p) === 100) return;
      const days = getDaysLeft(p.deadline);
      const reminderDays = p.reminderDays || [7, 3, 1, 0];
      if (reminderDays.includes(days) || (days < 0 && reminderDays.includes(0))) {
        let msg;
        if (days < 0) msg = `已逾期 ${Math.abs(days)} 天`;
        else if (days === 0) msg = `今日截止`;
        else msg = `还剩 ${days} 天截止`;
        reminders.push({ project: p, days, message: msg });
      }
    });
    return reminders;
  };

  const pushToServerChan = async (reminders, key) => {
    try {
      const title = `📋 项目提醒（${reminders.length}个待办）`;
      const lines = reminders.map(r => {
        const tasks = r.project.tasks?.filter(t => !t.done).slice(0, 3) || [];
        const phase = r.project.phases?.find(ph => !ph.done);
        let body = `### ${r.project.name}\n- **状态**：${r.message}\n- **截止日期**：${r.project.deadline}\n- **进度**：${getProgress(r.project)}%`;
        if (phase) body += `\n- **当前阶段**：${phase.name}`;
        if (tasks.length > 0) body += `\n- **待办任务**：\n${tasks.map(t => `  - ${t.name}`).join('\n')}`;
        return body;
      });
      const desp = lines.join('\n\n---\n\n');
      // GET 请求避免触发 CORS 预检（POST + Content-Type 会触发 preflight，Server 酱不响应 OPTIONS）
      const url = `https://sctapi.ftqq.com/${key}.send?title=${encodeURIComponent(title)}&desp=${encodeURIComponent(desp)}`;
      await fetch(url, { method: 'GET', mode: 'no-cors' });
    } catch (err) {
      console.error('Push failed:', err);
    }
  };

  const testPush = async () => {
    if (!settings.serverChanKey) {
      alert('请先填写 Server酱 SendKey');
      return;
    }
    setPushStatus('sending');
    // 改用 GET 请求 + no-cors：绕过 CORS 预检（POST + Content-Type 会触发 preflight，
    // 而 Server 酱不响应 OPTIONS 请求，导致 fetch 抛出误报）
    const title = '🎯 项目管理系统测试推送';
    const desp = '如果你收到这条消息，说明推送配置成功！打开网页时会自动检测临期项目并推送提醒。';
    const url = `https://sctapi.ftqq.com/${settings.serverChanKey}.send?title=${encodeURIComponent(title)}&desp=${encodeURIComponent(desp)}`;
    try {
      await fetch(url, { method: 'GET', mode: 'no-cors' });
      setPushStatus('success');
      setTimeout(() => setPushStatus(null), 4000);
    } catch (err) {
      // no-cors 模式下仍然可能抛出，但消息可能已发出；提示用户去微信确认
      setPushStatus('check');
      setTimeout(() => setPushStatus(null), 5000);
    }
  };

  const requestNotificationPermission = async () => {
    if (!('Notification' in window)) {
      alert('你的浏览器不支持桌面通知');
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      saveSettings({ ...settings, notificationEnabled: true });
      new Notification('✅ 通知已开启', { body: '以后有项目临期时会通过浏览器通知你' });
    }
  };

  const triggerCheckNow = () => {
    const reminders = collectReminders(projects);
    if (reminders.length === 0) {
      alert('当前没有需要提醒的项目');
      return;
    }
    if (settings.notificationEnabled && Notification.permission === 'granted') {
      reminders.forEach(r => new Notification(`项目提醒：${r.project.name}`, { body: r.message, tag: r.project.id }));
    }
    if (settings.serverChanKey) {
      pushToServerChan(reminders, settings.serverChanKey);
    }
    alert(`已触发 ${reminders.length} 条提醒` + (settings.serverChanKey ? '（微信推送已发送）' : ''));
  };

  const handleSaveProject = (project) => {
    let updated;
    if (editingProject) {
      updated = projects.map(p => p.id === project.id ? project : p);
    } else {
      updated = [...projects, { ...project, id: Date.now().toString(), createdAt: new Date().toISOString() }];
    }
    saveProjects(updated);
    setShowModal(false);
    setEditingProject(null);
  };

  const handleDelete = (id) => {
    saveProjects(projects.filter(p => p.id !== id));
    if (selectedProject?.id === id) setSelectedProject(null);
  };

  const toggleItem = (projectId, collection, itemId) => {
    const updated = projects.map(p => {
      if (p.id === projectId) {
        return {
          ...p,
          [collection]: p[collection].map(item =>
            item.id === itemId ? { ...item, done: !item.done } : item
          )
        };
      }
      return p;
    });
    saveProjects(updated);
    if (selectedProject?.id === projectId) {
      setSelectedProject(updated.find(p => p.id === projectId));
    }
  };

  const getDaysLeft = (deadline) => Math.ceil((new Date(deadline) - now) / 86400000);

  const getProgress = (project) => {
    const items = [...(project.milestones || []), ...(project.phases || [])];
    if (!items.length) return 0;
    const done = items.filter(m => m.done).length;
    return Math.round((done / items.length) * 100);
  };

  const getStatus = (project) => {
    if (getProgress(project) === 100) return 'completed';
    const days = getDaysLeft(project.deadline);
    if (days < 0) return 'overdue';
    if (days <= 3) return 'urgent';
    if (days <= 7) return 'soon';
    return 'active';
  };

  const filtered = useMemo(() => {
    return projects.filter(p => {
      if (filterPriority !== 'all' && p.priority !== filterPriority) return false;
      if (filterStatus !== 'all' && getStatus(p) !== filterStatus) return false;
      return true;
    }).sort((a, b) => new Date(a.deadline) - new Date(b.deadline));
  }, [projects, filterPriority, filterStatus, now]);

  const stats = useMemo(() => {
    const total = projects.length;
    const overdue = projects.filter(p => getStatus(p) === 'overdue').length;
    const urgent = projects.filter(p => getStatus(p) === 'urgent').length;
    const completed = projects.filter(p => getStatus(p) === 'completed').length;
    const avgProgress = total > 0 ? Math.round(projects.reduce((sum, p) => sum + getProgress(p), 0) / total) : 0;
    const pendingReminders = collectReminders(projects).length;
    return { total, overdue, urgent, completed, avgProgress, pendingReminders };
  }, [projects, now]);

  const priorityConfig = {
    high: { label: '高', color: '#ff4d6d', bg: 'rgba(255, 77, 109, 0.12)' },
    medium: { label: '中', color: '#ffb84d', bg: 'rgba(255, 184, 77, 0.12)' },
    low: { label: '低', color: '#4dc4ff', bg: 'rgba(77, 196, 255, 0.12)' }
  };

  const statusConfig = {
    overdue: { label: '已逾期', color: '#ff4d6d' },
    urgent: { label: '紧急', color: '#ff8c42' },
    soon: { label: '即将到期', color: '#ffb84d' },
    active: { label: '进行中', color: '#4dc4ff' },
    completed: { label: '已完成', color: '#4ade80' }
  };

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', background: '#0a0e1a', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b', fontFamily: 'ui-monospace, monospace' }}>
        LOADING...
      </div>
    );
  }

  return (
    <div style={{
      minHeight: '100vh',
      background: '#0a0e1a',
      color: '#e2e8f0',
      fontFamily: '"IBM Plex Sans", -apple-system, sans-serif',
      padding: '28px',
      backgroundImage: `radial-gradient(circle at 20% 0%, rgba(77, 196, 255, 0.08) 0%, transparent 50%), radial-gradient(circle at 80% 100%, rgba(255, 77, 109, 0.06) 0%, transparent 50%)`
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap');
        * { box-sizing: border-box; }
        .mono { font-family: "JetBrains Mono", monospace; }
        .card-hover { transition: all 0.2s ease; }
        .card-hover:hover { transform: translateY(-2px); border-color: rgba(77, 196, 255, 0.3); }
        .btn-primary { background: linear-gradient(135deg, #4dc4ff 0%, #3b82f6 100%); color: white; border: none; padding: 10px 18px; border-radius: 6px; font-weight: 500; cursor: pointer; transition: all 0.2s; font-size: 13px; display: inline-flex; align-items: center; gap: 6px; }
        .btn-primary:hover { opacity: 0.9; transform: translateY(-1px); }
        .btn-ghost { background: transparent; color: #94a3b8; border: 1px solid rgba(148, 163, 184, 0.2); padding: 8px 14px; border-radius: 6px; cursor: pointer; transition: all 0.2s; font-size: 12px; display: inline-flex; align-items: center; gap: 6px; }
        .btn-ghost:hover { border-color: rgba(77, 196, 255, 0.4); color: #4dc4ff; }
        .btn-ghost.active { background: rgba(77, 196, 255, 0.1); border-color: #4dc4ff; color: #4dc4ff; }
        .input-field { background: rgba(15, 23, 42, 0.6); border: 1px solid rgba(148, 163, 184, 0.15); color: #e2e8f0; padding: 10px 14px; border-radius: 6px; width: 100%; font-family: inherit; font-size: 13px; transition: border 0.2s; }
        .input-field:focus { outline: none; border-color: #4dc4ff; }
        textarea.input-field { resize: vertical; min-height: 60px; line-height: 1.5; }
        .checkbox { width: 18px; height: 18px; border-radius: 4px; border: 1.5px solid rgba(148, 163, 184, 0.4); background: transparent; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; transition: all 0.15s; flex-shrink: 0; }
        .checkbox.checked { background: #4ade80; border-color: #4ade80; }
        .scrollbar::-webkit-scrollbar { width: 6px; height: 6px; }
        .scrollbar::-webkit-scrollbar-track { background: transparent; }
        .scrollbar::-webkit-scrollbar-thumb { background: rgba(148, 163, 184, 0.2); border-radius: 3px; }
        .progress-bar { height: 4px; background: rgba(148, 163, 184, 0.1); border-radius: 2px; overflow: hidden; }
        .pulse { animation: pulse 2s ease-in-out infinite; }
        @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
        .fade-in { animation: fadeIn 0.3s ease-out; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
        .chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 10px; font-size: 10px; font-family: "JetBrains Mono", monospace; }
      `}</style>

      <div style={{ maxWidth: '1480px', margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '28px', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <div className="mono" style={{ color: '#4dc4ff', fontSize: '11px', letterSpacing: '2px', marginBottom: '8px' }}>
              ◆ PROJECT DASHBOARD / {now.toLocaleDateString('zh-CN').replace(/\//g, '.')}
            </div>
            <h1 style={{ fontSize: '30px', fontWeight: '700', margin: 0, letterSpacing: '-0.5px' }}>
              项目管理控制台
            </h1>
            <p style={{ color: '#64748b', fontSize: '13px', margin: '6px 0 0 0' }}>
              追踪项目周期 · 阶段性计划 · 微信智能提醒
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button className="btn-ghost" onClick={triggerCheckNow} title="立即检查并推送提醒">
              <BellRing size={14} /> 检查提醒
              {stats.pendingReminders > 0 && (
                <span style={{ background: '#ff4d6d', color: 'white', fontSize: '10px', padding: '1px 6px', borderRadius: '8px', marginLeft: '2px' }}>
                  {stats.pendingReminders}
                </span>
              )}
            </button>
            <button className="btn-ghost" onClick={() => setShowSettings(true)}>
              <Settings size={14} /> 设置
            </button>
            <button className="btn-primary" onClick={() => { setEditingProject(null); setShowModal(true); }}>
              <Plus size={16} /> 新建项目
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '14px', marginBottom: '24px' }}>
          <StatCard icon={<Target size={16} />} label="项目总数" value={stats.total} color="#4dc4ff" />
          <StatCard icon={<AlertCircle size={16} />} label="已逾期" value={stats.overdue} color="#ff4d6d" alert={stats.overdue > 0} />
          <StatCard icon={<Zap size={16} />} label="紧急项目" value={stats.urgent} color="#ff8c42" alert={stats.urgent > 0} />
          <StatCard icon={<CheckCircle2 size={16} />} label="已完成" value={stats.completed} color="#4ade80" />
          <StatCard icon={<TrendingUp size={16} />} label="平均进度" value={`${stats.avgProgress}%`} color="#a78bfa" />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', gap: '6px', background: 'rgba(15, 23, 42, 0.6)', padding: '4px', borderRadius: '8px', border: '1px solid rgba(148, 163, 184, 0.1)' }}>
            {[
              { k: 'list', label: '列表视图', icon: <Layers size={13} /> },
              { k: 'timeline', label: '时间轴', icon: <BarChart3 size={13} /> },
              { k: 'calendar', label: '周/月视图', icon: <CalendarDays size={13} /> }
            ].map(v => (
              <button
                key={v.k}
                onClick={() => setView(v.k)}
                style={{
                  background: view === v.k ? 'rgba(77, 196, 255, 0.15)' : 'transparent',
                  color: view === v.k ? '#4dc4ff' : '#94a3b8',
                  border: 'none',
                  padding: '7px 14px',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontSize: '12px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  transition: 'all 0.15s'
                }}
              >
                {v.icon} {v.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {['all', 'high', 'medium', 'low'].map(p => (
              <button key={p} className={`btn-ghost ${filterPriority === p ? 'active' : ''}`} onClick={() => setFilterPriority(p)}>
                {p === 'all' ? '全部' : priorityConfig[p].label}
              </button>
            ))}
            <div style={{ width: '1px', background: 'rgba(148, 163, 184, 0.15)', margin: '0 4px' }} />
            {['all', 'overdue', 'urgent', 'active', 'completed'].map(s => (
              <button key={s} className={`btn-ghost ${filterStatus === s ? 'active' : ''}`} onClick={() => setFilterStatus(s)}>
                {s === 'all' ? '全状态' : statusConfig[s].label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: selectedProject ? '1fr 480px' : '1fr', gap: '18px' }}>
          <div>
            {filtered.length === 0 ? (
              <EmptyState onAdd={() => { setEditingProject(null); setShowModal(true); }} hasProjects={projects.length > 0} />
            ) : view === 'list' ? (
              <div style={{ display: 'grid', gap: '10px' }}>
                {filtered.map(project => (
                  <ProjectRow
                    key={project.id}
                    project={project}
                    daysLeft={getDaysLeft(project.deadline)}
                    progress={getProgress(project)}
                    status={getStatus(project)}
                    priorityConfig={priorityConfig}
                    statusConfig={statusConfig}
                    selected={selectedProject?.id === project.id}
                    onSelect={() => setSelectedProject(project)}
                    onEdit={() => { setEditingProject(project); setShowModal(true); }}
                    onDelete={() => handleDelete(project.id)}
                  />
                ))}
              </div>
            ) : view === 'timeline' ? (
              <TimelineView projects={filtered} now={now} priorityConfig={priorityConfig} onSelect={setSelectedProject} selectedId={selectedProject?.id} />
            ) : (
              <CalendarView projects={filtered} now={now} priorityConfig={priorityConfig} onSelect={setSelectedProject} />
            )}
          </div>

          {selectedProject && (
            <DetailPanel
              project={projects.find(p => p.id === selectedProject.id) || selectedProject}
              daysLeft={getDaysLeft(selectedProject.deadline)}
              progress={getProgress(projects.find(p => p.id === selectedProject.id) || selectedProject)}
              priorityConfig={priorityConfig}
              onClose={() => setSelectedProject(null)}
              onToggle={(collection, id) => toggleItem(selectedProject.id, collection, id)}
              onEdit={() => { setEditingProject(selectedProject); setShowModal(true); }}
            />
          )}
        </div>
      </div>

      {showModal && (
        <ProjectModal
          project={editingProject}
          onSave={handleSaveProject}
          onClose={() => { setShowModal(false); setEditingProject(null); }}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          onSave={saveSettings}
          onClose={() => setShowSettings(false)}
          onTest={testPush}
          onRequestNotification={requestNotificationPermission}
          pushStatus={pushStatus}
        />
      )}
    </div>
  );
}

function StatCard({ icon, label, value, color, alert }) {
  return (
    <div style={{
      background: 'rgba(15, 23, 42, 0.6)',
      border: '1px solid rgba(148, 163, 184, 0.1)',
      borderRadius: '10px',
      padding: '16px',
      position: 'relative',
      overflow: 'hidden'
    }}>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '2px', background: color, opacity: 0.6 }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: color, marginBottom: '10px' }} className={alert ? 'pulse' : ''}>
        {icon}
        <span className="mono" style={{ fontSize: '10px', letterSpacing: '1.5px', textTransform: 'uppercase' }}>{label}</span>
      </div>
      <div style={{ fontSize: '26px', fontWeight: '700', fontFamily: '"JetBrains Mono", monospace', color: '#f1f5f9' }}>
        {value}
      </div>
    </div>
  );
}

function ProjectRow({ project, daysLeft, progress, status, priorityConfig, statusConfig, selected, onSelect, onEdit, onDelete }) {
  const p = priorityConfig[project.priority];
  const s = statusConfig[status];
  const isOverdue = status === 'overdue';
  const currentPhase = project.phases?.find(ph => !ph.done);

  return (
    <div
      className="card-hover fade-in"
      onClick={onSelect}
      style={{
        background: selected ? 'rgba(77, 196, 255, 0.05)' : 'rgba(15, 23, 42, 0.6)',
        border: `1px solid ${selected ? 'rgba(77, 196, 255, 0.4)' : 'rgba(148, 163, 184, 0.1)'}`,
        borderLeft: `3px solid ${p.color}`,
        borderRadius: '10px',
        padding: '16px 18px',
        cursor: 'pointer',
        display: 'grid',
        gridTemplateColumns: '1fr auto',
        gap: '16px',
        alignItems: 'center'
      }}
    >
      <div style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
          <span className="chip" style={{ background: p.bg, color: p.color, fontWeight: '600' }}>{p.label}</span>
          <span className="mono" style={{ fontSize: '10px', color: s.color }}>● {s.label}</span>
          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '600', color: '#f1f5f9' }}>{project.name}</h3>
          {currentPhase && (
            <span className="chip" style={{ background: 'rgba(167, 139, 250, 0.12)', color: '#a78bfa' }}>
              <Package size={10} /> {currentPhase.name}
            </span>
          )}
        </div>
        {project.description && (
          <p style={{ margin: '0 0 10px 0', fontSize: '12px', color: '#94a3b8', lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
            {project.description}
          </p>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', fontSize: '11px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#64748b' }}>
            <Calendar size={12} />
            <span className="mono">{project.deadline}</span>
          </div>
          {project.phases?.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#64748b' }}>
              <Layers size={12} />
              <span className="mono">{project.phases.filter(ph => ph.done).length}/{project.phases.length} 阶段</span>
            </div>
          )}
          {project.tasks?.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#64748b' }}>
              <CheckCircle2 size={12} />
              <span className="mono">{project.tasks.filter(t => t.done).length}/{project.tasks.length} 任务</span>
            </div>
          )}
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: '10px', maxWidth: '280px', minWidth: '140px' }}>
            <div className="progress-bar" style={{ flex: 1 }}>
              <div style={{ width: `${progress}%`, height: '100%', background: progress === 100 ? '#4ade80' : p.color, transition: 'width 0.3s' }} />
            </div>
            <span className="mono" style={{ color: '#94a3b8', fontSize: '11px', minWidth: '32px' }}>{progress}%</span>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
        <div style={{ textAlign: 'right' }}>
          <div className="mono" style={{
            fontSize: '22px',
            fontWeight: '700',
            color: isOverdue ? '#ff4d6d' : daysLeft <= 3 ? '#ff8c42' : daysLeft <= 7 ? '#ffb84d' : '#4dc4ff',
            lineHeight: 1
          }}>
            {isOverdue ? Math.abs(daysLeft) : daysLeft}
          </div>
          <div className="mono" style={{ fontSize: '9px', color: '#64748b', marginTop: '3px', letterSpacing: '1px' }}>
            {isOverdue ? '天已逾期' : '天剩余'}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <button onClick={(e) => { e.stopPropagation(); onEdit(); }} style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px' }}>
            <Edit3 size={14} />
          </button>
          <button onClick={(e) => { e.stopPropagation(); if (confirm('确定删除该项目吗？')) onDelete(); }} style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px' }}>
            <Trash2 size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

function TimelineView({ projects, now, priorityConfig, onSelect, selectedId }) {
  const allDates = [];
  projects.forEach(p => {
    allDates.push(new Date(p.deadline));
    p.phases?.forEach(ph => { if (ph.endDate) allDates.push(new Date(ph.endDate)); if (ph.startDate) allDates.push(new Date(ph.startDate)); });
    p.milestones?.forEach(m => { if (m.date) allDates.push(new Date(m.date)); });
  });
  if (allDates.length === 0) return <EmptyState onAdd={() => {}} hasProjects={false} />;

  const minDate = new Date(Math.min(...allDates, now));
  const maxDate = new Date(Math.max(...allDates));
  const totalMs = maxDate - minDate;
  const toPct = (date) => totalMs > 0 ? ((new Date(date) - minDate) / totalMs) * 100 : 0;
  const nowPct = toPct(now);

  const months = [];
  const cursor = new Date(minDate.getFullYear(), minDate.getMonth(), 1);
  while (cursor <= maxDate) {
    months.push(new Date(cursor));
    cursor.setMonth(cursor.getMonth() + 1);
  }

  return (
    <div style={{ background: 'rgba(15, 23, 42, 0.6)', border: '1px solid rgba(148, 163, 184, 0.1)', borderRadius: '10px', padding: '24px' }}>
      <div style={{ position: 'relative', marginBottom: '20px', height: '24px' }}>
        {months.map((m, i) => (
          <div key={i} style={{ position: 'absolute', left: `${toPct(m)}%`, top: 0, fontSize: '10px', color: '#64748b', fontFamily: 'JetBrains Mono', transform: 'translateX(-50%)' }}>
            {m.getFullYear()}.{String(m.getMonth() + 1).padStart(2, '0')}
          </div>
        ))}
        <div style={{ position: 'absolute', left: `${nowPct}%`, top: '16px', width: '2px', height: 'calc(100% + 24px)', background: '#4dc4ff', boxShadow: '0 0 8px rgba(77, 196, 255, 0.6)', zIndex: 10 }} />
        <div style={{ position: 'absolute', left: `${nowPct}%`, top: '18px', transform: 'translateX(-50%)', color: '#4dc4ff', fontSize: '9px', fontFamily: 'JetBrains Mono', whiteSpace: 'nowrap' }}>
          NOW
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '36px' }}>
        {projects.map(project => {
          const p = priorityConfig[project.priority];
          const startPct = project.phases?.length > 0 && project.phases[0].startDate ? toPct(project.phases[0].startDate) : toPct(project.createdAt || now);
          const endPct = toPct(project.deadline);
          return (
            <div key={project.id} onClick={() => onSelect(project)} style={{ cursor: 'pointer', padding: '10px', background: selectedId === project.id ? 'rgba(77, 196, 255, 0.08)' : 'transparent', borderRadius: '8px', transition: 'background 0.15s' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: p.color }} />
                <span style={{ fontSize: '13px', fontWeight: '500', color: '#e2e8f0' }}>{project.name}</span>
                <span className="mono" style={{ fontSize: '10px', color: '#64748b', marginLeft: 'auto' }}>{project.deadline}</span>
              </div>
              <div style={{ position: 'relative', height: '28px', background: 'rgba(148, 163, 184, 0.05)', borderRadius: '4px' }}>
                <div style={{
                  position: 'absolute',
                  left: `${startPct}%`,
                  width: `${Math.max(endPct - startPct, 1)}%`,
                  top: '6px',
                  height: '16px',
                  background: `linear-gradient(90deg, ${p.color}40, ${p.color}80)`,
                  borderLeft: `2px solid ${p.color}`,
                  borderRadius: '3px'
                }} />
                {project.phases?.map((ph) => ph.endDate && (
                  <div key={ph.id} title={ph.name} style={{
                    position: 'absolute',
                    left: `${toPct(ph.endDate)}%`,
                    top: '4px',
                    width: '3px',
                    height: '20px',
                    background: ph.done ? '#4ade80' : '#ffb84d',
                    transform: 'translateX(-50%)',
                    borderRadius: '2px'
                  }} />
                ))}
                {project.milestones?.map(m => m.date && (
                  <div key={m.id} title={m.name} style={{
                    position: 'absolute',
                    left: `${toPct(m.date)}%`,
                    top: '2px',
                    width: '10px',
                    height: '10px',
                    background: m.done ? '#4ade80' : p.color,
                    border: '2px solid #0a0e1a',
                    borderRadius: '50%',
                    transform: 'translateX(-50%)'
                  }} />
                ))}
                <div style={{
                  position: 'absolute',
                  left: `${endPct}%`,
                  top: 0,
                  transform: 'translateX(-50%)',
                  width: '2px',
                  height: '28px',
                  background: '#ff4d6d'
                }} />
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', gap: '16px', marginTop: '20px', paddingTop: '16px', borderTop: '1px solid rgba(148, 163, 184, 0.1)', fontSize: '10px', color: '#64748b', fontFamily: 'JetBrains Mono' }}>
        <span>● 项目周期</span>
        <span>| 阶段节点</span>
        <span>● 里程碑</span>
        <span style={{ color: '#ff4d6d' }}>| 截止线</span>
        <span style={{ color: '#4dc4ff' }}>| 当前</span>
      </div>
    </div>
  );
}

function CalendarView({ projects, now, priorityConfig, onSelect }) {
  const [viewMode, setViewMode] = useState('week');
  
  const getWeekRange = () => {
    const start = new Date(now);
    const dayOfWeek = now.getDay() === 0 ? 7 : now.getDay();
    start.setDate(now.getDate() - dayOfWeek + 1);
    start.setHours(0, 0, 0, 0);
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      days.push(d);
    }
    return days;
  };

  const getMonthRange = () => {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    const days = [];
    const firstDay = start.getDay() === 0 ? 6 : start.getDay() - 1;
    for (let i = firstDay; i > 0; i--) {
      const d = new Date(start);
      d.setDate(start.getDate() - i);
      days.push(d);
    }
    for (let d = 1; d <= end.getDate(); d++) {
      days.push(new Date(now.getFullYear(), now.getMonth(), d));
    }
    while (days.length % 7 !== 0) {
      const last = days[days.length - 1];
      const next = new Date(last);
      next.setDate(last.getDate() + 1);
      days.push(next);
    }
    return days;
  };

  const days = viewMode === 'week' ? getWeekRange() : getMonthRange();
  
  const getItemsForDay = (day) => {
    const items = [];
    const dayStr = day.toISOString().split('T')[0];
    projects.forEach(p => {
      if (p.deadline === dayStr) items.push({ type: 'deadline', project: p, label: '截止' });
      p.phases?.forEach(ph => {
        if (ph.endDate === dayStr) items.push({ type: 'phase', project: p, label: `${ph.name} 结束` });
        if (ph.startDate === dayStr) items.push({ type: 'phase-start', project: p, label: `${ph.name} 开始` });
      });
      p.milestones?.forEach(m => {
        if (m.date === dayStr) items.push({ type: 'milestone', project: p, label: m.name });
      });
    });
    return items;
  };

  const weekDays = ['一', '二', '三', '四', '五', '六', '日'];

  return (
    <div style={{ background: 'rgba(15, 23, 42, 0.6)', border: '1px solid rgba(148, 163, 184, 0.1)', borderRadius: '10px', padding: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
        <div className="mono" style={{ fontSize: '14px', color: '#f1f5f9' }}>
          {viewMode === 'week' ? `${days[0].getMonth() + 1}月 第${Math.ceil(days[0].getDate() / 7)}周` : `${now.getFullYear()}年 ${now.getMonth() + 1}月`}
        </div>
        <div style={{ display: 'flex', gap: '4px' }}>
          <button className={`btn-ghost ${viewMode === 'week' ? 'active' : ''}`} onClick={() => setViewMode('week')}>周</button>
          <button className={`btn-ghost ${viewMode === 'month' ? 'active' : ''}`} onClick={() => setViewMode('month')}>月</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px' }}>
        {weekDays.map(d => (
          <div key={d} className="mono" style={{ fontSize: '10px', color: '#64748b', textAlign: 'center', padding: '6px', letterSpacing: '1px' }}>
            {d}
          </div>
        ))}
        {days.map((day, i) => {
          const items = getItemsForDay(day);
          const isToday = day.toDateString() === now.toDateString();
          const isThisMonth = day.getMonth() === now.getMonth();
          return (
            <div key={i} style={{
              minHeight: viewMode === 'week' ? '120px' : '80px',
              background: isToday ? 'rgba(77, 196, 255, 0.08)' : 'rgba(15, 23, 42, 0.4)',
              border: `1px solid ${isToday ? 'rgba(77, 196, 255, 0.4)' : 'rgba(148, 163, 184, 0.08)'}`,
              borderRadius: '6px',
              padding: '8px',
              opacity: isThisMonth ? 1 : 0.4
            }}>
              <div className="mono" style={{
                fontSize: '11px',
                color: isToday ? '#4dc4ff' : '#94a3b8',
                fontWeight: isToday ? '700' : '500',
                marginBottom: '6px'
              }}>
                {day.getDate()}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                {items.slice(0, viewMode === 'week' ? 4 : 2).map((item, idx) => {
                  const p = priorityConfig[item.project.priority];
                  const color = item.type === 'deadline' ? '#ff4d6d' : item.type === 'milestone' ? p.color : '#a78bfa';
                  return (
                    <div
                      key={idx}
                      onClick={() => onSelect(item.project)}
                      style={{
                        fontSize: '10px',
                        padding: '3px 5px',
                        background: `${color}20`,
                        borderLeft: `2px solid ${color}`,
                        color: '#e2e8f0',
                        borderRadius: '2px',
                        cursor: 'pointer',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}
                      title={`${item.project.name} - ${item.label}`}
                    >
                      {item.project.name}
                    </div>
                  );
                })}
                {items.length > (viewMode === 'week' ? 4 : 2) && (
                  <div className="mono" style={{ fontSize: '9px', color: '#64748b' }}>+{items.length - (viewMode === 'week' ? 4 : 2)}</div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DetailPanel({ project, daysLeft, progress, priorityConfig, onClose, onToggle, onEdit }) {
  const p = priorityConfig[project.priority];
  const isOverdue = daysLeft < 0;
  const [expandedPhase, setExpandedPhase] = useState(null);

  return (
    <div className="fade-in scrollbar" style={{
      background: 'rgba(15, 23, 42, 0.85)',
      border: '1px solid rgba(148, 163, 184, 0.15)',
      borderRadius: '10px',
      padding: '22px',
      position: 'sticky',
      top: '20px',
      maxHeight: 'calc(100vh - 40px)',
      overflowY: 'auto'
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
        <div className="mono" style={{ color: p.color, fontSize: '10px', letterSpacing: '1.5px' }}>
          ◆ PROJECT DETAIL
        </div>
        <div style={{ display: 'flex', gap: '4px' }}>
          <button onClick={onEdit} style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer' }}>
            <Edit3 size={16} />
          </button>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer' }}>
            <X size={18} />
          </button>
        </div>
      </div>

      <h2 style={{ margin: '0 0 10px 0', fontSize: '20px', fontWeight: '700', color: '#f1f5f9' }}>{project.name}</h2>

      {project.description && (
        <p style={{ color: '#94a3b8', fontSize: '13px', lineHeight: 1.6, margin: '0 0 16px 0' }}>
          {project.description}
        </p>
      )}

      {project.reminderDays && project.reminderDays.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '14px', padding: '8px 10px', background: 'rgba(255, 184, 77, 0.08)', borderRadius: '6px', border: '1px solid rgba(255, 184, 77, 0.2)' }}>
          <Bell size={12} color="#ffb84d" />
          <span className="mono" style={{ fontSize: '10px', color: '#ffb84d', letterSpacing: '0.5px' }}>
            提醒：截止前 {project.reminderDays.filter(d => d > 0).join('/')} 天{project.reminderDays.includes(0) ? ' + 当天' : ''}
          </span>
        </div>
      )}

      <div style={{
        background: isOverdue ? 'rgba(255, 77, 109, 0.08)' : 'rgba(77, 196, 255, 0.05)',
        border: `1px solid ${isOverdue ? 'rgba(255, 77, 109, 0.3)' : 'rgba(77, 196, 255, 0.15)'}`,
        borderRadius: '8px',
        padding: '14px',
        marginBottom: '18px',
        textAlign: 'center'
      }}>
        <div className="mono" style={{ fontSize: '10px', color: '#64748b', letterSpacing: '1.5px', marginBottom: '4px' }}>
          {isOverdue ? 'OVERDUE BY' : 'TIME REMAINING'}
        </div>
        <div className="mono" style={{ fontSize: '36px', fontWeight: '700', color: isOverdue ? '#ff4d6d' : '#4dc4ff', lineHeight: 1 }}>
          {Math.abs(daysLeft)}
          <span style={{ fontSize: '13px', color: '#64748b', fontWeight: '400', marginLeft: '6px' }}>DAYS</span>
        </div>
        <div style={{ fontSize: '11px', color: '#64748b', marginTop: '6px' }}>
          截止：{new Date(project.deadline).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })}
        </div>
      </div>

      <div style={{ marginBottom: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
          <span className="mono" style={{ fontSize: '10px', color: '#64748b', letterSpacing: '1.5px' }}>OVERALL PROGRESS</span>
          <span className="mono" style={{ fontSize: '12px', color: '#f1f5f9', fontWeight: '600' }}>{progress}%</span>
        </div>
        <div className="progress-bar" style={{ height: '6px' }}>
          <div style={{ width: `${progress}%`, height: '100%', background: progress === 100 ? '#4ade80' : `linear-gradient(90deg, ${p.color}, #4dc4ff)`, transition: 'width 0.3s' }} />
        </div>
      </div>

      {project.phases?.length > 0 && (
        <Section title="详细阶段计划" icon={<Layers size={12} />} count={`${project.phases.filter(ph => ph.done).length}/${project.phases.length}`}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {project.phases.map((ph, i) => (
              <div key={ph.id} style={{
                background: 'rgba(15, 23, 42, 0.6)',
                border: `1px solid ${ph.done ? 'rgba(74, 222, 128, 0.25)' : 'rgba(148, 163, 184, 0.1)'}`,
                borderRadius: '6px',
                overflow: 'hidden'
              }}>
                <div
                  onClick={() => setExpandedPhase(expandedPhase === ph.id ? null : ph.id)}
                  style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}
                >
                  <div
                    onClick={(e) => { e.stopPropagation(); onToggle('phases', ph.id); }}
                    className={`checkbox ${ph.done ? 'checked' : ''}`}
                  >
                    {ph.done && <CheckCircle2 size={14} color="white" />}
                  </div>
                  <span className="mono" style={{ fontSize: '10px', color: '#a78bfa' }}>P{i + 1}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '13px', color: ph.done ? '#64748b' : '#e2e8f0', fontWeight: '500', textDecoration: ph.done ? 'line-through' : 'none' }}>
                      {ph.name}
                    </div>
                    {(ph.startDate || ph.endDate) && (
                      <div className="mono" style={{ fontSize: '10px', color: '#64748b', marginTop: '2px' }}>
                        {ph.startDate || '?'} → {ph.endDate || '?'}
                      </div>
                    )}
                  </div>
                  {expandedPhase === ph.id ? <ChevronDown size={14} color="#64748b" /> : <ChevronRight size={14} color="#64748b" />}
                </div>
                {expandedPhase === ph.id && (
                  <div style={{ padding: '0 12px 12px 40px', borderTop: '1px solid rgba(148, 163, 184, 0.08)', paddingTop: '10px' }}>
                    {ph.description && (
                      <div style={{ marginBottom: '10px' }}>
                        <div className="mono" style={{ fontSize: '9px', color: '#64748b', letterSpacing: '1px', marginBottom: '4px' }}>DESCRIPTION</div>
                        <p style={{ margin: 0, fontSize: '12px', color: '#cbd5e1', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{ph.description}</p>
                      </div>
                    )}
                    {ph.deliverables && (
                      <div style={{ marginBottom: '10px' }}>
                        <div className="mono" style={{ fontSize: '9px', color: '#64748b', letterSpacing: '1px', marginBottom: '4px' }}>
                          <Package size={10} style={{ display: 'inline', marginRight: '4px' }} />DELIVERABLES
                        </div>
                        <p style={{ margin: 0, fontSize: '12px', color: '#a78bfa', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{ph.deliverables}</p>
                      </div>
                    )}
                    {!ph.description && !ph.deliverables && (
                      <div style={{ fontSize: '11px', color: '#64748b', fontStyle: 'italic' }}>暂无详细描述</div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </Section>
      )}

      {project.milestones?.length > 0 && (
        <Section title="里程碑" icon={<Flag size={12} />} count={`${project.milestones.filter(m => m.done).length}/${project.milestones.length}`}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {project.milestones.map((m, i) => (
              <div key={m.id} onClick={() => onToggle('milestones', m.id)} style={{
                display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 10px',
                background: 'rgba(15, 23, 42, 0.5)', borderRadius: '6px',
                border: '1px solid rgba(148, 163, 184, 0.08)', cursor: 'pointer'
              }}>
                <div className={`checkbox ${m.done ? 'checked' : ''}`}>
                  {m.done && <CheckCircle2 size={14} color="white" />}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '12px', color: m.done ? '#64748b' : '#e2e8f0', textDecoration: m.done ? 'line-through' : 'none' }}>{m.name}</div>
                  {m.date && <div className="mono" style={{ fontSize: '10px', color: '#64748b', marginTop: '2px' }}>{m.date}</div>}
                </div>
                <span className="mono" style={{ fontSize: '10px', color: '#64748b' }}>M{i + 1}</span>
              </div>
            ))}
          </div>
        </Section>
      )}

      {project.tasks?.length > 0 && (
        <Section title="任务清单" icon={<Circle size={12} />} count={`${project.tasks.filter(t => !t.done).length} 待办`}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {project.tasks.map(t => (
              <div key={t.id} onClick={() => onToggle('tasks', t.id)} style={{
                display: 'flex', alignItems: 'center', gap: '10px', padding: '6px 8px',
                borderRadius: '4px', cursor: 'pointer'
              }}>
                <div className={`checkbox ${t.done ? 'checked' : ''}`}>
                  {t.done && <CheckCircle2 size={14} color="white" />}
                </div>
                <span style={{ fontSize: '12px', color: t.done ? '#64748b' : '#cbd5e1', textDecoration: t.done ? 'line-through' : 'none', flex: 1 }}>
                  {t.name}
                </span>
              </div>
            ))}
          </div>
        </Section>
      )}

      {project.links?.length > 0 && (
        <Section title="参考链接" icon={<Link2 size={12} />} count={project.links.length}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {project.links.map(l => (
              <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer" style={{
                display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 10px',
                background: 'rgba(15, 23, 42, 0.5)', borderRadius: '4px',
                textDecoration: 'none', color: '#4dc4ff', fontSize: '12px', transition: 'background 0.15s'
              }}
              onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(77, 196, 255, 0.1)'}
              onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(15, 23, 42, 0.5)'}
              >
                <ExternalLink size={11} />
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.title || l.url}</span>
              </a>
            ))}
          </div>
        </Section>
      )}

      {project.notes && (
        <Section title="备注" icon={<StickyNote size={12} />}>
          <div style={{
            padding: '10px 12px',
            background: 'rgba(255, 184, 77, 0.05)',
            border: '1px solid rgba(255, 184, 77, 0.15)',
            borderRadius: '6px',
            fontSize: '12px',
            color: '#e2e8f0',
            lineHeight: 1.6,
            whiteSpace: 'pre-wrap'
          }}>
            {project.notes}
          </div>
        </Section>
      )}
    </div>
  );
}

function Section({ title, icon, count, children }) {
  return (
    <div style={{ marginBottom: '18px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#94a3b8' }}>
          {icon}
          <span className="mono" style={{ fontSize: '10px', letterSpacing: '1.5px', textTransform: 'uppercase' }}>{title}</span>
        </div>
        {count !== undefined && <span className="mono" style={{ fontSize: '10px', color: '#64748b' }}>{count}</span>}
      </div>
      {children}
    </div>
  );
}

function EmptyState({ onAdd, hasProjects }) {
  return (
    <div style={{ background: 'rgba(15, 23, 42, 0.4)', border: '1px dashed rgba(148, 163, 184, 0.2)', borderRadius: '12px', padding: '70px 40px', textAlign: 'center' }}>
      <Target size={40} style={{ color: '#4dc4ff', opacity: 0.5, marginBottom: '14px' }} />
      <h3 style={{ margin: '0 0 8px 0', color: '#cbd5e1', fontSize: '16px' }}>
        {hasProjects ? '当前筛选条件下没有项目' : '还没有项目'}
      </h3>
      <p style={{ margin: '0 0 20px 0', color: '#64748b', fontSize: '13px' }}>
        {hasProjects ? '试试调整筛选条件' : '开始添加第一个项目'}
      </p>
      {!hasProjects && <button className="btn-primary" onClick={onAdd}><Plus size={16} /> 创建第一个项目</button>}
    </div>
  );
}

function SettingsModal({ settings, onSave, onClose, onTest, onRequestNotification, pushStatus }) {
  const [form, setForm] = useState(settings);

  const handleSave = () => {
    onSave(form);
    onClose();
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }} onClick={onClose}>
      <div className="scrollbar fade-in" onClick={(e) => e.stopPropagation()} style={{
        background: '#0f172a', border: '1px solid rgba(148, 163, 184, 0.2)', borderRadius: '12px',
        padding: '26px', width: '100%', maxWidth: '560px', maxHeight: '90vh', overflowY: 'auto'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <div>
            <div className="mono" style={{ color: '#4dc4ff', fontSize: '10px', letterSpacing: '1.5px', marginBottom: '4px' }}>◆ NOTIFICATION SETTINGS</div>
            <h2 style={{ margin: 0, fontSize: '20px', fontWeight: '700' }}>提醒设置</h2>
          </div>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer' }}><X size={20} /></button>
        </div>

        <div style={{ background: 'rgba(77, 196, 255, 0.05)', border: '1px solid rgba(77, 196, 255, 0.2)', borderRadius: '8px', padding: '16px', marginBottom: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
            <Send size={14} color="#4dc4ff" />
            <span style={{ fontSize: '14px', fontWeight: '600', color: '#f1f5f9' }}>微信推送 · Server 酱</span>
          </div>
          <p style={{ margin: '0 0 12px 0', fontSize: '12px', color: '#94a3b8', lineHeight: 1.6 }}>
            1. 访问 <a href="https://sct.ftqq.com" target="_blank" rel="noopener noreferrer" style={{ color: '#4dc4ff' }}>sct.ftqq.com</a> 用微信扫码登录<br/>
            2. 进入"SendKey"页面，复制你的 Key<br/>
            3. 粘贴到下方并测试推送
          </p>
          <input
            className="input-field"
            type="password"
            placeholder="SCT... 填入你的 SendKey"
            value={form.serverChanKey}
            onChange={(e) => setForm({ ...form, serverChanKey: e.target.value })}
            style={{ marginBottom: '8px' }}
          />
          <button className="btn-ghost" onClick={() => { onSave({ ...form }); onTest(); }} disabled={pushStatus === 'sending'}>
            <Send size={12} />
            {pushStatus === 'sending' ? '推送中...' : pushStatus === 'success' ? '✓ 请求已发送，请查看微信' : pushStatus === 'check' ? '⚠ 请查看微信确认' : pushStatus === 'error' ? '✗ 网络失败' : '测试推送'}
          </button>
          <p style={{ margin: '8px 0 0 0', fontSize: '10px', color: '#64748b', lineHeight: 1.5 }}>
            ℹ️ 由于浏览器安全限制，页面无法读取推送接口的响应，成功与否<strong style={{ color: '#ffb84d' }}>请以微信实际收到消息为准</strong>。
          </p>
        </div>

        <div style={{ background: 'rgba(167, 139, 250, 0.05)', border: '1px solid rgba(167, 139, 250, 0.2)', borderRadius: '8px', padding: '16px', marginBottom: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
            <Bell size={14} color="#a78bfa" />
            <span style={{ fontSize: '14px', fontWeight: '600', color: '#f1f5f9' }}>浏览器桌面通知</span>
          </div>
          <p style={{ margin: '0 0 12px 0', fontSize: '12px', color: '#94a3b8', lineHeight: 1.6 }}>
            打开此页面时，会自动弹出桌面通知（需授权）
          </p>
          <button className="btn-ghost" onClick={onRequestNotification}>
            <Bell size={12} /> {form.notificationEnabled ? '已授权 · 重新授权' : '授权通知'}
          </button>
        </div>

        <div style={{ background: 'rgba(255, 184, 77, 0.05)', border: '1px solid rgba(255, 184, 77, 0.15)', borderRadius: '8px', padding: '14px', marginBottom: '18px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
            <AlertCircle size={12} color="#ffb84d" />
            <span className="mono" style={{ fontSize: '10px', color: '#ffb84d', letterSpacing: '1px' }}>IMPORTANT</span>
          </div>
          <p style={{ margin: 0, fontSize: '11px', color: '#cbd5e1', lineHeight: 1.6 }}>
            页面只在你<strong style={{ color: '#ffb84d' }}>打开时</strong>触发提醒检测。要 24 小时后台自动推送，请使用顶部"检查提醒"按钮手动触发，或使用配套的独立定时脚本。
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
          <button className="btn-ghost" onClick={onClose}>取消</button>
          <button className="btn-primary" onClick={handleSave}><CheckCircle2 size={14} /> 保存设置</button>
        </div>
      </div>
    </div>
  );
}

function ProjectModal({ project, onSave, onClose }) {
  const [form, setForm] = useState(project || {
    name: '', description: '', priority: 'medium', deadline: '',
    phases: [], milestones: [], tasks: [], links: [], notes: '',
    reminderDays: [7, 3, 1, 0]
  });
  const [activeTab, setActiveTab] = useState('basic');
  const [newPhase, setNewPhase] = useState({ name: '', startDate: '', endDate: '', description: '', deliverables: '' });
  const [newMilestone, setNewMilestone] = useState({ name: '', date: '' });
  const [newTask, setNewTask] = useState('');
  const [newLink, setNewLink] = useState({ title: '', url: '' });

  const addPhase = () => {
    if (!newPhase.name.trim()) return;
    setForm({ ...form, phases: [...form.phases, { id: Date.now().toString(), ...newPhase, done: false }] });
    setNewPhase({ name: '', startDate: '', endDate: '', description: '', deliverables: '' });
  };
  const removePhase = (id) => setForm({ ...form, phases: form.phases.filter(p => p.id !== id) });

  const addMilestone = () => {
    if (!newMilestone.name.trim()) return;
    setForm({ ...form, milestones: [...form.milestones, { id: Date.now().toString(), ...newMilestone, done: false }] });
    setNewMilestone({ name: '', date: '' });
  };
  const removeMilestone = (id) => setForm({ ...form, milestones: form.milestones.filter(m => m.id !== id) });

  const addTask = () => {
    if (!newTask.trim()) return;
    setForm({ ...form, tasks: [...form.tasks, { id: Date.now().toString(), name: newTask, done: false }] });
    setNewTask('');
  };
  const removeTask = (id) => setForm({ ...form, tasks: form.tasks.filter(t => t.id !== id) });

  const addLink = () => {
    if (!newLink.url.trim()) return;
    setForm({ ...form, links: [...form.links, { id: Date.now().toString(), ...newLink }] });
    setNewLink({ title: '', url: '' });
  };
  const removeLink = (id) => setForm({ ...form, links: form.links.filter(l => l.id !== id) });

  const toggleReminderDay = (day) => {
    const days = form.reminderDays.includes(day) ? form.reminderDays.filter(d => d !== day) : [...form.reminderDays, day];
    setForm({ ...form, reminderDays: days.sort((a, b) => b - a) });
  };

  const handleSubmit = () => {
    if (!form.name.trim() || !form.deadline) {
      alert('请填写项目名称和截止日期');
      return;
    }
    onSave(form);
  };

  const tabs = [
    { k: 'basic', label: '基本信息', icon: <FileText size={12} /> },
    { k: 'phases', label: '阶段计划', icon: <Layers size={12} /> },
    { k: 'items', label: '里程碑/任务', icon: <Flag size={12} /> },
    { k: 'extra', label: '备注链接', icon: <StickyNote size={12} /> },
    { k: 'reminder', label: '提醒设置', icon: <Bell size={12} /> }
  ];

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }} onClick={onClose}>
      <div className="scrollbar fade-in" onClick={(e) => e.stopPropagation()} style={{
        background: '#0f172a', border: '1px solid rgba(148, 163, 184, 0.2)', borderRadius: '12px',
        padding: '24px', width: '100%', maxWidth: '640px', maxHeight: '92vh', overflowY: 'auto'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
          <div>
            <div className="mono" style={{ color: '#4dc4ff', fontSize: '10px', letterSpacing: '1.5px', marginBottom: '4px' }}>
              ◆ {project ? 'EDIT PROJECT' : 'NEW PROJECT'}
            </div>
            <h2 style={{ margin: 0, fontSize: '20px', fontWeight: '700' }}>{project ? '编辑项目' : '新建项目'}</h2>
          </div>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer' }}><X size={20} /></button>
        </div>

        <div style={{ display: 'flex', gap: '4px', marginBottom: '18px', borderBottom: '1px solid rgba(148, 163, 184, 0.1)', overflowX: 'auto' }}>
          {tabs.map(t => (
            <button key={t.k} onClick={() => setActiveTab(t.k)} style={{
              background: 'transparent',
              color: activeTab === t.k ? '#4dc4ff' : '#94a3b8',
              border: 'none',
              borderBottom: `2px solid ${activeTab === t.k ? '#4dc4ff' : 'transparent'}`,
              padding: '8px 14px',
              cursor: 'pointer',
              fontSize: '12px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
              transition: 'all 0.15s'
            }}>
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        <div style={{ minHeight: '320px' }}>
          {activeTab === 'basic' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label className="mono" style={labelStyle}>项目名称 *</label>
                <input className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="例如：Q2 产品发布" />
              </div>
              <div>
                <label className="mono" style={labelStyle}>项目描述</label>
                <textarea className="input-field" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="项目的目标、背景或关键说明" />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="mono" style={labelStyle}>截止日期 *</label>
                  <input className="input-field" type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
                </div>
                <div>
                  <label className="mono" style={labelStyle}>优先级</label>
                  <select className="input-field" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                    <option value="high">高优先级</option>
                    <option value="medium">中优先级</option>
                    <option value="low">低优先级</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'phases' && (
            <div>
              <div style={{ marginBottom: '12px', fontSize: '11px', color: '#94a3b8', lineHeight: 1.6 }}>
                将项目拆分为阶段（如：调研 / 设计 / 开发 / 测试 / 上线），每个阶段可填写详细计划和交付物
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
                {form.phases.map((ph, i) => (
                  <div key={ph.id} style={{ background: 'rgba(15, 23, 42, 0.5)', border: '1px solid rgba(167, 139, 250, 0.2)', borderRadius: '6px', padding: '10px 12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                      <span className="mono" style={{ fontSize: '10px', color: '#a78bfa' }}>P{i + 1}</span>
                      <span style={{ flex: 1, fontSize: '13px', fontWeight: '500' }}>{ph.name}</span>
                      {ph.startDate && ph.endDate && <span className="mono" style={{ fontSize: '10px', color: '#64748b' }}>{ph.startDate}→{ph.endDate}</span>}
                      <button onClick={() => removePhase(ph.id)} style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer' }}><X size={14} /></button>
                    </div>
                    {ph.description && <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '4px', lineHeight: 1.5 }}>{ph.description}</div>}
                    {ph.deliverables && <div style={{ fontSize: '11px', color: '#a78bfa', marginTop: '4px' }}>📦 {ph.deliverables}</div>}
                  </div>
                ))}
              </div>

              <div style={{ background: 'rgba(15, 23, 42, 0.4)', border: '1px dashed rgba(148, 163, 184, 0.2)', borderRadius: '8px', padding: '12px' }}>
                <div className="mono" style={{ fontSize: '10px', color: '#94a3b8', letterSpacing: '1px', marginBottom: '8px' }}>新增阶段</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <input className="input-field" placeholder="阶段名称（如：需求调研）" value={newPhase.name} onChange={(e) => setNewPhase({ ...newPhase, name: e.target.value })} />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <input className="input-field" type="date" placeholder="开始" value={newPhase.startDate} onChange={(e) => setNewPhase({ ...newPhase, startDate: e.target.value })} />
                    <input className="input-field" type="date" placeholder="结束" value={newPhase.endDate} onChange={(e) => setNewPhase({ ...newPhase, endDate: e.target.value })} />
                  </div>
                  <textarea className="input-field" placeholder="详细计划描述（要做什么、怎么做）" value={newPhase.description} onChange={(e) => setNewPhase({ ...newPhase, description: e.target.value })} />
                  <input className="input-field" placeholder="交付物（产出什么，用逗号分隔）" value={newPhase.deliverables} onChange={(e) => setNewPhase({ ...newPhase, deliverables: e.target.value })} />
                  <button className="btn-ghost" onClick={addPhase} style={{ justifyContent: 'center' }}><Plus size={14} /> 添加阶段</button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'items' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <div>
                <label className="mono" style={labelStyle}>里程碑 ({form.milestones.length})</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '8px' }}>
                  {form.milestones.map((m, i) => (
                    <div key={m.id} style={{ display: 'flex', gap: '8px', alignItems: 'center', background: 'rgba(15, 23, 42, 0.5)', padding: '6px 10px', borderRadius: '4px' }}>
                      <span className="mono" style={{ fontSize: '10px', color: '#4dc4ff' }}>M{i + 1}</span>
                      <span style={{ flex: 1, fontSize: '12px' }}>{m.name}</span>
                      {m.date && <span className="mono" style={{ fontSize: '10px', color: '#64748b' }}>{m.date}</span>}
                      <button onClick={() => removeMilestone(m.id)} style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer' }}><X size={12} /></button>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 140px auto', gap: '6px' }}>
                  <input className="input-field" placeholder="里程碑名称" value={newMilestone.name} onChange={(e) => setNewMilestone({ ...newMilestone, name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addMilestone()} />
                  <input className="input-field" type="date" value={newMilestone.date} onChange={(e) => setNewMilestone({ ...newMilestone, date: e.target.value })} />
                  <button className="btn-ghost" onClick={addMilestone}><Plus size={12} /></button>
                </div>
              </div>

              <div>
                <label className="mono" style={labelStyle}>任务清单 ({form.tasks.length})</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', marginBottom: '8px' }}>
                  {form.tasks.map(t => (
                    <div key={t.id} style={{ display: 'flex', gap: '8px', alignItems: 'center', padding: '5px 8px', background: 'rgba(15, 23, 42, 0.3)', borderRadius: '4px' }}>
                      <Circle size={9} color="#64748b" />
                      <span style={{ flex: 1, fontSize: '12px' }}>{t.name}</span>
                      <button onClick={() => removeTask(t.id)} style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer' }}><X size={11} /></button>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px' }}>
                  <input className="input-field" placeholder="添加任务，回车确认" value={newTask} onChange={(e) => setNewTask(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addTask()} />
                  <button className="btn-ghost" onClick={addTask}><Plus size={12} /></button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'extra' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <div>
                <label className="mono" style={labelStyle}>参考链接 / 文档 ({form.links.length})</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '8px' }}>
                  {form.links.map(l => (
                    <div key={l.id} style={{ display: 'flex', gap: '8px', alignItems: 'center', background: 'rgba(15, 23, 42, 0.5)', padding: '6px 10px', borderRadius: '4px' }}>
                      <ExternalLink size={11} color="#4dc4ff" />
                      <span style={{ flex: 1, fontSize: '12px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {l.title && <strong style={{ color: '#cbd5e1' }}>{l.title}: </strong>}
                        <span style={{ color: '#4dc4ff' }}>{l.url}</span>
                      </span>
                      <button onClick={() => removeLink(l.id)} style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer' }}><X size={12} /></button>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr auto', gap: '6px' }}>
                  <input className="input-field" placeholder="标题（可选）" value={newLink.title} onChange={(e) => setNewLink({ ...newLink, title: e.target.value })} />
                  <input className="input-field" placeholder="https://..." value={newLink.url} onChange={(e) => setNewLink({ ...newLink, url: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addLink()} />
                  <button className="btn-ghost" onClick={addLink}><Plus size={12} /></button>
                </div>
              </div>

              <div>
                <label className="mono" style={labelStyle}>备注</label>
                <textarea
                  className="input-field"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="随手记录的想法、注意事项、联系人..."
                  style={{ minHeight: '120px' }}
                />
              </div>
            </div>
          )}

          {activeTab === 'reminder' && (
            <div>
              <label className="mono" style={labelStyle}>自定义提醒时间</label>
              <p style={{ fontSize: '11px', color: '#94a3b8', marginBottom: '12px', lineHeight: 1.6 }}>
                选择在截止日期前多少天提醒你。打开页面时会自动检测，满足条件的项目会通过微信和浏览器通知推送。
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', marginBottom: '16px' }}>
                {[30, 14, 7, 3, 2, 1, 0].map(d => (
                  <button
                    key={d}
                    onClick={() => toggleReminderDay(d)}
                    style={{
                      padding: '12px 8px',
                      background: form.reminderDays.includes(d) ? 'rgba(255, 184, 77, 0.15)' : 'rgba(15, 23, 42, 0.5)',
                      border: `1px solid ${form.reminderDays.includes(d) ? '#ffb84d' : 'rgba(148, 163, 184, 0.15)'}`,
                      color: form.reminderDays.includes(d) ? '#ffb84d' : '#94a3b8',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      fontSize: '12px',
                      fontFamily: 'JetBrains Mono',
                      transition: 'all 0.15s'
                    }}
                  >
                    {d === 0 ? '当天' : `前 ${d} 天`}
                  </button>
                ))}
              </div>
              <div style={{ background: 'rgba(77, 196, 255, 0.05)', border: '1px solid rgba(77, 196, 255, 0.15)', borderRadius: '6px', padding: '12px' }}>
                <div className="mono" style={{ fontSize: '10px', color: '#4dc4ff', letterSpacing: '1px', marginBottom: '6px' }}>当前设置</div>
                <div style={{ fontSize: '12px', color: '#e2e8f0' }}>
                  {form.reminderDays.length === 0 ? '未设置提醒' : `将在截止前 ${form.reminderDays.filter(d => d > 0).join('、')} 天${form.reminderDays.includes(0) ? ' 以及当天' : ''}提醒`}
                </div>
              </div>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '22px', paddingTop: '18px', borderTop: '1px solid rgba(148, 163, 184, 0.1)' }}>
          <button className="btn-ghost" onClick={onClose}>取消</button>
          <button className="btn-primary" onClick={handleSubmit}>
            <CheckCircle2 size={14} /> {project ? '保存修改' : '创建项目'}
          </button>
        </div>
      </div>
    </div>
  );
}

const labelStyle = {
  display: 'block',
  fontSize: '10px',
  color: '#94a3b8',
  letterSpacing: '1.5px',
  textTransform: 'uppercase',
  marginBottom: '6px'
};
