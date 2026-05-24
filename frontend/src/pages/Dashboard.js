import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { Trash2, Plus, FileText, LogOut, FolderOpen, Settings as SettingsIcon, FilePlus2 } from 'lucide-react';
import { jsPDF } from 'jspdf';
import axios from 'axios';

const Dashboard = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editingId = searchParams.get('id');

  // Header fields
  const [customerName, setCustomerName] = useState('');
  const [vehicleModel, setVehicleModel] = useState('');
  const [jobCardNumber, setJobCardNumber] = useState('');
  const [internalNotes, setInternalNotes] = useState('');

  // Fallback default pricing (used until backend settings load, or if API fails)
  const DEFAULT_PRICING = {
    diagnostic_rate: 300.0,
    labor_tiers: [
      { min_hours: 0.0, max_hours: 5.0, rate: 200.0 },
      { min_hours: 5.1, max_hours: 10.0, rate: 180.0 },
      { min_hours: 10.1, max_hours: null, rate: 150.0 },
    ],
    standard_part_tiers: [
      { min_cost: 0.0, max_cost: 50.0, multiplier: 3.0 },
      { min_cost: 51.0, max_cost: 200.0, multiplier: 2.2 },
      { min_cost: 201.0, max_cost: 500.0, multiplier: 1.8 },
      { min_cost: 510.0, max_cost: 1500.0, multiplier: 1.5 },
      { min_cost: 1501.0, max_cost: 4000.0, multiplier: 1.35 },
      { min_cost: 4001.0, max_cost: null, multiplier: 1.25 },
    ],
    high_visibility_gp_percentage: 12.0,
  };

  // Pricing settings (initialized with defaults, overridden when backend loads)
  const [pricingSettings, setPricingSettings] = useState(DEFAULT_PRICING);

  // Line items
  const [lineItems, setLineItems] = useState([{
    id: Date.now(),
    item_type: 'Labor',
    description: '',
    cost_or_hours: 0,
    unit_price: 0,
    quantity: 1,
    line_total: 0
  }]);

  // Fetch pricing settings on mount
  useEffect(() => {
    const fetchPricing = async () => {
      try {
        const { data } = await axios.get(
          `${process.env.REACT_APP_BACKEND_URL}/api/settings/pricing`,
          { withCredentials: true }
        );
        setPricingSettings(data);
      } catch (error) {
        console.error('Failed to load pricing settings:', error);
      }
    };
    fetchPricing();
  }, []);

  // Load existing quotation when editing (URL ?id=xxx)
  useEffect(() => {
    if (!editingId) return;
    const loadQuotation = async () => {
      try {
        const { data } = await axios.get(
          `${process.env.REACT_APP_BACKEND_URL}/api/quotations/${editingId}`,
          { withCredentials: true }
        );
        setCustomerName(data.customer_name || '');
        setVehicleModel(data.vehicle_model || '');
        setJobCardNumber(data.job_card_number || '');
        setInternalNotes(data.internal_notes || '');
        if (Array.isArray(data.line_items) && data.line_items.length > 0) {
          setLineItems(data.line_items.map((item, idx) => ({
            ...item,
            id: Date.now() + idx,
          })));
        }
      } catch (error) {
        console.error('Failed to load quotation for editing:', error);
        alert('Failed to load quotation: ' + (error.response?.data?.detail || error.message));
      }
    };
    loadQuotation();
  }, [editingId]);

  // Calculate unit price based on business rules (using dynamic pricing settings)
  const calculateUnitPrice = (itemType, costOrHours, quantity) => {
    if (!pricingSettings) return 0;
    let unitPrice = 0;
    const cost = parseFloat(costOrHours) || 0;
    const qty = parseFloat(quantity) || 0;

    switch (itemType) {
      case 'Diagnostic/Software':
        unitPrice = cost * pricingSettings.diagnostic_rate;
        break;

      case 'Labor': {
        const totalHours = cost * qty;
        const tier = pricingSettings.labor_tiers.find(t =>
          totalHours >= t.min_hours && (t.max_hours === null || totalHours <= t.max_hours)
        );
        const rate = tier ? tier.rate : 0;
        unitPrice = cost * rate;
        break;
      }

      case 'Standard Part': {
        const tier = pricingSettings.standard_part_tiers.find(t =>
          cost >= t.min_cost && (t.max_cost === null || cost <= t.max_cost)
        );
        const multiplier = tier ? tier.multiplier : 1;
        unitPrice = cost * multiplier;
        break;
      }

      case 'High-Visibility Part': {
        const gp = pricingSettings.high_visibility_gp_percentage / 100;
        unitPrice = gp < 1 ? cost / (1 - gp) : cost;
        break;
      }

      default:
        unitPrice = 0;
    }

    return parseFloat(unitPrice.toFixed(2));
  };

  // Recalculate all line items when pricing settings load or change
  useEffect(() => {
    if (!pricingSettings) return;
    setLineItems(items => items.map(item => {
      const unitPrice = calculateUnitPrice(item.item_type, item.cost_or_hours, item.quantity);
      return {
        ...item,
        unit_price: unitPrice,
        line_total: unitPrice * (parseFloat(item.quantity) || 0),
      };
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pricingSettings]);

  // Update line item calculations
  const updateLineItem = (id, field, value) => {
    setLineItems(items => items.map(item => {
      if (item.id === id) {
        const updated = { ...item, [field]: value };

        // When changing type, reset the cost/hours input to avoid wrong semantics carrying over
        if (field === 'item_type' && item.item_type !== value) {
          updated.cost_or_hours = 0;
        }

        // Recalculate unit price and line total
        const unitPrice = calculateUnitPrice(updated.item_type, parseFloat(updated.cost_or_hours) || 0, parseFloat(updated.quantity) || 1);
        updated.unit_price = unitPrice;
        updated.line_total = unitPrice * (parseFloat(updated.quantity) || 0);

        return updated;
      }
      return item;
    }));
  };

  const addLineItem = () => {
    setLineItems([...lineItems, {
      id: Date.now(),
      item_type: 'Labor',
      description: '',
      cost_or_hours: 0,
      unit_price: 0,
      quantity: 1,
      line_total: 0
    }]);
  };

  const deleteLineItem = (id) => {
    if (lineItems.length > 1) {
      setLineItems(lineItems.filter(item => item.id !== id));
    }
  };

  // Calculate totals
  const calculateTotals = () => {
    let totalLabor = 0;
    let totalParts = 0;
    let totalCost = 0;

    lineItems.forEach(item => {
      const lineTotal = item.line_total || 0;
      if (item.item_type === 'Labor' || item.item_type === 'Diagnostic/Software') {
        totalLabor += lineTotal;
      } else {
        totalParts += lineTotal;
      }

      // Cost basis for GP calculation:
      // Parts: cost = input cost price × quantity (your purchase cost)
      // Labor/Diagnostic: cost = 0 (billed labor is treated as revenue/margin)
      if (item.item_type === 'Standard Part' || item.item_type === 'High-Visibility Part') {
        totalCost += (parseFloat(item.cost_or_hours) || 0) * (parseFloat(item.quantity) || 0);
      }
    });

    const subtotal = totalLabor + totalParts;
    const vat = subtotal * 0.05;
    const grandTotal = subtotal + vat;
    const gpPercentage = subtotal > 0 ? ((subtotal - totalCost) / subtotal * 100) : 0;

    return {
      total_labor: parseFloat(totalLabor.toFixed(2)),
      total_parts: parseFloat(totalParts.toFixed(2)),
      subtotal: parseFloat(subtotal.toFixed(2)),
      vat: parseFloat(vat.toFixed(2)),
      grand_total: parseFloat(grandTotal.toFixed(2)),
      gp_percentage: parseFloat(gpPercentage.toFixed(2))
    };
  };

  const totals = calculateTotals();

  // Save quotation (create or update)
  const saveQuotation = async () => {
    if (!customerName || !vehicleModel || !jobCardNumber) {
      alert('Please fill in customer details');
      return;
    }

    const payload = {
      customer_name: customerName,
      vehicle_model: vehicleModel,
      job_card_number: jobCardNumber,
      line_items: lineItems.map(({ id, ...item }) => item),
      totals: totals,
      internal_notes: internalNotes,
    };

    try {
      if (editingId) {
        await axios.put(
          `${process.env.REACT_APP_BACKEND_URL}/api/quotations/${editingId}`,
          payload,
          { withCredentials: true }
        );
        alert('Quotation updated successfully!');
      } else {
        await axios.post(
          `${process.env.REACT_APP_BACKEND_URL}/api/quotations`,
          payload,
          { withCredentials: true }
        );
        alert('Quotation saved successfully!');
      }
    } catch (error) {
      alert('Failed to save quotation: ' + (error.response?.data?.detail || error.message));
    }
  };

  // Reset form to create a new quotation
  const newQuotation = () => {
    if (lineItems.some(i => i.cost_or_hours > 0) || customerName) {
      if (!window.confirm('Discard current quotation and start a new one?')) return;
    }
    setCustomerName('');
    setVehicleModel('');
    setJobCardNumber('');
    setInternalNotes('');
    setLineItems([{
      id: Date.now(),
      item_type: 'Labor',
      description: '',
      cost_or_hours: 0,
      unit_price: 0,
      quantity: 1,
      line_total: 0
    }]);
    navigate('/dashboard');
  };

  const [pdfPreviewUrl, setPdfPreviewUrl] = useState(null);
  const [pdfDoc, setPdfDoc] = useState(null);
  const [showPreview, setShowPreview] = useState(false);

  // Build the jsPDF document (used for both preview download and quick download)
  const buildPdfDocument = () => {
    const doc = new jsPDF();
    const logo = pricingSettings?.logo_base64 || '';
    const terms = pricingSettings?.terms_and_conditions || '';
    const footerNote = pricingSettings?.footer_note || 'Thank you for choosing our service';

    let topY = 22;

    // Logo (centered at top) - replaces the shop name text
    if (logo) {
      try {
        const fmt = logo.includes('image/png') ? 'PNG' : 'JPEG';
        // Centered logo, ~40mm wide x 25mm tall
        doc.addImage(logo, fmt, 85, 10, 40, 25);
        topY = 42;
      } catch (e) {
        console.warn('Failed to add logo:', e);
      }
    }

    // Quotation title
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('SERVICE QUOTATION', 105, topY, { align: 'center' });

    // Customer Details (no date row)
    let yPos = topY + 18;
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('Customer Information', 14, yPos);
    yPos += 7;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Customer Name: ${customerName}`, 14, yPos); yPos += 6;
    doc.text(`Vehicle: ${vehicleModel}`, 14, yPos); yPos += 6;
    doc.text(`Job Card #: ${jobCardNumber}`, 14, yPos); yPos += 10;

    const tableStartY = yPos;
    doc.setFont('helvetica', 'bold');
    doc.text('Description', 14, tableStartY);
    doc.text('Type', 100, tableStartY);
    doc.text('Qty', 145, tableStartY);
    doc.text('Price (AED)', 162, tableStartY);
    doc.text('Total (AED)', 196, tableStartY, { align: 'right' });
    doc.setDrawColor(0, 0, 0);
    doc.line(14, tableStartY + 2, 196, tableStartY + 2);

    yPos = tableStartY + 8;
    doc.setFont('helvetica', 'normal');
    lineItems.forEach(item => {
      if (yPos > 250) { doc.addPage(); yPos = 20; }
      const desc = (item.description || '—').substring(0, 45);
      doc.text(desc, 14, yPos);
      doc.text(item.item_type.substring(0, 18), 100, yPos);
      doc.text(item.quantity.toString(), 145, yPos);
      doc.text(item.unit_price.toFixed(2), 162, yPos);
      doc.text(item.line_total.toFixed(2), 196, yPos, { align: 'right' });
      yPos += 7;
    });

    yPos += 3;
    doc.line(14, yPos, 196, yPos);
    yPos += 7;
    doc.text('Subtotal:', 140, yPos);
    doc.text(`${totals.subtotal.toFixed(2)} AED`, 196, yPos, { align: 'right' }); yPos += 6;
    doc.text('VAT (5%):', 140, yPos);
    doc.text(`${totals.vat.toFixed(2)} AED`, 196, yPos, { align: 'right' }); yPos += 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Grand Total:', 140, yPos);
    doc.text(`${totals.grand_total.toFixed(2)} AED`, 196, yPos, { align: 'right' });
    yPos += 12;

    if (terms) {
      if (yPos > 230) { doc.addPage(); yPos = 20; }
      doc.setFontSize(10);
      doc.setFont('helvetica', 'bold');
      doc.text('Terms & Conditions', 14, yPos); yPos += 6;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      const termsLines = doc.splitTextToSize(terms, 182);
      termsLines.forEach(line => {
        if (yPos > 275) { doc.addPage(); yPos = 20; }
        doc.text(line, 14, yPos);
        yPos += 5;
      });
    }

    doc.setFontSize(9);
    doc.setFont('helvetica', 'italic');
    doc.text(footerNote, 105, 287, { align: 'center' });

    return doc;
  };

  // Show preview modal (HTML rendering) + prepare PDF doc for download
  const exportToPDF = () => {
    const doc = buildPdfDocument();
    setPdfDoc(doc);
    setShowPreview(true);
  };

  const downloadPdf = () => {
    if (!pdfDoc) return;
    const filename = `quotation_${jobCardNumber || 'draft'}_${Date.now()}.pdf`;
    pdfDoc.save(filename);
  };

  const printPreview = () => {
    // Open print dialog for the preview area (user can save as PDF natively)
    window.print();
  };

  const closePdfPreview = () => {
    setShowPreview(false);
    setPdfDoc(null);
    if (pdfPreviewUrl) {
      URL.revokeObjectURL(pdfPreviewUrl);
      setPdfPreviewUrl(null);
    }
  };

  return (
    <div className="min-h-screen bg-white" style={{ fontFamily: 'Inter, sans-serif' }}>
      {/* Top Bar */}
      <div className="sticky top-0 z-50 bg-white border-b border-neutral-200">
        <div className="w-full max-w-[1400px] mx-auto px-4 md:px-8 py-4 flex items-center justify-between">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-950" style={{ fontFamily: 'Outfit, sans-serif' }} data-testid="dashboard-title">
            Sree Auto Estimator
          </h1>
          <div className="flex items-center gap-4">
            <span className="text-sm text-neutral-600">Welcome, {user?.name}</span>
            {user?.role === 'admin' && (
              <Button
                onClick={() => navigate('/settings')}
                variant="outline"
                className="rounded-sm border-neutral-900 text-neutral-900 hover:bg-neutral-100"
                data-testid="settings-button"
              >
                <SettingsIcon className="w-4 h-4 mr-2" />
                Pricing Settings
              </Button>
            )}
            <Button
              onClick={() => navigate('/quotations')}
              variant="outline"
              className="rounded-sm border-neutral-900 text-neutral-900 hover:bg-neutral-100"
              data-testid="view-quotations-button"
            >
              <FolderOpen className="w-4 h-4 mr-2" />
              Saved Quotations
            </Button>
            <Button
              onClick={logout}
              variant="outline"
              className="rounded-sm border-neutral-900 text-neutral-900 hover:bg-neutral-100"
              data-testid="logout-button"
            >
              <LogOut className="w-4 h-4 mr-2" />
              Logout
            </Button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="w-full max-w-[1400px] mx-auto p-4 md:p-8">
        {editingId && (
          <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-sm flex items-center justify-between" data-testid="editing-banner">
            <p className="text-sm text-blue-900">
              <strong>Editing existing quotation</strong> &mdash; changes will update the saved record.
            </p>
            <Button
              onClick={newQuotation}
              size="sm"
              variant="outline"
              className="rounded-sm border-blue-900 text-blue-900 hover:bg-blue-100"
              data-testid="new-quotation-button"
            >
              <FilePlus2 className="w-4 h-4 mr-2" />
              Start New Quotation
            </Button>
          </div>
        )}

        {/* Customer Details Section */}
        <div className="bg-neutral-50 border border-neutral-200 p-6 mb-6 rounded-sm" data-testid="customer-details-section">
          <h2 className="text-xl font-semibold tracking-tight text-neutral-900 mb-4" style={{ fontFamily: 'Outfit, sans-serif' }}>
            Customer & Vehicle Details
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <Label className="text-xs font-semibold uppercase tracking-wider text-neutral-500">Customer Name</Label>
              <Input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="mt-2 rounded-sm"
                placeholder="Enter customer name"
                data-testid="customer-name-input"
              />
            </div>
            <div>
              <Label className="text-xs font-semibold uppercase tracking-wider text-neutral-500">Vehicle Model/Year</Label>
              <Input
                value={vehicleModel}
                onChange={(e) => setVehicleModel(e.target.value)}
                className="mt-2 rounded-sm"
                placeholder="e.g., BMW 320i 2020"
                data-testid="vehicle-model-input"
              />
            </div>
            <div>
              <Label className="text-xs font-semibold uppercase tracking-wider text-neutral-500">Job Card Number</Label>
              <Input
                value={jobCardNumber}
                onChange={(e) => setJobCardNumber(e.target.value)}
                className="mt-2 rounded-sm"
                placeholder="e.g., JC-2024-001"
                data-testid="job-card-input"
              />
            </div>
          </div>
        </div>

        {/* Line Items Table */}
        <div className="border border-neutral-200 rounded-sm overflow-hidden mb-6" data-testid="line-items-table">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-neutral-100 border-b border-neutral-200">
                  <th className="p-2 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Type</th>
                  <th className="p-2 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Description</th>
                  <th className="p-2 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Hours / Cost</th>
                  <th className="p-2 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Unit Price</th>
                  <th className="p-2 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Qty</th>
                  <th className="p-2 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Line Total</th>
                  <th className="p-2 text-center text-xs font-semibold uppercase tracking-wider text-neutral-700">Action</th>
                </tr>
              </thead>
              <tbody>
                {lineItems.map((item, index) => (
                  <tr key={item.id} className="border-b border-neutral-200 hover:bg-neutral-50 transition-colors duration-200" data-testid={`line-item-${index}`}>
                    <td className="p-2" style={{ minWidth: '180px' }}>
                      <Select
                        value={item.item_type}
                        onValueChange={(value) => updateLineItem(item.id, 'item_type', value)}
                      >
                        <SelectTrigger className="rounded-sm" data-testid={`item-type-select-${index}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Labor">Labor</SelectItem>
                          <SelectItem value="Standard Part">Standard Part</SelectItem>
                          <SelectItem value="High-Visibility Part">High-Visibility Part</SelectItem>
                          <SelectItem value="Diagnostic/Software">Diagnostic/Software</SelectItem>
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="p-2">
                      <Input
                        value={item.description}
                        onChange={(e) => updateLineItem(item.id, 'description', e.target.value)}
                        className="rounded-sm"
                        placeholder="Description"
                        data-testid={`description-input-${index}`}
                      />
                    </td>
                    <td className="p-2">
                      <div className="flex flex-col gap-1">
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          value={item.cost_or_hours}
                          onChange={(e) => updateLineItem(item.id, 'cost_or_hours', e.target.value)}
                          className="rounded-sm"
                          placeholder={(item.item_type === 'Labor' || item.item_type === 'Diagnostic/Software') ? 'Hours' : 'Cost in AED'}
                          data-testid={`cost-hours-input-${index}`}
                        />
                        <span className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold" data-testid={`cost-hours-unit-${index}`}>
                          {(item.item_type === 'Labor' || item.item_type === 'Diagnostic/Software') ? 'HOURS' : 'COST (AED)'}
                        </span>
                      </div>
                    </td>
                    <td className="p-2">
                      <div className="px-3 py-2 bg-neutral-100 rounded-sm text-sm font-medium text-neutral-900" data-testid={`unit-price-${index}`}>
                        {item.unit_price.toFixed(2)} AED
                      </div>
                    </td>
                    <td className="p-2" style={{ width: '100px' }}>
                      <Input
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={item.quantity}
                        onChange={(e) => updateLineItem(item.id, 'quantity', e.target.value)}
                        className="rounded-sm"
                        data-testid={`quantity-input-${index}`}
                      />
                    </td>
                    <td className="p-2">
                      <div className="px-3 py-2 bg-neutral-900 rounded-sm text-sm font-bold text-white" data-testid={`line-total-${index}`}>
                        {item.line_total.toFixed(2)} AED
                      </div>
                    </td>
                    <td className="p-2 text-center">
                      <Button
                        onClick={() => deleteLineItem(item.id)}
                        variant="ghost"
                        size="sm"
                        className="hover:bg-red-50 hover:text-red-600 transition-colors duration-200"
                        disabled={lineItems.length === 1}
                        data-testid={`delete-line-item-${index}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="p-4 bg-neutral-50 border-t border-neutral-200">
            <Button
              onClick={addLineItem}
              className="bg-neutral-950 text-white hover:bg-neutral-800 rounded-sm transition-colors duration-200"
              data-testid="add-line-item-button"
            >
              <Plus className="w-4 h-4 mr-2" />
              Add Line Item
            </Button>
          </div>
        </div>

        {/* Internal Notes Section (hidden from customer PDF) */}
        <div className="bg-amber-50 border border-amber-200 p-6 mb-6 rounded-sm" data-testid="internal-notes-section">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-lg font-semibold tracking-tight text-amber-900" style={{ fontFamily: 'Outfit, sans-serif' }}>
              Internal Notes
            </h2>
            <span className="text-xs font-semibold uppercase tracking-wider text-amber-700">Not shown in customer PDF</span>
          </div>
          <p className="text-sm text-amber-800 mb-3">Use this space for notes from customer interactions, follow-ups, parts to order, technician observations, etc.</p>
          <textarea
            value={internalNotes}
            onChange={(e) => setInternalNotes(e.target.value)}
            rows={4}
            className="w-full p-3 border border-amber-300 rounded-sm text-sm focus:outline-none focus:ring-2 focus:ring-amber-700 bg-white"
            placeholder="e.g., Customer mentioned squeaking noise after the brake job. Follow up after 2 weeks. Parts ordered: oil filter #1234."
            data-testid="internal-notes-input"
          />
        </div>

        {/* Summary and Actions */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Actions */}
          <div className="flex flex-col gap-4">
            <Button
              onClick={saveQuotation}
              className="bg-green-700 text-white hover:bg-green-800 rounded-sm h-12 text-base font-semibold transition-colors duration-200"
              data-testid="save-quotation-button"
            >
              {editingId ? 'Update Quotation' : 'Save Quotation'}
            </Button>
            <Button
              onClick={exportToPDF}
              variant="outline"
              className="border-2 border-neutral-900 text-neutral-900 hover:bg-neutral-100 rounded-sm h-12 text-base font-semibold transition-colors duration-200"
              data-testid="export-pdf-button"
            >
              <FileText className="w-5 h-5 mr-2" />
              Export to PDF
            </Button>
          </div>

          {/* Summary */}
          <div className="bg-neutral-50 border border-neutral-200 p-6 rounded-sm" data-testid="summary-section">
            <h3 className="text-lg font-semibold text-neutral-900 mb-4" style={{ fontFamily: 'Outfit, sans-serif' }}>
              Summary
            </h3>
            <div className="space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-neutral-600">Total Labor:</span>
                <span className="font-semibold text-neutral-900" data-testid="total-labor">{totals.total_labor.toFixed(2)} AED</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-neutral-600">Total Parts:</span>
                <span className="font-semibold text-neutral-900" data-testid="total-parts">{totals.total_parts.toFixed(2)} AED</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-neutral-600">Subtotal:</span>
                <span className="font-semibold text-neutral-900" data-testid="subtotal">{totals.subtotal.toFixed(2)} AED</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-neutral-600">VAT (5%):</span>
                <span className="font-semibold text-neutral-900" data-testid="vat">{totals.vat.toFixed(2)} AED</span>
              </div>
              <div className="pt-3 border-t border-neutral-300 flex justify-between">
                <span className="font-bold text-lg text-neutral-950">Grand Total:</span>
                <span className="font-bold text-xl text-neutral-950" data-testid="grand-total">{totals.grand_total.toFixed(2)} AED</span>
              </div>
              <div className="pt-3 border-t border-neutral-300 flex justify-between">
                <span className="font-bold text-sm text-neutral-700">Expected GP Margin:</span>
                <span className="font-bold text-2xl" style={{ color: '#0056B3' }} data-testid="gp-percentage">{totals.gp_percentage.toFixed(2)}%</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* PDF Preview Modal - in-app HTML viewer (no iframe/blob, works in sandboxed environments) */}
      {showPreview && (
        <div
          className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4"
          onClick={closePdfPreview}
          data-testid="pdf-preview-modal"
        >
          <div
            className="bg-white w-full max-w-4xl h-[90vh] rounded-sm flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-3 border-b border-neutral-200 no-print">
              <h3 className="text-lg font-semibold text-neutral-900" style={{ fontFamily: 'Outfit, sans-serif' }}>
                Quotation Preview
              </h3>
              <div className="flex items-center gap-2">
                <Button
                  onClick={printPreview}
                  variant="outline"
                  size="sm"
                  className="rounded-sm border-neutral-900 text-neutral-900 hover:bg-neutral-100"
                  data-testid="print-preview-button"
                >
                  Print
                </Button>
                <Button
                  onClick={downloadPdf}
                  className="bg-neutral-950 text-white hover:bg-neutral-800 rounded-sm"
                  size="sm"
                  data-testid="download-pdf-button"
                >
                  Download PDF
                </Button>
                <Button
                  onClick={closePdfPreview}
                  variant="outline"
                  size="sm"
                  className="rounded-sm border-neutral-900 text-neutral-900 hover:bg-neutral-100"
                  data-testid="close-pdf-preview-button"
                >
                  Close
                </Button>
              </div>
            </div>

            {/* HTML rendering of the quotation (mirrors PDF design) */}
            <div className="flex-1 overflow-auto bg-neutral-100 p-6 print-area" data-testid="pdf-preview-content">
              <div className="bg-white shadow-md mx-auto p-10" style={{ maxWidth: '794px', minHeight: '1000px' }}>
                {/* Header: Logo only (centered) - replaces shop name */}
                <div className="border-b-2 border-neutral-900 pb-4 mb-6">
                  {pricingSettings?.logo_base64 ? (
                    <div className="flex justify-center mb-3">
                      <img
                        src={pricingSettings.logo_base64}
                        alt="Logo"
                        className="h-24 object-contain"
                        data-testid="pdf-preview-logo"
                      />
                    </div>
                  ) : (
                    <div className="text-center text-xs uppercase tracking-[0.2em] text-neutral-400 mb-2 italic">
                      No logo uploaded — add one in Pricing Settings
                    </div>
                  )}
                  <p className="text-center text-sm font-semibold text-neutral-700 uppercase tracking-[0.3em]">
                    Service Quotation
                  </p>
                </div>

                {/* Customer info (no date) */}
                <div className="mb-6 flex items-start justify-between">
                  <div>
                    <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-neutral-500 mb-2">Bill To</h2>
                    <p className="text-base font-semibold text-neutral-900">{customerName || '—'}</p>
                    <p className="text-sm text-neutral-700">Vehicle: {vehicleModel || '—'}</p>
                  </div>
                  <div className="text-right text-sm text-neutral-700">
                    <p><strong>Job Card #:</strong> {jobCardNumber || '—'}</p>
                  </div>
                </div>

                {/* Line items table */}
                <table className="w-full border-collapse mb-6">
                  <thead>
                    <tr className="border-b-2 border-neutral-900">
                      <th className="text-left text-xs font-semibold uppercase tracking-wider text-neutral-700 py-2">Description</th>
                      <th className="text-left text-xs font-semibold uppercase tracking-wider text-neutral-700 py-2">Type</th>
                      <th className="text-right text-xs font-semibold uppercase tracking-wider text-neutral-700 py-2">Qty</th>
                      <th className="text-right text-xs font-semibold uppercase tracking-wider text-neutral-700 py-2">Unit Price</th>
                      <th className="text-right text-xs font-semibold uppercase tracking-wider text-neutral-700 py-2">Total (AED)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lineItems.map((item, idx) => (
                      <tr key={idx} className="border-b border-neutral-200">
                        <td className="py-2 text-sm text-neutral-900">{item.description || '—'}</td>
                        <td className="py-2 text-sm text-neutral-700">{item.item_type}</td>
                        <td className="py-2 text-sm text-neutral-900 text-right">{item.quantity}</td>
                        <td className="py-2 text-sm text-neutral-900 text-right">{item.unit_price.toFixed(2)}</td>
                        <td className="py-2 text-sm font-semibold text-neutral-900 text-right">{item.line_total.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Totals */}
                <div className="flex justify-end mb-8">
                  <div className="w-72">
                    <div className="flex justify-between py-1 text-sm text-neutral-700">
                      <span>Subtotal</span><span>{totals.subtotal.toFixed(2)} AED</span>
                    </div>
                    <div className="flex justify-between py-1 text-sm text-neutral-700 border-b border-neutral-200">
                      <span>VAT (5%)</span><span>{totals.vat.toFixed(2)} AED</span>
                    </div>
                    <div className="flex justify-between py-2 text-base font-bold text-neutral-950">
                      <span>Grand Total</span><span>{totals.grand_total.toFixed(2)} AED</span>
                    </div>
                  </div>
                </div>

                {/* Terms & Conditions */}
                {pricingSettings?.terms_and_conditions && (
                  <div className="border-t border-neutral-200 pt-4 mb-6">
                    <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-neutral-500 mb-2">Terms & Conditions</h3>
                    <pre className="text-xs text-neutral-700 whitespace-pre-wrap font-sans leading-relaxed">{pricingSettings.terms_and_conditions}</pre>
                  </div>
                )}

                {/* Footer */}
                <div className="text-center text-xs italic text-neutral-500 border-t border-neutral-200 pt-4">
                  {pricingSettings?.footer_note || 'Thank you for choosing our service'}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
