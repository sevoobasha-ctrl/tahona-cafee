import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Ban,
  CheckCircle2,
  ClipboardList,
  Database,
  History,
  KeyRound,
  Laptop,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  ShieldCheck,
  Smartphone,
  Tablet,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import {
  ACCOUNT_STATUS_META,
  applyIncomingOperationToState,
  buildAllAllowedPermissions,
  buildDefaultTemplates,
  OP_TYPE_LABELS,
  PERMISSION_CATEGORIES,
  PERMISSION_DEFINITIONS,
  PERMISSION_LEVEL_META,
  SUPER_ADMIN_EMAIL,
} from '../core/rbacEngine';
import type {
  AccountStatus,
  CloudAuditLog,
  CloudSyncOperation,
  DeviceRecord,
  ManagerAccount,
  PermissionKey,
  PermissionLevel,
  PermissionMap,
  PermissionTemplate,
  QueuedSyncOperation,
} from '../core/rbacTypes';
import type { AppState } from '../core/types';
import {
  adminCreateManagerAccount,
  adminDeleteDevice,
  adminReviewSyncOperation,
  adminSavePermissionTemplate,
  adminSeedDefaultTemplates,
  adminUpdateDeviceStatus,
  adminUpdateManagerAccount,
  fetchAdminOverviewData,
} from '../services/cloudSyncService';
import { generateSafeId } from '../services/offlineDb';
import { Modal } from './Modal';

type AdminTab =
  | 'overview'
  | 'accounts'
  | 'permissions'
  | 'verification'
  | 'activity'
  | 'devices'
  | 'incoming'
  | 'sync'
  | 'audit'
  | 'settings';

const TAB_ITEMS: { id: AdminTab; label: string; Icon: React.ElementType }[] = [
  { id: 'overview', label: 'نظرة عامة', Icon: ShieldCheck },
  { id: 'accounts', label: 'إدارة الحسابات', Icon: Users },
  { id: 'permissions', label: 'الصلاحيات', Icon: KeyRound },
  { id: 'verification', label: 'توثيق الحسابات', Icon: UserCheck },
  { id: 'activity', label: 'نشاط المستخدمين', Icon: Activity },
  { id: 'devices', label: 'الأجهزة المرتبطة', Icon: Smartphone },
  { id: 'incoming', label: 'البيانات المستلمة', Icon: Database },
  { id: 'sync', label: 'مزامنة البيانات', Icon: RefreshCw },
  { id: 'audit', label: 'سجل التعديلات', Icon: History },
  { id: 'settings', label: 'إعدادات النظام', Icon: Settings2 },
];

const PERMISSION_LEVELS: PermissionLevel[] = [
  'denied',
  'view_only',
  'create',
  'edit',
  'approve',
  'allowed',
];

