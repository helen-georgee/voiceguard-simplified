import React, { useEffect, useState } from 'react';
import Head from 'next/head';
import { Edit3, Trash2 } from 'lucide-react';
import { Layout } from '@/components/Layout';
import { ProtectedRoute, useAuth } from '@/lib/auth';
import { apiFetch, ChecklistRule } from '@/lib/api';

const EMPTY_FORM = {
  name: '',
  description: '',
  requiredPhrase: '',
  category: 'General',
  points: 10,
  isCriticalFail: false,
};

export default function CompliancePage() {
  const { user } = useAuth();
  const [rules, setRules] = useState<ChecklistRule[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');

  const isAdmin = user?.role === 'ADMIN';

  const loadRules = () => {
    apiFetch<ChecklistRule[]>('/api/v1/rules').then(setRules).catch(console.error);
  };

  useEffect(() => {
    if (user) loadRules();
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.requiredPhrase.trim()) {
      setFormError('Rule name and required phrase are mandatory.');
      return;
    }
    setFormError('');

    if (editingId) {
      await apiFetch(`/api/v1/rules/${editingId}`, { method: 'PUT', body: JSON.stringify(form) });
    } else {
      await apiFetch('/api/v1/rules', { method: 'POST', body: JSON.stringify(form) });
    }
    setEditingId(null);
    setForm(EMPTY_FORM);
    loadRules();
  };

  const handleEdit = (rule: ChecklistRule) => {
    setEditingId(rule.id);
    setForm({
      name: rule.name,
      description: rule.description || '',
      requiredPhrase: rule.required_phrase,
      category: rule.category,
      points: rule.points,
      isCriticalFail: rule.is_critical_fail,
    });
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this compliance rule?')) return;
    await apiFetch(`/api/v1/rules/${id}`, { method: 'DELETE' });
    loadRules();
  };

  return (
    <ProtectedRoute>
      <Layout>
        <Head>
          <title>Compliance Rules — VoiceGuard</title>
        </Head>

        <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Compliance Rules</h1>
            <p className="text-sm text-slate-600">
              {isAdmin ? 'Create, edit, and remove compliance checklist criteria.' : 'Active compliance checklist rules (Admin required to modify).'}
            </p>
          </div>

          {isAdmin && (
            <form onSubmit={handleSubmit} noValidate className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">{editingId ? 'Edit Rule' : 'New Rule'}</h2>
                {editingId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setForm(EMPTY_FORM);
                    }}
                    className="text-xs text-slate-600 hover:underline"
                  >
                    Cancel
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <input
                  required
                  aria-label="Rule name"
                  placeholder="Rule name (e.g. Greeting Check)"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  required
                  aria-label="Category"
                  placeholder="Category (e.g. Greeting, Process)"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  required
                  aria-label="Required phrase"
                  placeholder="Required phrase (e.g. thank you)"
                  value={form.requiredPhrase}
                  onChange={(e) => setForm({ ...form, requiredPhrase: e.target.value })}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
                <input
                  required
                  aria-label="Points"
                  type="number"
                  min={0}
                  placeholder="Points"
                  value={form.points}
                  onChange={(e) => setForm({ ...form, points: Number(e.target.value) })}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <input
                aria-label="Rule description"
                placeholder="Description (what AI/auditors should verify)"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />

              {formError && <p className="text-xs text-red-700 font-medium">{formError}</p>}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isCriticalFail}
                    onChange={(e) => setForm({ ...form, isCriticalFail: e.target.checked })}
                    className="w-4 h-4 accent-red-700"
                  />
                  Critical Failure (forces High Risk if failed)
                </label>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg"
                >
                  {editingId ? 'Save Changes' : 'Add Rule'}
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-xl shadow-sm divide-y divide-slate-100">
            {rules.map((rule) => (
              <div key={rule.id} className="p-4 flex items-center justify-between hover:bg-slate-50">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">{rule.name}</span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {rule.category}
                    </span>
                    {rule.is_critical_fail && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-red-100 text-red-800">
                        Critical
                      </span>
                    )}
                  </div>
                  {rule.description && <p className="text-xs text-slate-600 mt-0.5">{rule.description}</p>}
                  <p className="text-xs text-slate-500 mt-1 font-mono">
                    Phrase: &quot;{rule.required_phrase}&quot; · {rule.points} pts
                  </p>
                </div>

                {isAdmin && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleEdit(rule)}
                      aria-label={`Edit ${rule.name}`}
                      className="p-1.5 text-slate-500 hover:text-blue-700 rounded-lg hover:bg-blue-50"
                    >
                      <Edit3 size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(rule.id)}
                      aria-label={`Delete ${rule.name}`}
                      className="p-1.5 text-slate-500 hover:text-red-700 rounded-lg hover:bg-red-50"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </Layout>
    </ProtectedRoute>
  );
}
