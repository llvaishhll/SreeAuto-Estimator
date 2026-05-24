import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui/button';
import { ArrowLeft, Trash2, Pencil, StickyNote } from 'lucide-react';
import axios from 'axios';

const Quotations = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [quotations, setQuotations] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchQuotations();
  }, []);

  const fetchQuotations = async () => {
    try {
      const { data } = await axios.get(
        `${process.env.REACT_APP_BACKEND_URL}/api/quotations`,
        { withCredentials: true }
      );
      setQuotations(data);
    } catch (error) {
      console.error('Failed to fetch quotations:', error);
    } finally {
      setLoading(false);
    }
  };

  const deleteQuotation = async (id) => {
    if (!window.confirm('Are you sure you want to delete this quotation?')) {
      return;
    }

    try {
      await axios.delete(
        `${process.env.REACT_APP_BACKEND_URL}/api/quotations/${id}`,
        { withCredentials: true }
      );
      setQuotations(quotations.filter(q => q.id !== id));
    } catch (error) {
      alert('Failed to delete quotation: ' + (error.response?.data?.detail || error.message));
    }
  };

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
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-950" style={{ fontFamily: 'Outfit, sans-serif' }} data-testid="quotations-title">
              Saved Quotations
            </h1>
          </div>
          <span className="text-sm text-neutral-600">Welcome, {user?.name}</span>
        </div>
      </div>

      {/* Main Content */}
      <div className="w-full max-w-[1400px] mx-auto p-4 md:p-8">
        {loading ? (
          <div className="text-center py-12">
            <p className="text-neutral-600">Loading quotations...</p>
          </div>
        ) : quotations.length === 0 ? (
          <div className="text-center py-12 bg-neutral-50 border border-neutral-200 rounded-sm" data-testid="no-quotations-message">
            <p className="text-neutral-600 mb-4">No saved quotations yet</p>
            <Button
              onClick={() => navigate('/dashboard')}
              className="bg-neutral-950 text-white hover:bg-neutral-800 rounded-sm"
            >
              Create New Quotation
            </Button>
          </div>
        ) : (
          <div className="border border-neutral-200 rounded-sm overflow-hidden" data-testid="quotations-list">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-neutral-100 border-b border-neutral-200">
                  <th className="p-4 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Job Card #</th>
                  <th className="p-4 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Customer</th>
                  <th className="p-4 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Vehicle</th>
                  <th className="p-4 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Grand Total</th>
                  <th className="p-4 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Notes</th>
                  <th className="p-4 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Date</th>
                  <th className="p-4 text-center text-xs font-semibold uppercase tracking-wider text-neutral-700">Actions</th>
                </tr>
              </thead>
              <tbody>
                {quotations.map((quot, index) => (
                  <tr key={quot.id} className="border-b border-neutral-200 hover:bg-neutral-50 transition-colors duration-200" data-testid={`quotation-row-${index}`}>
                    <td className="p-4 font-medium text-neutral-900" data-testid={`job-card-${index}`}>{quot.job_card_number}</td>
                    <td className="p-4 text-neutral-800" data-testid={`customer-${index}`}>{quot.customer_name}</td>
                    <td className="p-4 text-neutral-800" data-testid={`vehicle-${index}`}>{quot.vehicle_model}</td>
                    <td className="p-4 font-bold text-neutral-900" data-testid={`total-${index}`}>{quot.totals.grand_total.toFixed(2)} AED</td>
                    <td className="p-4 text-neutral-600 max-w-xs" data-testid={`notes-${index}`}>
                      {quot.internal_notes ? (
                        <div className="flex items-start gap-1">
                          <StickyNote className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                          <span className="text-xs truncate" title={quot.internal_notes}>
                            {quot.internal_notes.length > 50 ? quot.internal_notes.substring(0, 50) + '…' : quot.internal_notes}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-neutral-400">—</span>
                      )}
                    </td>
                    <td className="p-4 text-neutral-600 whitespace-nowrap" data-testid={`date-${index}`}>
                      {new Date(quot.updated_at || quot.created_at).toLocaleDateString()}
                    </td>
                    <td className="p-4 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <Button
                          onClick={() => navigate(`/dashboard?id=${quot.id}`)}
                          variant="ghost"
                          size="sm"
                          className="hover:bg-blue-50 hover:text-blue-600 transition-colors duration-200"
                          data-testid={`edit-quotation-${index}`}
                          title="Edit quotation"
                        >
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <Button
                          onClick={() => deleteQuotation(quot.id)}
                          variant="ghost"
                          size="sm"
                          className="hover:bg-red-50 hover:text-red-600 transition-colors duration-200"
                          data-testid={`delete-quotation-${index}`}
                          title="Delete quotation"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default Quotations;