interface AdminDashboardViewProps {
  adminUid: string;
  adminName: string;
  state: AppState;
  localQueue: QueuedSyncOperation[];
  isOnline: boolean;
  onUpdateState: (next: AppState, message?: string) => void;
  onSyncNow: () => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export function AdminDashboardView({
  adminUid,
  adminName,
  state,
  localQueue,
  isOnline,
  onUpdateState,
  onSyncNow,
  onSuccess,
  onError,
}: AdminDashboardViewProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [accounts, setAccounts] = useState<ManagerAccount[]>([]);
  const [templates, setTemplates] = useState<PermissionTemplate[]>(() => buildDefaultTemplates());
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [syncOps, setSyncOps] = useState<CloudSyncOperation[]>([]);
  const [auditLogs, setAuditLogs] = useState<CloudAuditLog[]>([]);

  // New Account Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newBranch, setNewBranch] = useState('الفرع الرئيسي');
  const [newJobTitle, setNewJobTitle] = useState('مدير فرع');
  const [newStatus, setNewStatus] = useState<AccountStatus>('verified');
  const [newMaxDevices, setNewMaxDevices] = useState(2);
  const [newAllowedDevices, setNewAllowedDevices] = useState('');
  const [newInviteCode, setNewInviteCode] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [newTemplateId, setNewTemplateId] = useState('tpl_branch_manager');

  // Permissions editor
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [editingPerms, setEditingPerms] = useState<PermissionMap>(() => buildAllAllowedPermissions());
  const [selectedTplId, setSelectedTplId] = useState<string>('');
  const [editingTplPerms, setEditingTplPerms] = useState<PermissionMap>(() => buildAllAllowedPermissions());
  const [editingTplName, setEditingTplName] = useState('');

  // Confirm delete device modal
  const [confirmDevice, setConfirmDevice] = useState<DeviceRecord | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAdminOverviewData();
      setAccounts(data.accounts);
      setTemplates(data.templates);
      setDevices(data.devices);
      setSyncOps(data.syncOps);
      setAuditLogs(data.auditLogs);
      if (data.accounts.length > 0 && !selectedAccountId) {
        setSelectedAccountId(data.accounts[0].accountId);
        setEditingPerms({ ...data.accounts[0].permissions });
      }
      if (data.templates.length > 0 && !selectedTplId) {
        setSelectedTplId(data.templates[0].templateId);
        setEditingTplName(data.templates[0].name);
        setEditingTplPerms({ ...data.templates[0].permissions });
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'معرفناش نحمل بيانات الإدارة دلوقتي.');
    } finally {
      setLoading(false);
    }
  }, [onError, selectedAccountId, selectedTplId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const kpis = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    const active = accounts.filter((a) => a.status === 'verified').length;
    const suspended = accounts.filter((a) => a.status === 'suspended').length;
    const pendingVerify = accounts.filter((a) => a.status === 'pending' || a.status === 'new').length;
    const todayOps = syncOps.filter((o) => (o.occurredAt || o.syncedAt).slice(0, 10) === todayKey).length;
    const syncedOps = syncOps.filter((o) => o.syncStatus === 'synced' || o.syncStatus === 'approved').length;
    const conflicts = syncOps.filter((o) => o.syncStatus === 'conflict').length;
    const pendingLocal = localQueue.filter((q) => q.syncStatus === 'pending' || q.syncStatus === 'failed').length;
    return {
      totalAccounts: accounts.length,
      active,
      suspended,
      pendingVerify,
      linkedDevices: devices.length,
      todayOps,
      syncedOps,
      pendingOps: pendingLocal + conflicts,
      conflicts,
    };
  }, [accounts, devices, localQueue, syncOps]);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newUsername.trim() || !newEmail.trim()) {
      onError('لازم تكتب الاسم واسم المستخدم والإيميل.');
      return;
    }
    const tpl = templates.find((t) => t.templateId === newTemplateId) || templates[0];
    setSaving(true);
    try {
      const created = await adminCreateManagerAccount(adminUid, adminName, {
        displayName: newName,
        username: newUsername,
        email: newEmail,
        phone: newPhone || undefined,
        branch: newBranch,
        jobTitle: newJobTitle,
        status: newStatus,
        templateId: tpl?.templateId,
        permissions: tpl ? { ...tpl.permissions } : buildAllAllowedPermissions(),
        maxDevices: newMaxDevices,
        allowedDeviceIds: newAllowedDevices
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        inviteCode: newInviteCode || undefined,
        notes: newNotes || undefined,
      });
      setAccounts((prev) => [created, ...prev]);
      setSelectedAccountId(created.accountId);
      setEditingPerms({ ...created.permissions });
      setAddModalOpen(false);
      setNewName('');
      setNewUsername('');
      setNewEmail('');
      setNewPhone('');
      setNewAllowedDevices('');
      setNewInviteCode('');
      setNewNotes('');
      onSuccess(`تم إنشاء حساب «${created.displayName}» بنجاح.`);
    } catch {
      onError('محصلش حفظ الحساب — تأكد من الاتصال وصحة الإيميل.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (account: ManagerAccount, status: AccountStatus) => {
    setSaving(true);
    try {
      const label = ACCOUNT_STATUS_META[status].label;
      const updated = await adminUpdateManagerAccount(
        adminUid,
        adminName,
        account,
        { status },
        `تغيير حالة حساب ${account.displayName} إلى ${label}`
      );
      setAccounts((prev) => prev.map((a) => (a.accountId === updated.accountId ? updated : a)));
      onSuccess(`حالة «${account.displayName}» بقت: ${label}.`);
    } catch {
      onError('فشل تحديث حالة الحساب.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAccountPermissions = async () => {
    const acc = accounts.find((a) => a.accountId === selectedAccountId);
    if (!acc) return;
    setSaving(true);
    try {
      const updated = await adminUpdateManagerAccount(
        adminUid,
        adminName,
        acc,
        { permissions: editingPerms },
        `تحديث صلاحيات الحساب: ${acc.displayName}`
      );
      setAccounts((prev) => prev.map((a) => (a.accountId === updated.accountId ? updated : a)));
      onSuccess(`اتحفظت صلاحيات «${acc.displayName}» واتفعلت على السحابة فورًا.`);
    } catch {
      onError('معرفناش نحفظ الصلاحيات دلوقتي.');
    } finally {
      setSaving(false);
    }
  };

  const handleApplyTemplateToAccount = (tplId: string) => {
    const tpl = templates.find((t) => t.templateId === tplId);
    if (!tpl) return;
    setEditingPerms({ ...tpl.permissions });
    onSuccess(`تم تطبيق قالب «${tpl.name}» — اضغط حفظ الصلاحيات للتأكيد.`);
  };

  const handleSaveTemplate = async () => {
    const existing = templates.find((t) => t.templateId === selectedTplId);
    if (!existing) return;
    setSaving(true);
    try {
      const nextTpl: PermissionTemplate = {
        ...existing,
        name: editingTplName.trim() || existing.name,
        permissions: editingTplPerms,
        updatedByUid: adminUid,
        updatedAt: new Date().toISOString(),
      };
      await adminSavePermissionTemplate(adminUid, adminName, nextTpl, false);
      setTemplates((prev) => prev.map((t) => (t.templateId === nextTpl.templateId ? nextTpl : t)));
      onSuccess(`اتحفظ قالب «${nextTpl.name}».`);
    } catch {
      onError('فشل حفظ القالب — تأكد إن القوالب الأساسية مرفوعة الأول.');
    } finally {
      setSaving(false);
    }
  };

  const handleSeedTemplates = async () => {
    setSaving(true);
    try {
      const seeded = await adminSeedDefaultTemplates(adminUid);
      setTemplates(seeded);
      setSelectedTplId(seeded[0].templateId);
      setEditingTplName(seeded[0].name);
      setEditingTplPerms({ ...seeded[0].permissions });
      onSuccess('تم حفظ القوالب الأساسية الأربعة على السحابة.');
    } catch {
      onError('معرفناش نرفع القوالب الأساسية.');
    } finally {
      setSaving(false);
    }
  };

  const handleApplyAllIncomingToState = () => {
    let next = state;
    let appliedCount = 0;
    const eligible = [...syncOps]
      .filter((o) => o.syncStatus === 'synced' || o.syncStatus === 'approved')
      .reverse();
    for (const op of eligible) {
      const res = applyIncomingOperationToState(next, op);
      if (res.applied) {
        next = res.nextState;
        appliedCount += 1;
      }
    }
    if (appliedCount > 0) {
      onUpdateState(next, `تم دمج ${appliedCount} عملية مستلمة جوه أقسام الكافية بنجاح.`);
    } else {
      onSuccess('كل العمليات المستلمة متطبّقة بالفعل — مفيش تكرار.');
    }
  };

  const handleApplySingleOp = (op: CloudSyncOperation) => {
    const res = applyIncomingOperationToState(state, op);
    if (res.applied) {
      onUpdateState(res.nextState, `تم تطبيق العملية (${OP_TYPE_LABELS[op.opType]}) جوه النظام.`);
    } else {
      onSuccess('العملية دي متطبّقة قبل كده أو الصنف غير موجود.');
    }
  };

  const handleReviewOp = async (op: CloudSyncOperation, decision: 'approved' | 'rejected') => {
    setSaving(true);
    try {
      await adminReviewSyncOperation(adminUid, adminName, op, decision);
      setSyncOps((prev) =>
        prev.map((o) =>
          o.opId === op.opId
            ? { ...o, syncStatus: decision, reviewedBy: adminName, reviewedAt: new Date().toISOString() }
            : o
        )
      );
      if (decision === 'approved') {
        handleApplySingleOp(op);
      } else {
        onSuccess('تم رفض العملية وتوثيقها في سجل التعديلات.');
      }
    } catch {
      onError('فشل تحديث حالة العملية.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeviceStatus = async (dev: DeviceRecord, status: 'active' | 'blocked' | 'revoked') => {
    setSaving(true);
    try {
      await adminUpdateDeviceStatus(adminUid, adminName, dev, status);
      setDevices((prev) => prev.map((d) => (d.deviceId === dev.deviceId ? { ...d, status } : d)));
      onSuccess(`تم تحديث حالة الجهاز «${dev.deviceName}».`);
    } catch {
      onError('معرفناش نحدّث حالة الجهاز.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDevice = async (dev: DeviceRecord) => {
    setSaving(true);
    try {
      await adminDeleteDevice(adminUid, adminName, dev);
      setDevices((prev) => prev.filter((d) => d.deviceId !== dev.deviceId));
      setConfirmDevice(null);
      onSuccess(`تم فك ربط الجهاز «${dev.deviceName}».`);
    } catch {
      onError('فشل حذف الجهاز.');
    } finally {
      setSaving(false);
    }
  };

  const pendingAccounts = accounts.filter((a) => a.status === 'new' || a.status === 'pending');

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F5C76A]/35 bg-gradient-to-l from-[#2A180F] via-[#1A100B] to-[#120B08] p-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#F5C76A]" />
            <h1 className="font-display text-lg font-extrabold text-[#F5EFE5]">
              إدارة النظام
            </h1>
            <span className="rounded-md border border-[#F5C76A]/50 bg-[#D6AD55]/20 px-2 py-0.5 text-[10px] font-extrabold text-[#F5C76A]">
              SUPER ADMIN
            </span>
          </div>
          <p className="text-xs text-[#CBBBA6]">
            تحكم مركزي كامل في حسابات المديرين، الصلاحيات، الأجهزة، والمزامنة السحابية.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading || !isOnline}
            className="btn-secondary px-3 py-2 text-xs flex items-center gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="btn-primary px-3.5 py-2 text-xs font-extrabold flex items-center gap-1.5"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>+ إضافة حساب جديد</span>
          </button>
        </div>
      </div>

      {/* Horizontal Scrollable Tab Bar */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {TAB_ITEMS.map(({ id, label, Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`shrink-0 flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-all ${
                active
                  ? 'border-[#F5C76A]/70 bg-gradient-to-l from-[#D6AD55] to-[#B88935] text-[#0B0B0B]'
                  : 'border-[#D6AD55]/20 bg-[#17100C] text-[#DECFC0] hover:border-[#F5C76A]/45'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
              {id === 'verification' && pendingAccounts.length > 0 ? (
                <span className="rounded-full bg-rose-600 px-1.5 text-[10px] text-white font-mono">
                  {pendingAccounts.length}
                </span>
              ) : null}
              {id === 'incoming' && kpis.conflicts > 0 ? (
                <span className="rounded-full bg-amber-500 px-1.5 text-[10px] text-black font-mono">
                  {kpis.conflicts}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW (9 KPIs) */}
      {tab === 'overview' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {[
              { label: 'إجمالي الحسابات', val: kpis.totalAccounts, tone: 'text-[#F5C76A]' },
              { label: 'حسابات نشطة', val: kpis.active, tone: 'text-emerald-300' },
              { label: 'حسابات موقوفة', val: kpis.suspended, tone: 'text-orange-300' },
              { label: 'مستنية التوثيق', val: kpis.pendingVerify, tone: 'text-amber-300' },
              { label: 'الأجهزة المرتبطة', val: kpis.linkedDevices, tone: 'text-sky-300' },
              { label: 'عمليات النهارده', val: kpis.todayOps, tone: 'text-[#F5EFE5]' },
              { label: 'العمليات المتزامنة', val: kpis.syncedOps, tone: 'text-emerald-300' },
              { label: 'معلقة / تعارض', val: kpis.pendingOps, tone: kpis.pendingOps > 0 ? 'text-rose-300' : 'text-emerald-300' },
            ].map((k) => (
              <div
                key={k.label}
                className="rounded-2xl border border-[#D6AD55]/22 bg-[#160F0B] p-3.5"
              >
                <p className="text-[11px] text-[#B8A692]">{k.label}</p>
                <p className={`mt-1 font-mono text-2xl font-extrabold tabular-nums ${k.tone}`}>
                  {k.val}
                </p>
              </div>
            ))}
          </div>

          {/* Last seen per device */}
          <div className="rounded-2xl border border-[#D6AD55]/22 bg-[#160F0B] p-4 space-y-2.5">
            <h2 className="text-sm font-extrabold text-[#F5C76A]">آخر ظهور لكل جهاز</h2>
            {devices.length === 0 ? (
              <p className="text-xs text-[#A89682]">لسه مفيش أجهزة متسجلة على السحابة.</p>
            ) : (
              <div className="space-y-2">
                {devices.slice(0, 6).map((d) => (
                  <div
                    key={d.deviceId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D6AD55]/14 bg-[#110B08] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      {d.deviceType === 'mobile' ? (
                        <Smartphone className="h-4 w-4 text-[#F5C76A]" />
                      ) : d.deviceType === 'tablet' ? (
                        <Tablet className="h-4 w-4 text-[#F5C76A]" />
                      ) : (
                        <Laptop className="h-4 w-4 text-[#F5C76A]" />
                      )}
                      <div>
                        <p className="font-bold text-[#F5EFE5]">{d.deviceName}</p>
                        <p className="text-[10px] text-[#A89682]">{d.userName}</p>
                      </div>
                    </div>
                    <div className="text-left font-mono text-[10px] text-[#CBBBA6]">
                      <p>آخر ظهور: {d.lastOnlineAt ? new Date(d.lastOnlineAt).toLocaleString('ar-EG') : '—'}</p>
                      <p className="text-[#F5C76A]">معلق: {d.pendingCount}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* TAB 2: ACCOUNTS */}
      {tab === 'accounts' ? (
        <div className="space-y-3">
          {accounts.length === 0 ? (
            <div className="rounded-2xl border border-[#D6AD55]/22 bg-[#160F0B] p-8 text-center space-y-3">
              <Users className="h-8 w-8 mx-auto text-[#F5C76A]/70" />
              <p className="text-sm font-bold text-[#F5EFE5]">لسه مفيش حسابات مديرين مضافة</p>
              <button
                type="button"
                onClick={() => setAddModalOpen(true)}
                className="btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>+ إضافة حساب جديد</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {accounts.map((acc) => {
                const st = ACCOUNT_STATUS_META[acc.status];
                return (
                  <div
                    key={acc.accountId}
                    className="rounded-2xl border border-[#D6AD55]/22 bg-[#160F0B] p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-[#F5EFE5] truncate">{acc.displayName}</p>
                        <p className="text-[11px] text-[#B8A692] truncate">
                          {acc.jobTitle} · {acc.branch}
                        </p>
                        <p className="text-[11px] font-mono text-[#D6AD55] truncate">{acc.email}</p>
                      </div>
                      <span className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-bold ${st.badgeClass}`}>
                        {st.label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#A89682]">
                      <span>المستخدم: <strong className="text-[#F5EFE5]">{acc.username}</strong></span>
                      <span>· أقصى أجهزة: <strong className="text-[#F5C76A] font-mono">{acc.maxDevices}</strong></span>
                      {acc.inviteCode ? (
                        <span>· كود: <strong className="font-mono text-[#F5EFE5]">{acc.inviteCode}</strong></span>
                      ) : null}
                      {acc.linkedUid ? (
                        <span className="text-emerald-300">· مربوط بجوجل</span>
                      ) : (
                        <span className="text-amber-300">· لسه مادخلش</span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#D6AD55]/14">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedAccountId(acc.accountId);
                          setEditingPerms({ ...acc.permissions });
                          setTab('permissions');
                        }}
                        className="btn-secondary px-2.5 py-1.5 text-[11px]"
                      >
                        الصلاحيات
                      </button>
                      {acc.status !== 'verified' ? (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleStatusChange(acc, 'verified')}
                          className="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-200"
                        >
                          تفعيل وتوثيق
                        </button>
                      ) : null}
                      {acc.status === 'verified' ? (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleStatusChange(acc, 'suspended')}
                          className="rounded-lg border border-orange-400/40 bg-orange-500/15 px-2.5 py-1.5 text-[11px] font-bold text-orange-200"
                        >
                          إيقاف مؤقت
                        </button>
                      ) : null}
                      {acc.status !== 'cancelled' ? (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleStatusChange(acc, 'cancelled')}
                          className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-bold text-rose-200"
                        >
                          إلغاء الحساب
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* TAB 3: PERMISSIONS MATRIX (32 × 6 × 6) + TEMPLATES */}
      {tab === 'permissions' ? (
        <div className="space-y-4">
          {/* Account selector & templates */}
          <div className="rounded-2xl border border-[#D6AD55]/24 bg-[#160F0B] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-[#F5C76A]">تخصيص صلاحيات مدير (32 صلاحية)</h2>
              <button
                type="button"
                disabled={saving || !selectedAccountId}
                onClick={() => void handleSaveAccountPermissions()}
                className="btn-primary px-3.5 py-2 text-xs flex items-center gap-1.5"
              >
                <Save className="h-3.5 w-3.5" />
                <span>حفظ الصلاحيات</span>
              </button>
            </div>

            {accounts.length === 0 ? (
              <p className="text-xs text-[#B8A692]">ضيف حساب مدير الأول عشان تخصص صلاحياته.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#B8A692]">اختار الحساب</span>
                  <select
                    value={selectedAccountId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedAccountId(nextId);
                      const found = accounts.find((a) => a.accountId === nextId);
                      if (found) setEditingPerms({ ...found.permissions });
                    }}
                    className="input-field w-full text-xs"
                  >
                    {accounts.map((a) => (
                      <option key={a.accountId} value={a.accountId}>
                        {a.displayName} — {a.branch}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] text-[#B8A692]">طبّق قالب جاهز</span>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) handleApplyTemplateToAccount(e.target.value);
                    }}
                    className="input-field w-full text-xs"
                  >
                    <option value="">اختار قالب صلاحيات...</option>
                    {templates.map((t) => (
                      <option key={t.templateId} value={t.templateId}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            {selectedAccountId ? (
              <div className="space-y-4 pt-2">
                {PERMISSION_CATEGORIES.map((cat) => {
                  const defs = PERMISSION_DEFINITIONS.filter((d) => d.category === cat.id);
                  return (
                    <div key={cat.id} className="space-y-2">
                      <h3 className="text-xs font-extrabold text-[#F5EFE5] border-b border-[#D6AD55]/18 pb-1">
                        {cat.label}
                      </h3>
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
                        {defs.map((def) => {
                          const current = editingPerms[def.key] || 'denied';
                          return (
                            <div
                              key={def.key}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D6AD55]/14 bg-[#110B08] p-2.5"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold text-[#F5EFE5]">{def.label}</p>
                                <p className="text-[10px] text-[#A89682]">{def.description}</p>
                              </div>
                              <select
                                aria-label={def.label}
                                value={current}
                                onChange={(e) =>
                                  setEditingPerms((prev) => ({
                                    ...prev,
                                    [def.key as PermissionKey]: e.target.value as PermissionLevel,
                                  }))
                                }
                                className={`rounded-lg border px-2 py-1 text-[11px] font-bold bg-[#1A120D] ${
                                  PERMISSION_LEVEL_META[current].cls
                                }`}
                              >
                                {PERMISSION_LEVELS.map((lvl) => (
                                  <option key={lvl} value={lvl} className="bg-[#1A120D] text-[#F5EFE5]">
                                    {PERMISSION_LEVEL_META[lvl].label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>

          {/* Reusable Templates Editor */}
          <div className="rounded-2xl border border-[#D6AD55]/24 bg-[#160F0B] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-[#F5C76A]">قوالب الصلاحيات الجاهزة</h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSeedTemplates()}
                  className="btn-secondary px-3 py-1.5 text-[11px]"
                >
                  حفظ القوالب الـ4 للسحابة
                </button>
                <button
                  type="button"
                  disabled={saving || !selectedTplId}
                  onClick={() => void handleSaveTemplate()}
                  className="btn-primary px-3 py-1.5 text-[11px]"
                >
                  تحديث القالب
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={selectedTplId}
                onChange={(e) => {
                  const found = templates.find((t) => t.templateId === e.target.value);
                  if (found) {
                    setSelectedTplId(found.templateId);
                    setEditingTplName(found.name);
                    setEditingTplPerms({ ...found.permissions });
                  }
                }}
                className="input-field text-xs"
              >
                {templates.map((t) => (
                  <option key={t.templateId} value={t.templateId}>
                    {t.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={editingTplName}
                onChange={(e) => setEditingTplName(e.target.value)}
                placeholder="اسم القالب"
                className="input-field text-xs"
              />
            </div>
            <p className="text-[10px] text-[#A89682]">
              القوالب الجاهزة: مدير فرع، مشرف، كاشير، مسؤول مخزن — بتستخدمها وإنت بتضيف أي حساب جديد أو بتعدل صلاحياته بسرعة.
            </p>
          </div>
        </div>
      ) : null}

      {/* TAB 4: VERIFICATION */}
      {tab === 'verification' ? (
        <div className="space-y-3">
          {pendingAccounts.length === 0 ? (
            <div className="rounded-2xl border border-emerald-400/25 bg-[#0E2218]/60 p-6 text-center text-xs text-emerald-200">
              مفيش حسابات مستنية التوثيق دلوقتي — كل الحسابات متراجعة.
            </div>
          ) : (
            pendingAccounts.map((acc) => (
              <div
                key={acc.accountId}
                className="rounded-2xl border border-amber-400/35 bg-[#1B140C] p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <p className="font-bold text-sm text-[#F5EFE5]">{acc.displayName}</p>
                  <p className="text-xs text-[#CBBBA6]">{acc.email} · {acc.branch} · {acc.jobTitle}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleStatusChange(acc, 'verified')}
                    className="btn-primary px-3 py-1.5 text-xs flex items-center gap-1"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    اعتماد وتوثيق
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleStatusChange(acc, 'cancelled')}
                    className="btn-danger px-3 py-1.5 text-xs flex items-center gap-1"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    رفض
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : null}

      {/* TAB 5: USER ACTIVITY */}
      {tab === 'activity' ? (
        <div className="space-y-2.5">
          {accounts.map((acc) => {
            const opsByUser = syncOps.filter((o) => o.accountId === acc.accountId || (acc.linkedUid && o.actorUid === acc.linkedUid));
            const lastOp = opsByUser[0];
            return (
              <div
                key={acc.accountId}
                className="rounded-2xl border border-[#D6AD55]/20 bg-[#160F0B] p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <p className="font-bold text-[#F5EFE5]">{acc.displayName} ({acc.branch})</p>
                  <p className="text-[11px] text-[#B8A692]">
                    آخر عملية: {lastOp ? `${OP_TYPE_LABELS[lastOp.opType]} — ${lastOp.summary}` : 'لسه مفيش عمليات'}
                  </p>
                </div>
                <div className="text-left font-mono text-[11px]">
                  <p className="text-[#F5C76A] font-bold">{opsByUser.length} عملية</p>
                  <p className="text-[10px] text-[#A89682]">
                    {lastOp ? new Date(lastOp.syncedAt).toLocaleString('ar-EG') : '—'}
                  </p>
                </div>
              </div>
            );
          })}
          {accounts.length === 0 ? (
            <p className="text-xs text-[#A89682] p-4">لسه مفيش نشاط مسجل.</p>
          ) : null}
        </div>
      ) : null}

      {/* TAB 6: DEVICES */}
      {tab === 'devices' ? (
        <div className="space-y-3">
          {devices.length === 0 ? (
            <div className="rounded-2xl border border-[#D6AD55]/22 bg-[#160F0B] p-6 text-center text-xs text-[#B8A692]">
              لسه مفيش أجهزة مرتبطة. أول ما مدير يسجّل دخول، جهازه هيظهر هنا تلقائي.
            </div>
          ) : (
            devices.map((dev) => (
              <div
                key={dev.deviceId}
                className="rounded-2xl border border-[#D6AD55]/22 bg-[#160F0B] p-4 flex flex-wrap items-start justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-[#F5EFE5]">{dev.deviceName}</span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                        dev.status === 'active'
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : dev.status === 'blocked'
                            ? 'bg-orange-500/20 text-orange-200'
                            : 'bg-rose-500/20 text-rose-200'
                      }`}
                    >
                      {dev.status === 'active' ? 'شغّال' : dev.status === 'blocked' ? 'محظور' : 'ملغي'}
                    </span>
                  </div>
                  <p className="text-[#CBBBA6]">
                    المستخدم: <strong>{dev.userName}</strong> · الإصدار: <span className="font-mono">{dev.appVersion}</span>
                  </p>
                  <p className="text-[10px] text-[#A89682] font-mono">
                    آخر ظهور: {dev.lastOnlineAt ? new Date(dev.lastOnlineAt).toLocaleString('ar-EG') : '—'} ·
                    آخر مزامنة: {dev.lastSyncAt ? new Date(dev.lastSyncAt).toLocaleString('ar-EG') : '—'} ·
                    معلق: {dev.pendingCount}
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {dev.status === 'active' ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleDeviceStatus(dev, 'blocked')}
                      className="rounded-lg border border-orange-400/40 bg-orange-500/15 px-2.5 py-1.5 text-[11px] font-bold text-orange-200 flex items-center gap-1"
                    >
                      <Ban className="h-3 w-3" />
                      حظر
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleDeviceStatus(dev, 'active')}
                      className="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-200"
                    >
                      فك الحظر
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setConfirmDevice(dev)}
                    className="btn-danger px-2.5 py-1.5 text-[11px]"
                  >
                    فك ربط
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : null}

      {/* TAB 7: INCOMING DATA */}
      {tab === 'incoming' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#D6AD55]/24 bg-[#160F0B] p-3.5">
            <div>
              <h2 className="text-sm font-extrabold text-[#F5C76A]">البيانات المستلمة من أجهزة المديرين</h2>
              <p className="text-[11px] text-[#B8A692]">
                بتتدمج تلقائيًا جوه فواتير المنفذ والحركات والمبيعات بدون أي تكرار.
              </p>
            </div>
            <button
              type="button"
              onClick={handleApplyAllIncomingToState}
              className="btn-primary px-3.5 py-2 text-xs font-extrabold"
            >
              دمج الكل في بيانات الكافية
            </button>
          </div>

          {syncOps.length === 0 ? (
            <div className="rounded-2xl border border-[#D6AD55]/20 bg-[#160F0B] p-6 text-center text-xs text-[#B8A692]">
              مفيش عمليات مستلمة من السحابة لسه.
            </div>
          ) : (
            <div className="space-y-2.5">
              {syncOps.map((op) => (
                <div
                  key={op.opId}
                  className={`rounded-2xl border p-3.5 text-xs space-y-2 ${
                    op.syncStatus === 'conflict'
                      ? 'border-amber-400/55 bg-[#2A1D0D]'
                      : op.syncStatus === 'rejected'
                        ? 'border-rose-500/40 bg-[#241013]'
                        : 'border-[#D6AD55]/20 bg-[#160F0B]'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#F5EFE5]">
                        {OP_TYPE_LABELS[op.opType]} — {op.summary}
                      </p>
                      <p className="text-[10px] text-[#B8A692]">
                        بواسطة: <strong className="text-[#F5C76A]">{op.actorName}</strong> · الفرع: {op.branch} · الجهاز:{' '}
                        <span className="font-mono">{op.deviceId.slice(0, 12)}</span>
                      </p>
                      <p className="text-[10px] font-mono text-[#9E8E7C]">
                        وقت العملية: {new Date(op.occurredAt || op.syncedAt).toLocaleString('ar-EG')} ·
                        وقت المزامنة: {new Date(op.syncedAt).toLocaleString('ar-EG')} ·
                        rev {op.revision}
                      </p>
                    </div>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                        op.syncStatus === 'conflict'
                          ? 'bg-amber-500/25 text-amber-200'
                          : op.syncStatus === 'approved'
                            ? 'bg-emerald-500/25 text-emerald-200'
                            : op.syncStatus === 'rejected'
                              ? 'bg-rose-500/25 text-rose-200'
                              : 'bg-sky-500/20 text-sky-200'
                      }`}
                    >
                      {op.syncStatus === 'conflict'
                        ? 'تعارض محتاج مراجعة'
                        : op.syncStatus === 'approved'
                          ? 'معتمد'
                          : op.syncStatus === 'rejected'
                            ? 'مرفوض'
                            : 'متزامن'}
                    </span>
                  </div>

                  {op.conflictReason ? (
                    <p className="rounded-lg bg-amber-950/50 border border-amber-400/30 p-2 text-[11px] text-amber-200">
                      {op.conflictReason}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {op.syncStatus === 'conflict' ? (
                      <>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleReviewOp(op, 'approved')}
                          className="btn-primary px-2.5 py-1.5 text-[11px]"
                        >
                          اعتماد ودمج
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleReviewOp(op, 'rejected')}
                          className="btn-danger px-2.5 py-1.5 text-[11px]"
                        >
                          رفض العملية
                        </button>
                      </>
                    ) : op.syncStatus !== 'rejected' ? (
                      <button
                        type="button"
                        onClick={() => handleApplySingleOp(op)}
                        className="btn-secondary px-2.5 py-1.5 text-[11px]"
                      >
                        تطبيق في بيانات الكافية
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* TAB 8: SYNC MONITOR */}
      {tab === 'sync' ? (
        <div className="rounded-2xl border border-[#D6AD55]/24 bg-[#160F0B] p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-[#F5C76A]">مراقبة المزامنة والطابور</h2>
              <p className="text-[11px] text-[#B8A692]">
                إجمالي العمليات في طابور الجهاز ده: {localQueue.length} · في السحابة: {syncOps.length}
              </p>
            </div>
            <button
              type="button"
              disabled={!isOnline}
              onClick={onSyncNow}
              className="btn-primary px-3.5 py-2 text-xs flex items-center gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              مزامنة دلوقتي
            </button>
          </div>
          <p className="text-[11px] text-[#D7C6B3] leading-relaxed rounded-xl border border-[#D6AD55]/18 bg-[#120C09] p-3">
            نظام المزامنة بيستخدم UUID فريد لكل عملية عشان ميحصلش تكرار حتى لو الإنترنت قطع ورجع كذا مرة. البيانات المحلية محفوظة في IndexedDB وبتترفع تلقائي عند عودة النت أو فتح التطبيق.
          </p>
        </div>
      ) : null}

      {/* TAB 9: AUDIT LOG */}
      {tab === 'audit' ? (
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs text-[#F5C76A] font-bold">
            <ClipboardList className="h-4 w-4" />
            <span>سجل التعديلات المحمي (إضافة فقط — لا يُحذف ولا يُعدَّل)</span>
          </div>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-[#A89682] p-4 rounded-2xl border border-[#D6AD55]/20 bg-[#160F0B]">
              لسه مفيش سجلات في السحابة.
            </p>
          ) : (
            auditLogs.map((l) => (
              <div
                key={l.logId}
                className="rounded-xl border border-[#D6AD55]/16 bg-[#150E0A] p-3 text-xs flex flex-wrap items-start justify-between gap-2"
              >
                <div>
                  <p className="font-bold text-[#F5EFE5]">{l.summary}</p>
                  <p className="text-[10px] text-[#B8A692]">
                    بواسطة: {l.actorName} · الإجراء: <span className="font-mono">{l.action}</span>
                  </p>
                  {l.oldValue || l.newValue ? (
                    <p className="text-[10px] text-[#CBBBA6] mt-0.5">
                      {l.oldValue ? `قبل: ${l.oldValue} ` : ''}
                      {l.newValue ? `← بعد: ${l.newValue}` : ''}
                    </p>
                  ) : null}
                </div>
                <span className="font-mono text-[10px] text-[#9E8E7C]">
                  {new Date(l.createdAt).toLocaleString('ar-EG')}
                </span>
              </div>
            ))
          )}
        </div>
      ) : null}

      {/* TAB 10: SETTINGS */}
      {tab === 'settings' ? (
        <div className="rounded-2xl border border-[#D6AD55]/24 bg-[#160F0B] p-4 space-y-3 text-xs leading-relaxed text-[#D7C6B3]">
          <h2 className="text-sm font-extrabold text-[#F5C76A]">إعدادات الأمان والنظام المركزي</h2>
          <div className="rounded-xl border border-emerald-400/30 bg-[#0E2218] p-3 text-emerald-100 space-y-1">
            <p className="font-bold">الحساب الرئيسي (SUPER ADMIN)</p>
            <p className="font-mono text-[11px]">{SUPER_ADMIN_EMAIL}</p>
            <p className="text-[11px] opacity-85">محمي بقواعد Firestore Security Rules بالتحقق من البريد الموثّق (email_verified).</p>
          </div>
          <div className="rounded-xl border border-[#D6AD55]/20 bg-[#120C09] p-3 space-y-1">
            <p className="font-bold text-[#F5EFE5]">عايز تفعّل دخول بالإيميل وكلمة سر كمان؟</p>
            <p className="text-[11px] text-[#CBBBA6]">
              الدخول الحالي بيشتغل رسميًا بـ Google Sign-In بدون تخزين أي كلمات سر في الكود. لو حابب تضيف دخول Email/Password للموظفين، ادخل Firebase Console ← Authentication ← Sign-in method ← فعّل Email/Password.
            </p>
          </div>
        </div>
      ) : null}

      {/* ADD ACCOUNT MODAL */}
      <Modal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="+ إضافة حساب مدير جديد"
      >
        <form onSubmit={handleCreateAccount} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="text-[11px] text-[#B8A692]">الاسم بالكامل *</span>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="مثال: أحمد محمود"
                className="input-field w-full"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[#B8A692]">اسم المستخدم (Username) *</span>
              <input
                type="text"
                required
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="ahmed_branch1"
                className="input-field w-full"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-[11px] text-[#B8A692]">إيميل Google اللي هيدخل بيه *</span>
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="manager@gmail.com"
                className="input-field w-full font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[#B8A692]">رقم الموبايل (اختياري)</span>
              <input
                type="tel"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="010..."
                className="input-field w-full font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[#B8A692]">كود دعوة / دخول (اختياري)</span>
              <div className="flex gap-1">
                <input
                  type="text"
                  value={newInviteCode}
                  onChange={(e) => setNewInviteCode(e.target.value)}
                  placeholder="CAFE-2026"
                  className="input-field w-full font-mono"
                />
                <button
                  type="button"
                  onClick={() => setNewInviteCode(generateSafeId('CF').slice(0, 10).toUpperCase())}
                  className="btn-secondary px-2 text-[10px] shrink-0"
                >
                  توليد
                </button>
              </div>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[#B8A692]">الفرع</span>
              <input
                type="text"
                value={newBranch}
                onChange={(e) => setNewBranch(e.target.value)}
                className="input-field w-full"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[#B8A692]">المسمى الوظيفي</span>
              <input
                type="text"
                value={newJobTitle}
                onChange={(e) => setNewJobTitle(e.target.value)}
                className="input-field w-full"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[#B8A692]">حالة الحساب</span>
              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as AccountStatus)}
                className="input-field w-full"
              >
                <option value="verified">موثق وشغّال</option>
                <option value="pending">مستني الاعتماد</option>
                <option value="new">جديد</option>
                <option value="suspended">موقوف</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[#B8A692]">أقصى عدد أجهزة</span>
              <input
                type="number"
                min={1}
                max={20}
                value={newMaxDevices}
                onChange={(e) => setNewMaxDevices(Number(e.target.value) || 1)}
                className="input-field w-full font-mono"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-[11px] text-[#B8A692]">قالب الصلاحيات</span>
              <select
                value={newTemplateId}
                onChange={(e) => setNewTemplateId(e.target.value)}
                className="input-field w-full"
              >
                {templates.map((t) => (
                  <option key={t.templateId} value={t.templateId}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-[11px] text-[#B8A692]">الأجهزة المسموحة (IDs مفصولة بفاصلة، اختياري)</span>
              <input
                type="text"
                value={newAllowedDevices}
                onChange={(e) => setNewAllowedDevices(e.target.value)}
                placeholder="اتركها فاضية للسماح بأي جهاز لحد الحد الأقصى"
                className="input-field w-full font-mono"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-[11px] text-[#B8A692]">ملاحظات الأدمن</span>
              <textarea
                rows={2}
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="أي ملاحظات خاصة بالحساب..."
                className="input-field w-full"
              />
            </label>
          </div>
          <div className="flex gap-2 pt-2">
            <button type="submit" disabled={saving} className="btn-primary flex-1 py-2.5 font-extrabold">
              {saving ? 'جاري الحفظ...' : 'حفظ الحساب وتفعيله'}
            </button>
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="btn-secondary px-4 py-2.5"
            >
              إلغاء
            </button>
          </div>
        </form>
      </Modal>

      {/* Confirm Delete Device Modal (never window.confirm) */}
      <Modal
        open={Boolean(confirmDevice)}
        onClose={() => setConfirmDevice(null)}
        title="تأكيد فك ربط الجهاز"
      >
        <div className="space-y-3 text-xs">
          <p className="text-[#E8DBCA]">
            متأكد إنك عايز تفك ربط الجهاز «<strong>{confirmDevice?.deviceName}</strong>» بتاع{' '}
            <strong>{confirmDevice?.userName}</strong>؟
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => confirmDevice && void handleDeleteDevice(confirmDevice)}
              className="btn-danger flex-1 py-2 font-bold"
            >
              أيوه، فك الربط
            </button>
            <button
              type="button"
              onClick={() => setConfirmDevice(null)}
              className="btn-secondary px-4 py-2"
            >
              رجوع
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
