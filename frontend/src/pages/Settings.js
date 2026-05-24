import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { ArrowLeft, Plus, Trash2, Save, RotateCcw } from 'lucide-react';
import axios from 'axios';

const Settings = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  const [diagnosticRate, setDiagnosticRate] = useState(300);
  const [highVisibilityGp, setHighVisibilityGp] = useState(12);
  const [laborTiers, setLaborTiers] = useState([]);
  const [partTiers, setPartTiers] = useState([]);

  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    try {
      const { data } = await axios.get(
        `${process.env.REACT_APP_BACKEND_URL}/api/settings/pricing`,
        { withCredentials: true }
      );
      setDiagnosticRate(data.diagnostic_rate);
      setHighVisibilityGp(data.high_visibility_gp_percentage);
      setLaborTiers(data.labor_tiers || []);
      setPartTiers(data.standard_part_tiers || []);
    } catch (error) {
      setMessage({ type: 'error', text: 'Failed to load settings' });
    } finally {
      setLoading(false);
    }
  };

  const addLaborTier = () => {
    setLaborTiers([...laborTiers, { min_hours: 0, max_hours: null, rate: 0 }]);
  };

  const removeLaborTier = (index) => {
    setLaborTiers(laborTiers.filter((_, i) => i !== index));
  };

  const updateLaborTier = (index, field, value) => {
    const updated = [...laborTiers];
    if (field === 'max_hours' && value === '') {
      updated[index][field] = null;
    } else {
      updated[index][field] = value === '' ? 0 : parseFloat(value);
    }
    setLaborTiers(updated);
  };

  const addPartTier = () => {
    setPartTiers([...partTiers, { min_cost: 0, max_cost: null, multiplier: 1 }]);
  };

  const removePartTier = (index) => {
    setPartTiers(partTiers.filter((_, i) => i !== index));
  };

  const updatePartTier = (index, field, value) => {
    const updated = [...partTiers];
    if (field === 'max_cost' && value === '') {
      updated[index][field] = null;
    } else {
      updated[index][field] = value === '' ? 0 : parseFloat(value);
    }
    setPartTiers(updated);
  };

  const saveSettings = async () => {
    setSaving(true);
    setMessage({ type: '', text: '' });
    try {
      await axios.put(
        `${process.env.REACT_APP_BACKEND_URL}/api/settings/pricing`,
        {
          diagnostic_rate: parseFloat(diagnosticRate),
          high_visibility_gp_percentage: parseFloat(highVisibilityGp),
          labor_tiers: laborTiers,
          standard_part_tiers: partTiers,
        },
        { withCredentials: true }
      );
      setMessage({ type: 'success', text: 'Pricing settings saved successfully!' });
    } catch (error) {
      const detail = error.response?.data?.detail || error.message;
      setMessage({ type: 'error', text: typeof detail === 'string' ? detail : 'Failed to save settings' });
    } finally {
      setSaving(false);
    }
  };

  const resetToDefaults = async () => {
    if (!window.confirm('Reset all pricing rules to default values? This cannot be undone.')) {
      return;
    }
    setSaving(true);
    try {
      const { data } = await axios.post(
        `${process.env.REACT_APP_BACKEND_URL}/api/settings/pricing/reset`,
        {},
        { withCredentials: true }
      );
      setDiagnosticRate(data.diagnostic_rate);
      setHighVisibilityGp(data.high_visibility_gp_percentage);
      setLaborTiers(data.labor_tiers || []);
      setPartTiers(data.standard_part_tiers || []);
      setMessage({ type: 'success', text: 'Pricing settings reset to defaults' });
    } catch (error) {
      setMessage({ type: 'error', text: 'Failed to reset settings' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-neutral-600">Loading settings...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white" style={{ fontFamily: 'Inter, sans-serif' }}>
      {/* Top Bar */}
      <div className="sticky top-0 z-50 bg-white border-b border-neutral-200">
        <div className="w-full max-w-[1400px] mx-auto px-4 md:px-8 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button
              onClick={() => navigate('/dashboard')}
              variant="ghost"
              className="rounded-sm"
              data-testid="back-to-dashboard-button"
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back
            </Button>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-950" style={{ fontFamily: 'Outfit, sans-serif' }} data-testid="settings-title">
              Pricing Settings
            </h1>
          </div>
          <span className="text-sm text-neutral-600">
            {isAdmin ? 'Admin Access' : 'Read-only (Admin required)'}
          </span>
        </div>
      </div>

      {/* Main Content */}
      <div className="w-full max-w-[1400px] mx-auto p-4 md:p-8">
        {!isAdmin && (
          <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-sm" data-testid="readonly-warning">
            <p className="text-sm text-amber-900">
              <strong>Read-only mode:</strong> Only admin users can modify pricing rules. Contact your administrator to make changes.
            </p>
          </div>
        )}

        {message.text && (
          <div className={`mb-6 p-4 border rounded-sm ${message.type === 'success' ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`} data-testid="settings-message">
            <p className={`text-sm ${message.type === 'success' ? 'text-green-900' : 'text-red-900'}`}>
              {message.text}
            </p>
          </div>
        )}

        {/* Labor Tiers - Most prominent (admin's main labor rate config) */}
        <div className="bg-neutral-50 border border-neutral-200 p-6 mb-6 rounded-sm" data-testid="labor-tiers-section">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-xl font-semibold tracking-tight text-neutral-900" style={{ fontFamily: 'Outfit, sans-serif' }}>
                Labor Rates (Volume-Discount Grid)
              </h2>
              <p className="text-sm text-neutral-600 mt-1">Hourly labor rates based on total hours per line item. The tier matching the total hours determines the per-hour rate.</p>
            </div>
            {isAdmin && (
              <Button
                onClick={addLaborTier}
                size="sm"
                className="bg-neutral-950 text-white hover:bg-neutral-800 rounded-sm"
                data-testid="add-labor-tier-button"
              >
                <Plus className="w-4 h-4 mr-1" /> Add Tier
              </Button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse" data-testid="labor-tiers-table">
              <thead>
                <tr className="bg-neutral-100 border-b border-neutral-200">
                  <th className="p-2 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Min Hours</th>
                  <th className="p-2 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Max Hours (blank = no limit)</th>
                  <th className="p-2 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Rate (AED / hr)</th>
                  {isAdmin && <th className="p-2 text-center text-xs font-semibold uppercase tracking-wider text-neutral-700">Action</th>}
                </tr>
              </thead>
              <tbody>
                {laborTiers.map((tier, index) => (
                  <tr key={index} className="border-b border-neutral-200" data-testid={`labor-tier-${index}`}>
                    <td className="p-2">
                      <Input
                        type="number"
                        step="0.1"
                        value={tier.min_hours}
                        onChange={(e) => updateLaborTier(index, 'min_hours', e.target.value)}
                        disabled={!isAdmin}
                        className="rounded-sm"
                        data-testid={`labor-tier-min-${index}`}
                      />
                    </td>
                    <td className="p-2">
                      <Input
                        type="number"
                        step="0.1"
                        value={tier.max_hours ?? ''}
                        onChange={(e) => updateLaborTier(index, 'max_hours', e.target.value)}
                        disabled={!isAdmin}
                        placeholder="No limit"
                        className="rounded-sm"
                        data-testid={`labor-tier-max-${index}`}
                      />
                    </td>
                    <td className="p-2">
                      <Input
                        type="number"
                        step="0.01"
                        value={tier.rate}
                        onChange={(e) => updateLaborTier(index, 'rate', e.target.value)}
                        disabled={!isAdmin}
                        className="rounded-sm"
                        data-testid={`labor-tier-rate-${index}`}
                      />
                    </td>
                    {isAdmin && (
                      <td className="p-2 text-center">
                        <Button
                          onClick={() => removeLaborTier(index)}
                          variant="ghost"
                          size="sm"
                          className="hover:bg-red-50 hover:text-red-600"
                          data-testid={`delete-labor-tier-${index}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Standard Part Tiers */}
        <div className="bg-neutral-50 border border-neutral-200 p-6 mb-6 rounded-sm" data-testid="part-tiers-section">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-xl font-semibold tracking-tight text-neutral-900" style={{ fontFamily: 'Outfit, sans-serif' }}>
                Standard Part Sliding Markup Matrix
              </h2>
              <p className="text-sm text-neutral-600 mt-1">Cost-based markup multipliers for standard parts</p>
            </div>
            {isAdmin && (
              <Button
                onClick={addPartTier}
                size="sm"
                className="bg-neutral-950 text-white hover:bg-neutral-800 rounded-sm"
                data-testid="add-part-tier-button"
              >
                <Plus className="w-4 h-4 mr-1" /> Add Tier
              </Button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse" data-testid="part-tiers-table">
              <thead>
                <tr className="bg-neutral-100 border-b border-neutral-200">
                  <th className="p-2 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Min Cost (AED)</th>
                  <th className="p-2 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Max Cost (blank = no limit)</th>
                  <th className="p-2 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Multiplier</th>
                  {isAdmin && <th className="p-2 text-center text-xs font-semibold uppercase tracking-wider text-neutral-700">Action</th>}
                </tr>
              </thead>
              <tbody>
                {partTiers.map((tier, index) => (
                  <tr key={index} className="border-b border-neutral-200" data-testid={`part-tier-${index}`}>
                    <td className="p-2">
                      <Input
                        type="number"
                        step="0.01"
                        value={tier.min_cost}
                        onChange={(e) => updatePartTier(index, 'min_cost', e.target.value)}
                        disabled={!isAdmin}
                        className="rounded-sm"
                        data-testid={`part-tier-min-${index}`}
                      />
                    </td>
                    <td className="p-2">
                      <Input
                        type="number"
                        step="0.01"
                        value={tier.max_cost ?? ''}
                        onChange={(e) => updatePartTier(index, 'max_cost', e.target.value)}
                        disabled={!isAdmin}
                        placeholder="No limit"
                        className="rounded-sm"
                        data-testid={`part-tier-max-${index}`}
                      />
                    </td>
                    <td className="p-2">
                      <Input
                        type="number"
                        step="0.01"
                        value={tier.multiplier}
                        onChange={(e) => updatePartTier(index, 'multiplier', e.target.value)}
                        disabled={!isAdmin}
                        className="rounded-sm"
                        data-testid={`part-tier-multiplier-${index}`}
                      />
                    </td>
                    {isAdmin && (
                      <td className="p-2 text-center">
                        <Button
                          onClick={() => removePartTier(index)}
                          variant="ghost"
                          size="sm"
                          className="hover:bg-red-50 hover:text-red-600"
                          data-testid={`delete-part-tier-${index}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* High-Visibility Part GP */}
        <div className="bg-neutral-50 border border-neutral-200 p-6 mb-6 rounded-sm" data-testid="high-visibility-section">
          <h2 className="text-xl font-semibold tracking-tight text-neutral-900 mb-4" style={{ fontFamily: 'Outfit, sans-serif' }}>
            High-Visibility Part GP%
          </h2>
          <p className="text-sm text-neutral-600 mb-4">Fixed gross profit margin for price-sensitive commodity parts (Brakes, Spark Plugs, Coils, Filters, Batteries)</p>
          <div className="max-w-xs">
            <Label className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
              GP Percentage (%)
            </Label>
            <Input
              type="number"
              step="0.01"
              value={highVisibilityGp}
              onChange={(e) => setHighVisibilityGp(e.target.value)}
              disabled={!isAdmin}
              className="mt-2 rounded-sm"
              data-testid="high-visibility-gp-input"
            />
            <p className="text-xs text-neutral-500 mt-2">
              Multiplier: {highVisibilityGp > 0 && highVisibilityGp < 100 ? (1 / (1 - parseFloat(highVisibilityGp) / 100)).toFixed(4) : '—'}x
            </p>
          </div>
        </div>

        {/* Diagnostic/Software Rate */}
        <div className="bg-neutral-50 border border-neutral-200 p-6 mb-6 rounded-sm" data-testid="diagnostic-section">
          <h2 className="text-xl font-semibold tracking-tight text-neutral-900 mb-4" style={{ fontFamily: 'Outfit, sans-serif' }}>
            Diagnostic / Software Rate
          </h2>
          <p className="text-sm text-neutral-600 mb-4">Fixed hourly rate for diagnostic and software work</p>
          <div className="max-w-xs">
            <Label className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
              Rate (AED / hour)
            </Label>
            <Input
              type="number"
              step="0.01"
              value={diagnosticRate}
              onChange={(e) => setDiagnosticRate(e.target.value)}
              disabled={!isAdmin}
              className="mt-2 rounded-sm"
              data-testid="diagnostic-rate-input"
            />
          </div>
        </div>

        {/* Action Buttons */}
        {isAdmin && (
          <div className="flex gap-4 sticky bottom-0 bg-white border-t border-neutral-200 py-4 -mx-4 px-4 md:-mx-8 md:px-8">
            <Button
              onClick={saveSettings}
              disabled={saving}
              className="bg-neutral-950 text-white hover:bg-neutral-800 rounded-sm h-11 px-8 font-semibold transition-colors duration-200"
              data-testid="save-settings-button"
            >
              <Save className="w-4 h-4 mr-2" />
              {saving ? 'Saving...' : 'Save Settings'}
            </Button>
            <Button
              onClick={resetToDefaults}
              disabled={saving}
              variant="outline"
              className="border-2 border-neutral-900 text-neutral-900 hover:bg-neutral-100 rounded-sm h-11 px-8 font-semibold transition-colors duration-200"
              data-testid="reset-settings-button"
            >
              <RotateCcw className="w-4 h-4 mr-2" />
              Reset to Defaults
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};

export default Settings;
