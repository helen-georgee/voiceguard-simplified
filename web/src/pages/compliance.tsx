import React, { useEffect, useState } from 'react';
import Head from 'next/head';
import { Edit3, Trash2 } from 'lucide-react';
import { Layout } from '@/components/Layout';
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
  const [rules, setRules] = useState<ChecklistRule[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const loadRules = () => {
    apiFetch<ChecklistRule[]>('/api/rules').then(setRules).catch(console.error);
  };

  useEffect(() => {
    loadRules();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingId) {
      await apiFetch(`/api/rules/${editingId}`, { method: 'PUT', body: JSON.stringify(form) });
    } else {
      await apiFetch('/api/rules', { method: 'POST', body: JSON.stringify(form) });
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
      requiredPhrase: rule.requiredPhrase,
      category: rule.category,
      points: rule.points,
      isCriticalFail: rule.isCriticalFail,
    });
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this compliance rule?')) return;
    await apiFetch(`/api/rules/${id}`, { method: 'DELETE' });
    loadRules();
  };

  return (
    <Layout>
      <Head>
        <title>Compliance Rules — VoiceGuard</title>
      </Head>

      <div className="max-w-5xl mx-auto p-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Compliance Rules</h1>
          <p className="text-sm text-slate-500">Define criteria checked against every uploaded call.</p>
        </div>

        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">{editingId ? 'Edit Rule' : 'New Rule'}</h2>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setForm(EMPTY_FORM);
                }}
                className="text-xs text-slate-500 hover:underline"
              >
                Cancel
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input
              required
              placeholder="Rule name (e.g. Greeting Check)"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              required
              placeholder="Category (e.g. Greeting, Process)"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              required
              placeholder="Required phrase (e.g. thank you)"
              value={form.requiredPhrase}
              onChange={(e) => setForm({ ...form, requiredPhrase: e.target.value })}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
            />
            <input
              required
              type="number"
              min={0}
              placeholder="Points"
              value={form.points}
              onChange={(e) => setForm({ ...form, points: Number(e.target.value) })}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <input
            placeholder="Description (what AI/auditors should verify)"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />

          <div className="flex items-center justify-between pt-2">
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isCriticalFail}
                onChange={(e) => setForm({ ...form, isCriticalFail: e.target.checked })}
                className="w-4 h-4 accent-red-600"
              />
              Critical Failure (forces High Risk if failed)
            </label>
            <button
              type="submit"
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg"
            >
              {editingId ? 'Save Changes' : 'Add Rule'}
            </button>
          </div>
        </form>

        <div className="bg-white border border-slate-200 rounded-xl shadow-sm divide-y divide-slate-100">
          {rules.map((rule) => (
            <div key={rule.id} className="p-4 flex items-center justify-between hover:bg-slate-50">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">{rule.name}</span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                    {rule.category}
                  </span>
                  {rule.isCriticalFail && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-red-100 text-red-700">
                      Critical
                    </span>
                  )}
                </div>
                {rule.description && <p className="text-xs text-slate-500 mt-0.5">{rule.description}</p>}
                <p className="text-xs text-slate-400 mt-1 font-mono">
                  Phrase: &quot;{rule.requiredPhrase}&quot; · {rule.points} pts
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleEdit(rule)}
                  className="p-1.5 text-slate-400 hover:text-blue-600 rounded-lg hover:bg-blue-50"
                >
                  <Edit3 size={15} />
                </button>
                <button
                  onClick={() => handleDelete(rule.id)}
                  className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Layout>
  );
}
