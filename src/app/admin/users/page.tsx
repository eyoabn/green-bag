"use client";

import { useEffect, useState, useCallback } from "react";
import { 
  Users, 
  ShieldCheck, 
  UserPlus, 
  X, 
  Check, 
  AlertCircle, 
  Lock,
  Power,
  Trash2,
  KeyRound,
  Mail,
  Copy
} from "lucide-react";
import { getCurrentUser, AppUser } from "@/utils/auth";
import DataTable, { DataTableColumn } from "@/components/DataTable";

type PlatformUser = {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  role: "admin" | "teacher" | "customer";
  created_at: string;
  is_active: boolean;
};

type PasswordResetRequestItem = {
  id: string;
  user_id: string | null;
  email: string;
  full_name?: string;
  role?: string;
  created_at: string;
};

type GeneratedResetResult = {
  email: string;
  actionLink: string | null;
  emailSent: boolean;
  emailWarning?: string | null;
  linkWarning?: string | null;
};

export default function AdminUsersPage() {
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [users, setUsers] = useState<PlatformUser[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [loading, setLoading] = useState(true);
  const [isError, setIsError] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");
  const [resetRequests, setResetRequests] = useState<PasswordResetRequestItem[]>([]);
  const [resetLoadError, setResetLoadError] = useState<string>("");
  const [focusedResetEmail, setFocusedResetEmail] = useState<string>("");
  const [sendingResetFor, setSendingResetFor] = useState<string | null>(null);
  const [generatedReset, setGeneratedReset] = useState<GeneratedResetResult | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  
  // Filter states
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [activeFilter, setActiveFilter] = useState<string>("all");

  // Modal State for Provisioning
  const [showAddModal, setShowAddModal] = useState(false);
  const [newFullName, setNewFullName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<"customer" | "teacher" | "admin">("teacher");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState("");

  useEffect(() => {
    getCurrentUser().then((u) => setCurrentUser(u)).catch(() => {});
  }, []);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setIsError(false);
    setErrorMessage("");
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));
      if (roleFilter !== "all") params.set("role", roleFilter);
      if (activeFilter !== "all") params.set("active", activeFilter);
      if (searchTerm.trim()) params.set("search", searchTerm.trim());

      const res = await fetch(`/api/admin/users?${params.toString()}`);
      const resJson = await res.json();
      if (res.ok && resJson?.success) {
        setUsers(resJson.users || []);
        setTotalCount(resJson.totalCount ?? resJson.users?.length ?? 0);
      } else {
        throw new Error(resJson?.error || "Failed to load platform users");
      }
    } catch (err: any) {
      setIsError(true);
      setErrorMessage(err?.message || "Failed to load users from database");
    } finally {
      setLoading(false);
    }
  }, [page, roleFilter, activeFilter, searchTerm]);

  const fetchResetRequests = useCallback(async () => {
    setResetLoadError("");
    try {
      const res = await fetch("/api/admin/password-resets");
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setResetRequests(data.requests || []);
      } else {
        setResetLoadError(data?.error || "Failed to load password reset requests.");
      }
    } catch (err: any) {
      setResetLoadError(err?.message || "Failed to load password reset requests.");
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  useEffect(() => {
    fetchResetRequests();
  }, [fetchResetRequests]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const focus = params.get("focus");
    const emailParam = params.get("email")?.trim().toLowerCase() || "";
    if (emailParam) {
      setFocusedResetEmail(emailParam);
    }
    if (focus === "password-resets") {
      setTimeout(() => {
        document.getElementById("password-resets")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 250);
    }
  }, [resetRequests.length]);

  const handleSendResetLink = async (params: { requestId?: string; userId?: string; email: string }) => {
    const key = params.requestId || params.userId || params.email;
    setSendingResetFor(key);
    setActionSuccess("");
    setCopiedLink(false);

    try {
      const res = await fetch("/api/admin/password-resets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      const data = await res.json().catch(() => null);

      if (res.ok && data?.success) {
        setGeneratedReset({
          email: data.email,
          actionLink: data.actionLink || null,
          emailSent: Boolean(data.emailSent),
          emailWarning: data.emailWarning || null,
          linkWarning: data.linkWarning || null,
        });
        setActionSuccess(
          data.emailSent
            ? `Password reset email dispatched to ${data.email}.`
            : `Recovery link generated for ${data.email}. Use the copy button or Email button below to send it.`
        );
        fetchResetRequests();
      } else {
        alert(data?.error || "Failed to generate password reset link.");
      }
    } catch (err: any) {
      alert(err?.message || "Failed to send password reset link.");
    } finally {
      setSendingResetFor(null);
    }
  };

  const handleDismissResetRequest = async (requestId: string) => {
    try {
      const res = await fetch("/api/admin/password-resets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId }),
      });
      if (res.ok) {
        setResetRequests((prev) => prev.filter((r) => r.id !== requestId));
      }
    } catch {}
  };

  const handleRoleChange = async (userId: string, newRole: "admin" | "teacher" | "customer") => {
    if (currentUser?.id === userId && newRole !== "admin") {
      alert("Administrators cannot demote their own account.");
      return;
    }

    setActionSuccess("");
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, role: newRole }),
      });
      const resJson = await res.json();

      if (res.ok && resJson?.success) {
        setUsers((prev) =>
          prev.map((u) => (u.id === userId ? { ...u, role: newRole } : u))
        );
        setActionSuccess(`Role updated to ${newRole.toUpperCase()} successfully.`);
        setTimeout(() => setActionSuccess(""), 3500);
      } else {
        alert(resJson?.error || "Failed to update role");
      }
    } catch (err: any) {
      alert(err?.message || "Failed to update user role");
    }
  };

  const handleToggleActive = async (userId: string, currentStatus: boolean) => {
    if (currentUser?.id === userId && currentStatus) {
      alert("Administrators cannot deactivate their own account.");
      return;
    }

    setActionSuccess("");
    const newStatus = !currentStatus;
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, is_active: newStatus }),
      });
      const resJson = await res.json();

      if (res.ok && resJson?.success) {
        setUsers((prev) =>
          prev.map((u) => (u.id === userId ? { ...u, is_active: newStatus } : u))
        );
        setActionSuccess(`User account ${newStatus ? "ACTIVATED" : "DEACTIVATED"} successfully.`);
        setTimeout(() => setActionSuccess(""), 3500);
      } else {
        alert(resJson?.error || "Failed to update account status");
      }
    } catch (err: any) {
      alert(err?.message || "Failed to toggle user status");
    }
  };

  const handleDeleteUser = async (user: PlatformUser) => {
    if (currentUser?.id === user.id) {
      alert("Administrators cannot delete their own account.");
      return;
    }

    const confirmMsg = `Are you sure you want to permanently delete user "${user.full_name}" (${user.email})? This will unassign them from any teaching sessions and remove their profile.`;
    if (!window.confirm(confirmMsg)) return;

    setActionSuccess("");
    try {
      const res = await fetch(`/api/admin/users?userId=${encodeURIComponent(user.id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionSuccess(`User ${user.full_name} (${user.email}) deleted successfully.`);
        setTimeout(() => setActionSuccess(""), 4000);
        fetchUsers();
      } else {
        alert(data.error || "Failed to delete user account.");
      }
    } catch (err: any) {
      alert(err.message || "Failed to delete user account.");
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setModalError("");

    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: newFullName.trim(),
          email: newEmail.trim().toLowerCase(),
          phone: newPhone.trim(),
          password: newPassword,
          role: newRole,
        }),
      });

      const resJson = await res.json();
      if (res.ok && resJson?.success) {
        setShowAddModal(false);
        setNewFullName("");
        setNewEmail("");
        setNewPhone("");
        setNewPassword("");
        fetchUsers();
        setActionSuccess(`Account provisioned successfully for ${resJson.user.email} (${newRole.toUpperCase()})!`);
        setTimeout(() => setActionSuccess(""), 4000);
      } else {
        setModalError(resJson?.error || "Failed to provision user");
      }
    } catch (err: any) {
      setModalError(err?.message || "Connection error provisioning user");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Columns definition for DataTable
  const columns: DataTableColumn<PlatformUser>[] = [
    {
      header: "User Details",
      cell: (user) => {
        const isSelf = currentUser?.id === user.id;
        return (
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-[#1E3B2E]/10 border border-[#1E3B2E]/20 text-[#1E3B2E] flex items-center justify-center font-bold text-sm shrink-0">
              {user.full_name?.charAt(0) || "U"}
            </div>
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-bold text-stone-900 truncate">{user.full_name || "Valued User"}</span>
                {isSelf && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase tracking-wider">
                    You
                  </span>
                )}
              </div>
              <span className="text-xs text-stone-500 truncate">{user.email}</span>
              {user.phone && <span className="text-[11px] text-stone-400">{user.phone}</span>}
            </div>
          </div>
        );
      },
    },
    {
      header: "Role Clearance",
      cell: (user) => {
        const isSelf = currentUser?.id === user.id;
        return (
          <div className="flex items-center gap-2">
            {isSelf ? (
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold" title="You cannot demote your own admin clearance">
                <Lock size={12} className="text-amber-700" />
                <span>ADMIN (Locked)</span>
              </div>
            ) : (
              <select
                value={user.role}
                onChange={(e) => handleRoleChange(user.id, e.target.value as any)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  user.role === "admin"
                    ? "bg-red-50 text-red-900 border-red-200"
                    : user.role === "teacher"
                    ? "bg-amber-50 text-amber-900 border-amber-200"
                    : "bg-stone-50 text-stone-700 border-stone-200"
                }`}
              >
                <option value="customer">CUSTOMER</option>
                <option value="teacher">TEACHER</option>
                <option value="admin">ADMIN</option>
              </select>
            )}
          </div>
        );
      },
    },
    {
      header: "Account Status",
      cell: (user) => {
        const isSelf = currentUser?.id === user.id;
        return (
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleToggleActive(user.id, user.is_active)}
              disabled={isSelf}
              title={isSelf ? "You cannot deactivate your own account" : `Click to ${user.is_active ? "deactivate" : "activate"}`}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                isSelf
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200 opacity-80 cursor-not-allowed"
                  : user.is_active
                  ? "bg-emerald-50 hover:bg-red-50 text-emerald-800 hover:text-red-700 border border-emerald-200 hover:border-red-200 cursor-pointer"
                  : "bg-red-50 hover:bg-emerald-50 text-red-800 hover:text-emerald-700 border border-red-200 hover:border-emerald-200 cursor-pointer"
              }`}
            >
              <Power size={13} />
              <span>{user.is_active ? "Active" : "Inactive"}</span>
            </button>
          </div>
        );
      },
    },
    {
      header: "Registered",
      cell: (user) => (
        <span className="text-xs text-stone-500">
          {user.created_at ? new Date(user.created_at).toLocaleDateString() : "—"}
        </span>
      ),
    },
    {
      header: "Actions",
      cell: (user) => {
        const isSelf = currentUser?.id === user.id;
        return (
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleSendResetLink({ userId: user.id, email: user.email })}
              disabled={sendingResetFor === user.id}
              title={`Send password reset link to ${user.email}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-[#1E3B2E] bg-stone-100 hover:bg-[#1E3B2E] hover:text-white border border-stone-200 transition-all cursor-pointer disabled:opacity-50"
            >
              <KeyRound size={13} />
              <span>{sendingResetFor === user.id ? "Sending..." : "Reset Link"}</span>
            </button>
            <button
              onClick={() => handleDeleteUser(user)}
              disabled={isSelf}
              title={isSelf ? "You cannot delete your own admin account" : `Permanently delete user ${user.full_name}`}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                isSelf
                  ? "text-stone-300 opacity-40 cursor-not-allowed"
                  : "text-red-600 hover:text-white bg-red-50 hover:bg-red-600 border border-red-200 hover:border-red-600 cursor-pointer"
              }`}
            >
              <Trash2 size={13} />
              <span>Delete</span>
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="flex flex-col max-w-6xl mx-auto space-y-6">
      
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-xs font-bold uppercase tracking-wider text-[#8C4B31]">
              Identity & Access Management
            </span>
          </div>
          <h1 className="font-serif text-3xl font-bold text-stone-900 mt-1">
            Platform Users & Staff
          </h1>
          <p className="text-xs text-stone-500 mt-1">
            Manage client accounts, assign certified teachers, and govern administrator clearance.
          </p>
        </div>

        <button
          onClick={() => setShowAddModal(true)}
          className="bg-[#1E3B2E] hover:bg-[#8C4B31] text-[#E0B382] hover:text-white text-xs font-bold px-5 py-2.5 rounded-2xl transition-all shadow-sm flex items-center gap-2 self-start sm:self-auto cursor-pointer"
        >
          <UserPlus size={15} />
          <span>Provision Teacher / Staff</span>
        </button>
      </div>

      {/* Action Notification Alert */}
      {actionSuccess && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center gap-3 text-emerald-900 text-xs font-semibold animate-in fade-in">
          <Check size={16} className="text-emerald-600 shrink-0" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {/* Generated Recovery Link Banner */}
      {generatedReset && (
        <div className="p-4 sm:p-5 rounded-2xl bg-amber-50 border border-amber-200 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-amber-950">
                {generatedReset.actionLink
                  ? `Recovery Link Ready for ${generatedReset.email}`
                  : `Password Reset Email Dispatched to ${generatedReset.email}`}
              </p>
              <p className="text-[11px] text-amber-800 mt-0.5">
                {generatedReset.actionLink
                  ? "Copy or email this single-use recovery link directly to the customer:"
                  : "Official password recovery instructions have been emailed to the customer via Supabase Auth."}
              </p>
              {!generatedReset.actionLink && generatedReset.linkWarning && (
                <p className="text-[10px] text-amber-700/80 mt-1">
                  Note: Direct copyable link generation requires a valid SUPABASE_SERVICE_ROLE_KEY ({generatedReset.linkWarning}).
                </p>
              )}
            </div>
            <button
              onClick={() => setGeneratedReset(null)}
              className="p-1 rounded-full hover:bg-amber-100 text-amber-700 cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
          {generatedReset.actionLink && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                readOnly
                value={generatedReset.actionLink}
                className="flex-1 px-3 py-2 rounded-xl bg-white border border-amber-300 text-[11px] font-mono text-stone-700"
              />
              <button
                type="button"
                onClick={() => {
                  if (!generatedReset.actionLink) return;
                  navigator.clipboard?.writeText(generatedReset.actionLink);
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 2500);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-stone-50 border border-amber-300 text-xs font-bold text-stone-800 cursor-pointer shrink-0"
              >
                {copiedLink ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                <span>{copiedLink ? "Copied" : "Copy Link"}</span>
              </button>
              <a
                href={`mailto:${encodeURIComponent(generatedReset.email)}?subject=${encodeURIComponent("Arenguade Password Reset Link")}&body=${encodeURIComponent(`Hello,\n\nUse the following link to reset your Ethiopia Arenguade account password:\n\n${generatedReset.actionLink}\n`)}`}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#1E3B2E] hover:bg-[#8C4B31] text-white text-xs font-bold shrink-0"
              >
                <Mail size={14} />
                <span>Send via Email</span>
              </a>
            </div>
          )}
        </div>
      )}

      {/* Pending Password Reset Requests Queue */}
      {resetLoadError && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 flex items-center gap-3 text-red-800 text-xs font-semibold">
          <AlertCircle size={16} className="shrink-0" />
          <span>{resetLoadError}</span>
        </div>
      )}

      {resetRequests.length > 0 && (
        <div
          id="password-resets"
          className={`bg-white rounded-3xl border p-5 sm:p-6 shadow-xs space-y-3 ${
            focusedResetEmail ? "border-[#8C4B31] ring-2 ring-[#8C4B31]/20" : "border-amber-200/90"
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center">
                <KeyRound size={16} />
              </div>
              <div>
                <h2 className="font-serif text-base font-bold text-stone-900">
                  Pending Password Reset Requests ({resetRequests.length})
                </h2>
                <p className="text-[11px] text-stone-500">
                  Customers awaiting a password recovery link sent to their email.
                </p>
              </div>
            </div>
          </div>

          <div className="divide-y divide-stone-100">
            {resetRequests.map((req) => {
              const isHighlighted = focusedResetEmail && req.email.toLowerCase() === focusedResetEmail;
              return (
              <div
                key={req.id}
                className={`py-3 px-2 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isHighlighted ? "bg-amber-50/80" : ""
                }`}
              >
                <div>
                  <p className="text-xs font-bold text-stone-900">
                    {req.full_name || req.email}{" "}
                    <span className="font-normal text-stone-500">({req.email})</span>
                  </p>
                  <p className="text-[11px] text-stone-400">
                    Requested {new Date(req.created_at).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={sendingResetFor === req.id}
                    onClick={() =>
                      handleSendResetLink({
                        requestId: req.id,
                        userId: req.user_id || undefined,
                        email: req.email,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1E3B2E] hover:bg-[#8C4B31] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Mail size={13} />
                    <span>{sendingResetFor === req.id ? "Generating..." : "Send Reset Link"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDismissResetRequest(req.id)}
                    className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600 text-xs font-semibold cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Reusable Data Table */}
      <DataTable<PlatformUser>
        columns={columns}
        data={users}
        totalCount={totalCount}
        page={page}
        pageSize={pageSize}
        onPageChange={(p) => setPage(p)}
        searchValue={searchTerm}
        onSearchChange={(val) => {
          setSearchTerm(val);
          setPage(1);
        }}
        searchPlaceholder="Search by name, email, or phone number..."
        filters={[
          {
            id: "role",
            label: "Role",
            value: roleFilter,
            options: [
              { label: "All Roles", value: "all" },
              { label: "Customer", value: "customer" },
              { label: "Teacher", value: "teacher" },
              { label: "Admin", value: "admin" },
            ],
            onChange: (val) => {
              setRoleFilter(val);
              setPage(1);
            },
          },
          {
            id: "active",
            label: "Status",
            value: activeFilter,
            options: [
              { label: "All Statuses", value: "all" },
              { label: "Active", value: "active" },
              { label: "Inactive", value: "inactive" },
            ],
            onChange: (val) => {
              setActiveFilter(val);
              setPage(1);
            },
          },
        ]}
        isLoading={loading}
        isError={isError}
        errorMessage={errorMessage}
        onRetry={fetchUsers}
        emptyTitle="No platform users found"
        emptyMessage="Try adjusting your search criteria or role filters."
        keyExtractor={(u) => u.id}
      />

      {/* Modal for Provisioning User / Teacher */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-2xl border border-stone-200 animate-in zoom-in-95">
            <div className="flex items-center justify-between pb-4 border-b border-stone-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-[#1E3B2E]/10 flex items-center justify-center text-[#1E3B2E]">
                  <UserPlus size={16} />
                </div>
                <div>
                  <h3 className="font-serif text-lg font-bold text-stone-900">Provision Staff Account</h3>
                  <p className="text-[11px] text-stone-500">Register a new instructor or administrative associate</p>
                </div>
              </div>
              <button
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-full hover:bg-stone-100 text-stone-400 hover:text-stone-700 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {modalError && (
              <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 flex items-center gap-2 text-red-800 text-xs">
                <AlertCircle size={14} className="shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleCreateUser} className="space-y-4 mt-5">
              <div>
                <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Master Artisan Almaz"
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-stone-300 text-xs focus:ring-2 focus:ring-[#1E3B2E]/20 focus:border-[#1E3B2E] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  placeholder="e.g. almaz@arenguadepaper.com"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-stone-300 text-xs focus:ring-2 focus:ring-[#1E3B2E]/20 focus:border-[#1E3B2E] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  placeholder="+251 9..."
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-stone-300 text-xs focus:ring-2 focus:ring-[#1E3B2E]/20 focus:border-[#1E3B2E] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                  Account Role *
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as any)}
                  className="w-full px-4 py-2.5 rounded-xl border border-stone-300 text-xs font-semibold focus:ring-2 focus:ring-[#1E3B2E]/20 focus:border-[#1E3B2E] outline-none cursor-pointer"
                >
                  <option value="teacher">Certified Teacher / Workshop Instructor</option>
                  <option value="admin">Plant Administrator</option>
                  <option value="customer">Customer Buyer</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                  Initial Password *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  maxLength={128}
                  placeholder="Minimum 8 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-stone-300 text-xs font-mono focus:ring-2 focus:ring-[#1E3B2E]/20 focus:border-[#1E3B2E] outline-none"
                />
                <span className="text-[10px] text-stone-400 mt-1 block">
                  Minimum 8 characters. The user can update this password after initial sign in.
                </span>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-stone-600 hover:bg-stone-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold bg-[#1E3B2E] text-[#E0B382] hover:bg-[#8C4B31] hover:text-white transition-all disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? "Provisioning..." : "Provision Account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
