import React, { useEffect, useState } from 'react';
import Head from 'next/head';
import { Trash2 } from 'lucide-react';
import { Layout } from '@/components/Layout';
import { ProtectedRoute, useAuth } from '@/lib/auth';
import { apiFetch, PaginatedResult, Role, User } from '@/lib/api';

interface LogRow {
  id: string;
  action: string;
  entity_type: string;
  details: string;
  created_at: string;
  actor_email?: string;
}

export default function AdminPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [logs, setLogs] = useState<PaginatedResult<LogRow>>({
    items: [],
    total: 0,
    page: 1,
    limit: 10,
    totalPages: 1,
  });

  const loadUsers = () => {
    apiFetch<User[]>('/api/v1/users').then(setUsers).catch(console.error);
  };

  const loadLogs = (page = 1) => {
    apiFetch<PaginatedResult<LogRow>>(`/api/v1/logs?page=${page}&limit=10`)
      .then(setLogs)
      .catch(console.error);
  };

  useEffect(() => {
    if (currentUser?.role === 'ADMIN') {
      loadUsers();
      loadLogs(1);
    }
  }, [currentUser]);

  const handleRoleChange = async (id: string, role: Role) => {
    await apiFetch(`/api/v1/users/${id}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
    loadUsers();
    loadLogs(logs.page);
  };

  const handleDeleteUser = async (id: string) => {
    if (!confirm('Delete this user?')) return;
    await apiFetch(`/api/v1/users/${id}`, { method: 'DELETE' });
    loadUsers();
  };

  return (
    <ProtectedRoute roles={['ADMIN']}>
      <Layout>
        <Head>
          <title>Admin & Audit Logs — VoiceGuard</title>
        </Head>

        <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Admin Console</h1>
            <p className="text-sm text-slate-600">Manage team roles and inspect system activity logs.</p>
          </div>

          {/* Users Table */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h2 className="text-sm font-bold text-slate-900">Users ({users.length})</h2>
            </div>
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500 uppercase">
                <tr>
                  <th className="px-5 py-3">User</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-5 py-3">
                      <p className="font-semibold text-slate-900">{u.name}</p>
                      <p className="text-xs text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-5 py-3">
                      <select
                        aria-label={`Role for ${u.email}`}
                        value={u.role}
                        onChange={(e) => handleRoleChange(u.id, e.target.value as Role)}
                        className="px-2.5 py-1 text-xs font-semibold border border-slate-300 rounded-md bg-white"
                      >
                        <option value="ADMIN">ADMIN</option>
                        <option value="AUDITOR">AUDITOR</option>
                        <option value="VIEWER">VIEWER</option>
                      </select>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        disabled={u.id === currentUser?.id}
                        onClick={() => handleDeleteUser(u.id)}
                        aria-label={`Delete ${u.email}`}
                        className="p-1.5 text-slate-400 hover:text-red-700 disabled:opacity-30"
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Activity Logs */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Activity Logs</h2>
              <span className="text-xs text-slate-500">{logs.total} events</span>
            </div>
            <ul className="divide-y divide-slate-100">
              {logs.items.map((log) => (
                <li key={log.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                  <div>
                    <span className="font-bold text-blue-700 mr-2">{log.action}</span>
                    <span className="text-slate-700">{log.details}</span>
                  </div>
                  <span className="text-slate-500 shrink-0">
                    {log.actor_email || 'system'} · {new Date(log.created_at).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
            <div className="px-5 py-3 border-t border-slate-100 bg-slate-50 flex justify-between items-center text-xs text-slate-600">
              <span>
                Page {logs.page} of {logs.totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={logs.page <= 1}
                  onClick={() => loadLogs(logs.page - 1)}
                  className="px-3 py-1 border border-slate-300 rounded bg-white disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={logs.page >= logs.totalPages}
                  onClick={() => loadLogs(logs.page + 1)}
                  className="px-3 py-1 border border-slate-300 rounded bg-white disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </div>
      </Layout>
    </ProtectedRoute>
  );
}
