import { Building2, ImagePlus, Plus, UserPlus } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useStudio } from '../../context/StudioContext';
import { apiRequest } from '../../services/apiClient';
import { Institution } from '../../shared/types';

export const InstitutionsPage: React.FC = () => {
  const { lang, user, navigate, notify } = useStudio();
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [showCreate, setShowCreate] = useState(false);

  // Create form
  const [name, setName] = useState('');
  const [type, setType] = useState<Institution['type']>('school');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [eiinOrCode, setEiinOrCode] = useState('');

  // Invite form per institution
  const [inviteMobile, setInviteMobile] = useState('');
  const [inviteRole, setInviteRole] = useState<'teacher' | 'student'>('teacher');

  const loadInstitutions = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiRequest<{ institutions: Institution[] }>('/institutions');
      setInstitutions(res.institutions || []);
    } catch {
      setInstitutions([]);
    }
  }, [user]);

  useEffect(() => {
    loadInstitutions();
  }, [loadInstitutions]);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <div className="bg-white border-2 border-blue-200 rounded-xl p-8">
          <h2 className="text-lg font-bold text-blue-950">
            {lang === 'bn'
              ? 'প্রাতিষ্ঠানিক ওয়ার্কস্পেস ব্যবহার করতে লগইন করুন'
              : 'Sign in to manage Institutions'}
          </h2>
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="mt-4 px-5 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold cursor-pointer"
          >
            লগইন করুন
          </button>
        </div>
      </div>
    );
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/institutions', {
        method: 'POST',
        body: JSON.stringify({ name, type, address, phone, eiinOrCode }),
      });
      notify('success', 'প্রতিষ্ঠান সফলভাবে তৈরি হয়েছে।');
      setShowCreate(false);
      setName('');
      loadInstitutions();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Creation failed');
    }
  };

  const handleUploadLogo = async (instId: string, file: File) => {
    try {
      const fd = new FormData();
      fd.append('logo', file);
      await apiRequest(`/institutions/${instId}/logo`, { method: 'POST', body: fd });
      notify('success', 'প্রতিষ্ঠানের লোগো আপলোড হয়েছে।');
      loadInstitutions();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Logo upload failed');
    }
  };

  const handleInvite = async (instId: string) => {
    if (!inviteMobile.trim()) return;
    try {
      await apiRequest(`/institutions/${instId}/invite`, {
        method: 'POST',
        body: JSON.stringify({ mobile: inviteMobile, role: inviteRole }),
      });
      notify('success', 'সদস্যকে প্রতিষ্ঠানে যুক্ত করা হয়েছে।');
      setInviteMobile('');
      loadInstitutions();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Invite failed');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="bg-blue-950 text-white rounded-2xl p-6 border-2 border-orange-500 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-block px-2.5 py-0.5 rounded bg-orange-600 text-white text-[11px] font-bold mb-2">
            প্রাতিষ্ঠানিক প্রোফাইল ও শিক্ষক-শিক্ষার্থী নেটওয়ার্ক
          </span>
          <h1 className="text-2xl font-bold text-white">
            {lang === 'bn' ? 'প্রতিষ্ঠান ব্যবস্থাপনা (Institution Workspace)' : 'Institution Management'}
          </h1>
          <p className="text-sm text-blue-100 mt-1">
            {lang === 'bn'
              ? 'স্কুল, কলেজ, মাদ্রাসা ও কোচিং সেন্টারের প্রোফাইল, লোগো, শিক্ষক-শিক্ষার্থী ও নিজস্ব গ্রেডিং নীতিমালা।'
              : 'Manage multiple institutional profiles, logos, invited teachers/students, and custom grading scales.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(!showCreate)}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>নতুন প্রতিষ্ঠান তৈরি</span>
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="bg-white border border-slate-200 rounded-xl p-6 grid sm:grid-cols-2 gap-4 text-xs"
        >
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="প্রতিষ্ঠানের নাম *"
            className="px-3 py-2 border border-slate-300 rounded-lg"
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value as Institution['type'])}
            className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
          >
            <option value="school">স্কুল (School)</option>
            <option value="college">কলেজ (College)</option>
            <option value="madrasah">মাদ্রাসা (Madrasah)</option>
            <option value="coaching_centre">কোচিং সেন্টার (Coaching Centre)</option>
            <option value="organization">শিক্ষা সংগঠন (Organization)</option>
          </select>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="ঠিকানা"
            className="px-3 py-2 border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="যোগাযোগের নম্বর"
            className="px-3 py-2 border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            value={eiinOrCode}
            onChange={(e) => setEiinOrCode(e.target.value)}
            placeholder="EIIN / প্রতিষ্ঠান কোড (ঐচ্ছিক)"
            className="px-3 py-2 border border-slate-300 rounded-lg"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 font-semibold"
            >
              বাতিল
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold cursor-pointer"
            >
              সংরক্ষণ করুন
            </button>
          </div>
        </form>
      )}

      {institutions.length === 0 ? (
        <div className="bg-white border-2 border-blue-200 rounded-xl p-10 text-center">
          <Building2 className="w-8 h-8 text-blue-300 mx-auto mb-2" />
          <p className="text-sm text-slate-600">আপনার এখনো কোনো প্রতিষ্ঠান যুক্ত নেই।</p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-6">
          {institutions.map((inst) => (
            <div key={inst.id} className="bg-white border-2 border-blue-200 rounded-xl p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  {inst.logoUrl ? (
                    <img
                      src={inst.logoUrl}
                      alt={inst.name}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-lg object-contain border border-blue-200 p-1"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-lg bg-blue-50 flex items-center justify-center">
                      <Building2 className="w-6 h-6 text-blue-900" />
                    </div>
                  )}
                  <div>
                    <h3 className="text-base font-bold text-blue-950">{inst.name}</h3>
                    <div className="text-xs text-slate-500">
                      {inst.address} • {inst.phone} {inst.eiinOrCode ? `• ${inst.eiinOrCode}` : ''}
                    </div>
                  </div>
                </div>
                <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0">
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>লোগো</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadLogo(inst.id, f);
                    }}
                  />
                </label>
              </div>

              <div className="pt-3 border-t border-slate-100">
                <div className="text-xs font-bold text-slate-700 mb-2">
                  সদস্যবৃন্দ ({inst.members.length})
                </div>
                <div className="space-y-1 max-h-32 overflow-y-auto text-xs">
                  {inst.members.map((m) => (
                    <div key={m.userId} className="flex justify-between text-slate-600">
                      <span>{m.name}</span>
                      <span className="font-mono-num">
                        {m.mobile} • {m.role}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {inst.ownerId === user.id && (
                <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-2 text-xs">
                  <input
                    type="tel"
                    value={inviteMobile}
                    onChange={(e) => setInviteMobile(e.target.value)}
                    placeholder="শিক্ষক/শিক্ষার্থীর মোবাইল নম্বর"
                    className="flex-1 min-w-[160px] px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as 'teacher' | 'student')}
                    className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="teacher">শিক্ষক</option>
                    <option value="student">শিক্ষার্থী</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleInvite(inst.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-blue-700 hover:bg-blue-800 text-white font-semibold cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>যুক্ত করুন</span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
